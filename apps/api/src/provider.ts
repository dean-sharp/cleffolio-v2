import { finishProviderSignIn } from '@cleffolio/contracts';
import {
  authorizationCodeGrant,
  AuthorizationResponseError,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretBasic,
  ClientSecretPost,
  discovery,
  enableNonRepudiationChecks,
  fetchUserInfo,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
  type ClientAuth,
  type Configuration,
} from 'openid-client';
import type { ProviderConfig } from './config.ts';

/** What has to be remembered while someone is at the provider, to check what they come back with. */
export interface Challenge {
  state: string;
  nonce: string;
  codeVerifier: string;
}

/** What the provider says about someone. Only the first two never change. */
export interface ProviderPerson {
  issuer: string;
  subject: string;
  /** Undefined unless the provider has verified it. */
  verifiedEmail: string | undefined;
  username: string | undefined;
  name: string | undefined;
}

type Claims = Record<string, unknown>;

const textOf = (value: unknown) => (typeof value === 'string' ? value : undefined);

const verifiedEmailOf = (claims: Claims) =>
  claims.email_verified === true ? textOf(claims.email) : undefined;

/** Whether the person chose not to sign in, or the provider didn't let them. */
export const isCancelled = (error: unknown) =>
  error instanceof AuthorizationResponseError && error.error === 'access_denied';

export type Provider = ReturnType<typeof createProvider>;

/** Talks to the OpenID Connect provider. `openid-client` does the protocol and its checks. */
export function createProvider({ issuer, clientId, clientSecret, appUrl }: ProviderConfig) {
  const callback = new URL(finishProviderSignIn.url, appUrl);

  const authenticate: ClientAuth = (server, ...rest) => {
    const canPost = server.token_endpoint_auth_methods_supported?.includes('client_secret_post');
    // A provider that doesn't say which ways it knows has to know this one.
    const method = canPost ? ClientSecretPost : ClientSecretBasic;
    method(clientSecret)(server, ...rest);
  };

  let discovered: Promise<Configuration> | undefined;
  /** Asked for when it is first needed, so that the app starts while the provider is down. */
  function discover(): Promise<Configuration> {
    discovered ??= discovery(issuer, clientId, undefined, authenticate, {
      timeout: 10,
      // Without this, the signature of the ID token isn't checked.
      execute: [enableNonRepudiationChecks],
    }).catch((error: unknown) => {
      discovered = undefined;
      throw error;
    });
    return discovered;
  }

  return {
    /**
     * The provider's address to send someone to, and what to remember until they are back. With
     * `signInAgain`, the provider is asked not to let them through on an earlier sign-in. Not every
     * provider listens, so check `signedInAt` afterwards.
     */
    async start({ signInAgain = false } = {}): Promise<Challenge & { address: string }> {
      const configuration = await discover();
      const state = randomState();
      const nonce = randomNonce();
      const codeVerifier = randomPKCECodeVerifier();
      const address = buildAuthorizationUrl(configuration, {
        redirect_uri: callback.href,
        scope: 'openid profile email',
        state,
        nonce,
        code_challenge: await calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
        ...(signInAgain && {
          max_age: '0',
          // `max_age` should be enough to be told the time, but Google only sends it for this.
          claims: JSON.stringify({ id_token: { auth_time: { essential: true } } }),
        }),
      });
      return { address: address.href, state, nonce, codeVerifier };
    },

    /**
     * Who came back, from the query they came back with. Throws if anything about it is wrong. The
     * rest of what the provider knows takes another request, so it is only asked for when needed.
     */
    async finish(query: string, { state, nonce, codeVerifier }: Challenge) {
      const configuration = await discover();
      const address = new URL(callback);
      address.search = query;
      const tokens = await authorizationCodeGrant(configuration, address, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) throw new Error('The provider sent no ID token');

      return {
        issuer: claims.iss,
        subject: claims.sub,
        /** When they last proved to the provider who they are. Undefined if it doesn't say. */
        signedInAt: claims.auth_time === undefined ? undefined : claims.auth_time * 1000,
        async describe(): Promise<ProviderPerson> {
          // Many providers leave these out of the ID token, as the standard allows.
          const more: Claims = configuration.serverMetadata().userinfo_endpoint
            ? await fetchUserInfo(configuration, tokens.access_token, claims.sub)
            : {};
          return {
            issuer: claims.iss,
            subject: claims.sub,
            // The address and whether it is verified have to come from the same place.
            verifiedEmail: verifiedEmailOf(claims) ?? verifiedEmailOf(more),
            username: textOf(claims.preferred_username) ?? textOf(more.preferred_username),
            name: textOf(claims.name) ?? textOf(more.name),
          };
        },
      };
    },
  };
}
