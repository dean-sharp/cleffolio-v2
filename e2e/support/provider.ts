import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import path from 'node:path';
import { createTestProvider, type TestPerson } from '../../apps/api/src/testing/provider.ts';
import { builtAppUrl } from './built-app.ts';

/**
 * The sign-in provider that the built app uses in the end-to-end tests. Its sign-in page asks who to
 * be. Run as a program, this file starts it.
 */
export const providerUrl = 'https://127.0.0.1:3200';
export const providerName = 'Our house';
/** Anyone with an address here gets in without waiting. */
export const allowedDomain = 'allowed.example';

const folder = path.join(import.meta.dirname, '../../test-results/provider');
/** For the app to trust, because it only talks to a provider over HTTPS. */
export const providerCertificate = path.join(folder, 'certificate.pem');

const signInPage = `<!doctype html>
<html lang="en">
  <title>Test provider</title>
  <h1>Test provider</h1>
  <form method="post">
    <p><label>Subject <input name="sub" /></label></p>
    <p><label>Email <input name="email" /></label></p>
    <p><label>Name <input name="name" /></label></p>
    <button name="answer" value="approve">Approve</button>
    <button name="answer" value="cancel">Cancel</button>
  </form>
</html>`;

/** A new certificate for each run, so that no key is ever committed. */
function createCertificate() {
  mkdirSync(folder, { recursive: true });
  const keyFile = path.join(folder, 'key.pem');
  const kind = ['-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes'];
  const subject = ['-subj', '/CN=Test provider', '-addext', 'subjectAltName=IP:127.0.0.1'];
  const files = ['-keyout', keyFile, '-out', providerCertificate];
  execFileSync('openssl', ['req', ...kind, '-days', '2', ...subject, ...files], { stdio: 'pipe' });
  return { key: readFileSync(keyFile), cert: readFileSync(providerCertificate) };
}

if (import.meta.main) {
  const { OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = process.env;
  if (!clientId || !clientSecret) throw new Error('Set OIDC_CLIENT_ID and OIDC_CLIENT_SECRET');
  const provider = createTestProvider({
    issuer: `${providerUrl}/`,
    clientId,
    clientSecret,
    appUrl: builtAppUrl,
    detailsIn: 'userinfo',
  });

  const answer = async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname !== '/authorize') return provider.handle(request);
    if (request.method !== 'POST') {
      return new Response(signInPage, { headers: { 'content-type': 'text/html' } });
    }
    const form = new URLSearchParams(await request.text());
    const person: TestPerson = {
      sub: form.get('sub') ?? '',
      email: form.get('email') ?? '',
      email_verified: true,
      name: form.get('name') ?? '',
    };
    const isApproved = form.get('answer') === 'approve';
    const location = isApproved
      ? provider.approve(request.url, person)
      : provider.refuse(request.url);
    return new Response(null, { status: 303, headers: { location } });
  };

  const server = createServer(createCertificate(), (incoming, outgoing) => {
    const respond = async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk as Buffer);
      const { method = 'GET', headers, url = '/' } = incoming;
      const response = await answer(
        new Request(new URL(url, providerUrl), {
          method,
          headers: Object.fromEntries(
            Object.entries(headers).map(([name, value]) => [name, String(value)]),
          ),
          ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
        }),
      );
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    };
    respond().catch((error: unknown) => {
      console.error(error);
      outgoing.writeHead(500).end();
    });
  });
  const { hostname, port } = new URL(providerUrl);
  server.listen(Number(port), hostname);
}
