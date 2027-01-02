import type { FastifyReply } from 'fastify';

/**
 * Only what the app itself serves, which leaves out inline scripts and `eval`. There is no
 * `upgrade-insecure-requests`, because the app also has to work over plain HTTP.
 */
const appPolicy = {
  // Also covers scripts, styles, fonts, images, connections and the manifest.
  'default-src': "'self'",
  'object-src': "'none'",
  // These three don't fall back to `default-src`.
  'base-uri': "'none'",
  'form-action': "'self'",
  'frame-ancestors': "'none'",
};

/** For Swagger UI, and only its own routes. */
export const docsPolicy = {
  ...appPolicy,
  // The `<style>` in its own logo, by its contents, so no other is allowed. An update that changes it
  // fails the end-to-end tests, and the browser's console gives the new hash.
  'style-src': "'self' 'sha256-RL3ie0nH+Lzz2YNqQN83mnU0J1ot4QL7b99vMdIX99w='",
  // Its icons are `data:` images in its style sheet, and its logo is one in its script.
  'img-src': "'self' data:",
};

const headers = {
  'content-security-policy': Object.entries(appPolicy)
    .map((directive) => directive.join(' '))
    .join('; '),
  'x-content-type-options': 'nosniff',
  // Not `no-referrer`, which makes browsers send `Origin: null` with the app's own changes. Over
  // plain HTTP, `refuseOtherSites` needs the real one.
  'referrer-policy': 'same-origin',
};

/**
 * Adds the headers to a reply of any kind, so that no route can forget them. A route can replace one.
 * `Strict-Transport-Security` is left to the proxy, which is what knows about HTTPS.
 */
export function setSecurityHeaders(reply: FastifyReply): void {
  reply.headers(headers);
}
