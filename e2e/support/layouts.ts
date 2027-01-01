import { type Locator, type Page, type TestInfo, expect } from '@playwright/test';

/** The three layouts in docs/spec/06-ui-design.md. */
export const layouts = [
  {
    name: 'tablet-landscape',
    menu: 'side',
    use: {
      viewport: { width: 1280, height: 800 },
      screen: { width: 1280, height: 800 },
      hasTouch: true,
      isMobile: true,
    },
  },
  {
    name: 'tablet-portrait',
    menu: 'bottom',
    use: {
      viewport: { width: 800, height: 1280 },
      screen: { width: 800, height: 1280 },
      hasTouch: true,
      isMobile: true,
    },
  },
  {
    name: 'phone',
    menu: 'bottom',
    use: {
      viewport: { width: 448, height: 998 },
      screen: { width: 448, height: 998 },
      hasTouch: true,
      isMobile: true,
    },
  },
] as const;

export const backgrounds = { light: 'rgb(243, 242, 237)', dark: 'rgb(28, 31, 35)' } as const;

/** Titles and text are drawn in the bundled fonts, not in a fallback. */
export async function expectBundledFonts(page: Page): Promise<void> {
  const loaded = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      const faces = [...document.fonts].filter((face) => face.status === 'loaded');
      return [...new Set(faces.map((face) => face.family.replaceAll('"', '')))].sort();
    });
  await expect.poll(loaded).toEqual(['Inter Variable', 'Newsreader Variable']);
}

/** How far the contents stick out sideways. */
export const overflowOf = (element: Locator) =>
  element.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth);

/** Puts a picture in the test report, to compare with docs/design. */
export async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
  options = {},
): Promise<void> {
  const body = await page.screenshot({ animations: 'disabled', ...options });
  await testInfo.attach(name, { body, contentType: 'image/png' });
}
