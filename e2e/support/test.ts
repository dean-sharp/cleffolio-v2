import { expect, test as base, type BrowserContext } from '@playwright/test';

export { expect };

/**
 * Fails a test if a page it opened, in any tab or window, broke the content security policy. All the
 * end-to-end tests use this `test`.
 */
export const test = base.extend<{ policyViolations: string[] }>({
  policyViolations: [
    async ({ browser }, use) => {
      const violations: string[] = [];
      const watch = async (context: BrowserContext) => {
        context.on('console', (message) => {
          if (message.text().includes('Content Security Policy')) violations.push(message.text());
        });
        // Chromium writes most violations to the console itself, but not a refused `eval`.
        await context.addInitScript(() => {
          document.addEventListener('securitypolicyviolation', (event) => {
            const { effectiveDirective, blockedURI, sourceFile, lineNumber } = event;
            const where = `${sourceFile}:${String(lineNumber)}`;
            console.error(
              `Content Security Policy: ${effectiveDirective} refused ${blockedURI} at ${where}`,
            );
          });
        });
      };
      browser.on('context', watch);
      await use(violations);
      browser.off('context', watch);
      expect(violations, 'The content security policy was broken').toEqual([]);
    },
    { auto: true },
  ],
});
