import { createHash, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';

/** What the test provider says about someone. */
export interface TestPerson {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  preferred_username?: string;
  /** When they last signed in there, in seconds. Now, unless given. Only sent if it is asked for. */
  auth_time?: number;
}

/** Ways to answer wrongly, to see that the app notices. */
export interface Faults {
  /** Replaces what the ID token says. */
  idToken?: Record<string, unknown>;
  /** Signs the ID token with a key that isn't the provider's. */
  wrongKey?: boolean;
  /** Changes what the browser brings back. */
  callback?: Record<string, string>;
}

interface Grant {
  person: TestPerson;
  faults: Faults;
  redirectUri: string;
  nonce: string;
  codeChallenge: string;
  wantsAuthTime: boolean;
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const createKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;

/**
 * An OpenID Connect provider for tests, as a function from a request to its answer. It is strict about
 * what the app sends, and keeps everything in memory.
 */
export function createTestProvider({
  issuer,
  clientId,
  clientSecret,
  appUrl,
  detailsIn = 'idToken',
  authMethods,
}: {
  issuer: string;
  clientId: string;
  clientSecret: string;
  appUrl: string;
  /** Where the name and address are. The standard allows either. */
  detailsIn?: 'idToken' | 'userinfo';
  authMethods?: string[];
}) {
  const key = createKey();
  const otherKey = createKey();
  const grants = new Map<string, Grant>();
  const people = new Map<string, TestPerson>();
  /** Everything secret or personal that was sent, to look for in the log. */
  const sent: string[] = [];
  const redirectUri = `${appUrl}/api/v1/auth/provider/callback`;

  function readRequest(address: string) {
    const query = new URL(address).searchParams;
    const wrong = Object.entries({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      code_challenge_method: 'S256',
    }).find(([name, value]) => query.get(name) !== value);
    if (wrong) throw new Error(`The app sent a wrong ${wrong[0]}`);
    const read = (name: string) => {
      const value = query.get(name);
      if (!value) throw new Error(`The app sent no ${name}`);
      return value;
    };
    if (!read('scope').split(' ').includes('openid')) throw new Error('The app sent a wrong scope');
    const claims = JSON.parse(query.get('claims') ?? '{}') as {
      id_token?: { auth_time?: { essential?: boolean } };
    };
    return {
      // As Google does, which ignores `max_age`.
      wantsAuthTime: claims.id_token?.auth_time?.essential === true,
      state: read('state'),
      nonce: read('nonce'),
      codeChallenge: read('code_challenge'),
    };
  }

  function callbackWith(values: Record<string, string>): string {
    return `${redirectUri}?${new URLSearchParams(values).toString()}`;
  }

  /** Signs someone in at the address that the app sent them to. Gives the address to go back to. */
  function approve(address: string, person: TestPerson, faults: Faults = {}): string {
    const { state, nonce, codeChallenge, wantsAuthTime } = readRequest(address);
    const code = randomUUID();
    grants.set(code, { person, faults, redirectUri, nonce, codeChallenge, wantsAuthTime });
    sent.push(code, state, nonce, ...Object.values(person).map(String));
    return callbackWith({ code, state, ...faults.callback });
  }

  function refuse(address: string, error = 'access_denied'): string {
    return callbackWith({ error, state: readRequest(address).state });
  }

  function createIdToken({ person, faults, nonce, wantsAuthTime }: Grant): string {
    const now = Math.floor(Date.now() / 1000);
    const header = encode({ alg: 'RS256', kid: 'test' });
    const payload = encode({
      ...(detailsIn === 'idToken' ? person : { sub: person.sub }),
      iss: issuer,
      aud: clientId,
      iat: now,
      exp: now + 300,
      nonce,
      auth_time: wantsAuthTime ? (person.auth_time ?? now) : undefined,
      ...faults.idToken,
    });
    const signature = sign(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      faults.wrongKey ? otherKey : key,
    );
    return `${header}.${payload}.${signature.toString('base64url')}`;
  }

  async function answerToken(request: Request): Promise<Response> {
    const body = new URLSearchParams(await request.text());
    // Both halves are encoded as in a form before they are joined.
    const [, basic = ''] = /^Basic (.+)$/.exec(request.headers.get('authorization') ?? '') ?? [];
    const [id, secret] = atob(basic)
      .split(':')
      .map((half) => decodeURIComponent(half.replaceAll('+', ' ')));
    const isClient = authMethods?.includes('client_secret_post')
      ? body.get('client_id') === clientId && body.get('client_secret') === clientSecret
      : id === clientId && secret === clientSecret;
    if (!isClient) return Response.json({ error: 'invalid_client' }, { status: 401 });

    const code = body.get('code') ?? '';
    const grant = grants.get(code);
    grants.delete(code);
    const challenge = createHash('sha256')
      .update(body.get('code_verifier') ?? '')
      .digest('base64url');
    if (challenge !== grant?.codeChallenge || body.get('redirect_uri') !== grant.redirectUri) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const accessToken = randomUUID();
    const idToken = createIdToken(grant);
    people.set(accessToken, grant.person);
    sent.push(accessToken, idToken);
    return Response.json({ access_token: accessToken, token_type: 'Bearer', id_token: idToken });
  }

  async function handle(request: Request): Promise<Response> {
    const { origin, pathname } = new URL(request.url);
    if (!`${origin}/`.startsWith(issuer)) throw new Error('A request left the computer');
    switch (pathname) {
      case '/.well-known/openid-configuration':
        return Response.json({
          issuer,
          authorization_endpoint: `${origin}/authorize`,
          token_endpoint: `${origin}/token`,
          userinfo_endpoint: `${origin}/userinfo`,
          jwks_uri: `${origin}/keys`,
          response_types_supported: ['code'],
          id_token_signing_alg_values_supported: ['RS256'],
          ...(authMethods && { token_endpoint_auth_methods_supported: authMethods }),
        });
      case '/keys': {
        const jwk = createPublicKey(key).export({ format: 'jwk' });
        return Response.json({ keys: [{ ...jwk, kid: 'test', alg: 'RS256', use: 'sig' }] });
      }
      case '/token':
        return answerToken(request);
      case '/userinfo': {
        const token = /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
        const person = people.get(token ?? '');
        return person ? Response.json(person) : new Response(null, { status: 401 });
      }
      default:
        return new Response(null, { status: 404 });
    }
  }

  return { approve, refuse, handle, sent };
}

export type TestProvider = ReturnType<typeof createTestProvider>;
