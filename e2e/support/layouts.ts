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

/** The logo is there once, in the theme's colours, and with room for all of it. */
export async function expectLogo(
  page: Page,
  colorScheme: 'light' | 'dark',
  iconSize: number,
): Promise<void> {
  const logo = page.getByRole('img', { name: 'Cleffolio' });
  await expect(logo).toHaveCount(1);
  await expect(page.getByText('Cleffolio', { exact: true })).toHaveCount(0);
  const [blue, leftPage, rightPage, , , name, ff] = await logo
    .locator('rect, path')
    .evaluateAll((shapes) => shapes.map((shape) => getComputedStyle(shape).fill));
  expect([blue, leftPage, rightPage]).toEqual([
    'rgb(47, 77, 115)',
    'rgb(243, 242, 237)',
    'rgb(169, 193, 222)',
  ]);
  expect([name, ff]).toEqual(
    colorScheme === 'light'
      ? ['rgb(34, 38, 44)', 'rgb(47, 77, 115)']
      : ['rgb(233, 231, 224)', 'rgb(169, 193, 222)'],
  );
  const icon = await logo.locator('rect').boundingBox();
  expect(icon?.width).toBeCloseTo(iconSize, 0);
  const sides = await logo.evaluate((element) => {
    const { left, right } = element.getBoundingClientRect();
    return { left, right, window: document.documentElement.clientWidth };
  });
  expect(sides.left).toBeGreaterThanOrEqual(0);
  expect(sides.right).toBeLessThanOrEqual(sides.window);
}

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
