import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import {
  backgrounds,
  capture,
  expectBundledFonts,
  expectLogo,
  layouts,
  overflowOf,
} from './support/layouts.ts';
import { expect, test } from './support/test.ts';

const LINKS = {
  side: ['My library', 'Household', 'Practice', 'Books', 'Admin', 'Settings'],
  bottom: ['Library', 'Household', 'Practice', 'More'],
};

/** Only one of the two menus is ever visible, so this finds that one. */
const menuOf = (page: Page) => page.getByRole('navigation', { name: 'Main' });

for (const { name, menu, use } of layouts) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${name}, ${colorScheme}`, () => {
      test.use({ ...use, colorScheme });

      test('the shell has the right menu and theme', async ({ page }, testInfo) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
        await expect(page.locator('body')).toHaveCSS('background-color', backgrounds[colorScheme]);
        await expect(menuOf(page).getByRole('link')).toHaveText(LINKS[menu]);
        await expect(menuOf(page).locator('[aria-current=page]')).toHaveText(LINKS[menu][0] ?? '');
        await expectBundledFonts(page);
        if (menu === 'side') {
          await expectLogo(page, colorScheme, 34);
          const edges = await menuOf(page).evaluate((element) => {
            const text = document.createRange();
            text.selectNodeContents(element.querySelector('a') ?? element);
            const logo = element.querySelector('.logo')?.getBoundingClientRect();
            const inside = element.getBoundingClientRect().right;
            return {
              logo: logo?.left,
              text: text.getBoundingClientRect().left,
              spare: inside - (logo?.right ?? Infinity),
            };
          });
          expect(edges.logo).toBeCloseTo(edges.text, 0);
          expect(edges.spare).toBeGreaterThanOrEqual(16);
        }
        await capture(page, testInfo, `library-${name}-${colorScheme}`);

        // The side menu has everything that is in More, so only the bottom menu leads there.
        if (menu === 'bottom') {
          await menuOf(page).getByRole('link', { name: 'More' }).click();
          await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
          await capture(page, testInfo, `more-menu-${name}-${colorScheme}`);
        }
      });

      test('the components fit and are easy to tap', async ({ page }, testInfo) => {
        await page.goto('/gallery/');
        await expect(page.getByRole('heading', { name: 'Components' })).toBeVisible();
        await expectBundledFonts(page);
        await capture(page, testInfo, `components-${name}-${colorScheme}`, { fullPage: true });

        expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
        const targets = await page
          .locator('button, a, .field-control, .checkbox, .segment')
          .evaluateAll((elements) =>
            elements.map((element) => {
              const { width, height } = element.getBoundingClientRect();
              return { text: element.textContent, size: Math.min(width, height) };
            }),
          );
        expect(targets.length).toBeGreaterThan(10);
        expect(targets.filter(({ size }) => size < 44)).toEqual([]);

        await page.getByRole('button', { name: 'Delete…', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Delete Minuet in G?' });
        await expect(dialog).toBeVisible();
        const place = () =>
          dialog.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return {
              left: Math.round(box.left),
              above: Math.round(box.top),
              below: Math.round(window.innerHeight - box.bottom),
            };
          });
        if (name === 'phone') {
          await expect.poll(place).toMatchObject({ left: 0, below: 0 });
        } else {
          const { left, above, below } = await place();
          expect(left).toBeGreaterThan(0);
          expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
        }
        await capture(page, testInfo, `dialog-${name}-${colorScheme}`);
      });
    });
  }
}

test('a desktop window keeps the side menu when it is taller than it is wide', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 1400 });
  await page.goto('/');
  await expect(menuOf(page).getByRole('link')).toHaveText(LINKS.side);
});

// The browser's own bars take height from the window, but not from the screen.
for (const { name, viewport, screen, menu } of [
  {
    name: 'a phone on its side',
    viewport: { width: 998, height: 380 },
    screen: { width: 998, height: 448 },
    menu: 'bottom',
  },
  {
    name: 'a phone on its side, in a browser that gives the size of the upright screen',
    viewport: { width: 932, height: 380 },
    screen: { width: 430, height: 932 },
    menu: 'bottom',
  },
  {
    name: 'a small landscape tablet',
    viewport: { width: 853, height: 533 },
    screen: { width: 853, height: 533 },
    menu: 'side',
  },
  {
    name: 'a small landscape tablet with tall browser bars',
    viewport: { width: 1007, height: 440 },
    screen: { width: 1024, height: 600 },
    menu: 'side',
  },
] as const) {
  test.describe(name, () => {
    test.use({ viewport, screen, hasTouch: true, isMobile: true });

    test(`has the ${menu} menu, and a dialog to match`, async ({ page }) => {
      await page.goto('/');
      await expect(menuOf(page).getByRole('link')).toHaveText(LINKS[menu]);

      await page.goto('/gallery/');
      await page.getByRole('button', { name: 'Delete…', exact: true }).click();
      const left = () =>
        page.getByRole('dialog').evaluate((dialog) => dialog.getBoundingClientRect().left);
      if (menu === 'bottom') await expect.poll(left).toBe(0);
      else expect(await left()).toBeGreaterThan(0);
    });
  });
}

for (const width of [320, 448, 1280]) {
  test(`long titles without spaces wrap at ${String(width)} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/gallery/');
    const rename = await page
      .getByRole('button', { name: 'Rename' })
      .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().width));
    expect(rename).toHaveLength(2);
    expect(rename[1]).toBe(rename[0]);
    // Short options keep their words whole beside a long one.
    const lightHeights = await page
      .locator('.segment', { hasText: /^Light$/ })
      .evaluateAll((segments) => segments.map((segment) => segment.getBoundingClientRect().height));
    expect(lightHeights).toEqual([44, 44]);

    await page.getByRole('button', { name: 'Delete long title…' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await overflowOf(page.getByRole('dialog'))).toBeLessThanOrEqual(0);
    expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
    // Text can also stick out of its own box without widening the page.
    const cutOff = await page
      .locator('.button, .segment, .segments-options, legend, .field > *:not(select)')
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.scrollWidth > element.clientWidth)
          .map((element) => element.outerHTML),
      );
    expect(cutOff).toEqual([]);
  });
}

for (const width of [320, 448]) {
  test(`dialog buttons are listed when they don't fit side by side at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/gallery/');
    const buttonsIn = async (opener: string) => {
      await page.getByRole('button', { name: opener, exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      const boxes = await page
        .getByRole('dialog')
        .getByRole('button')
        .evaluateAll((buttons) =>
          buttons.map((button) => {
            const { left, top, width, height } = button.getBoundingClientRect();
            return {
              left: Math.round(left),
              top: Math.round(top),
              width: Math.round(width),
              height: Math.round(height),
            };
          }),
        );
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      return boxes;
    };
    const distinct = (values: number[]) => new Set(values).size;

    const short = await buttonsIn('Delete…');
    expect(distinct(short.map(({ top }) => top))).toBe(1);
    expect(short.map(({ height }) => height)).toEqual([44, 44]);

    const three = await buttonsIn('Finish…');
    expect(distinct(three.map(({ top }) => top))).toBe(3);
    expect(three.map(({ height }) => height)).toEqual([44, 44, 44]);

    const long = await buttonsIn('Delete long title…');
    expect(distinct(long.map(({ top }) => top))).toBe(2);

    // The dialog's padding and border.
    const fullWidth = width - 2 * (16 + 1);
    for (const listed of [three, long]) {
      expect(distinct(listed.map(({ left }) => left))).toBe(1);
      expect(listed.map((button) => button.width)).toEqual(listed.map(() => fullWidth));
    }
  });
}

test('the gallery shows both sizes of the logo, as drawn in docs/design/logo', async ({ page }) => {
  const drawing = (file: string) =>
    readFileSync(path.join(import.meta.dirname, '../docs/design/logo', file), 'utf8');
  const valuesOf = (svg: string, attribute: string) =>
    [...svg.matchAll(new RegExp(` ${attribute}="([^"]+)"`, 'g'))].map(([, value]) => value);
  // The lockup is the large icon, moved into place, followed by the three parts of the name.
  const lockup = drawing('lockup-light.svg');
  const name = valuesOf(lockup, 'd').slice(4);
  const [iconPlace, , , namePlace] = valuesOf(lockup, 'transform');
  expect(name).toHaveLength(3);

  await page.goto('/gallery/');
  const logos = page.getByRole('img', { name: 'Cleffolio' });
  await expect(logos).toHaveCount(2);
  for (const [index, file] of ['icon-small.svg', 'icon.svg'].entries()) {
    const logo = await logos.nth(index).evaluate((element) => element.outerHTML);
    const icon = drawing(file);
    expect(valuesOf(logo, 'd')).toEqual([...valuesOf(icon, 'd'), ...name]);
    expect(valuesOf(logo, 'transform')).toEqual([
      iconPlace,
      ...valuesOf(icon, 'transform'),
      namePlace,
    ]);
    expect(new Set(valuesOf(logo, 'stroke-width'))).toEqual(
      new Set(valuesOf(icon, 'stroke-width')),
    );
  }
});

test('with double-size text, the logo shrinks to fit without a gap above or below it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/gallery/');
  // What a browser's own text size setting does to every size in rem.
  await page.addStyleTag({ content: ':root { font-size: 200%; }' });
  const logos = page.getByRole('img', { name: 'Cleffolio' });
  await expect(logos).toHaveCount(2);
  for (const logo of await logos.all()) {
    const box = await logo.boundingBox();
    const icon = await logo.locator('rect').boundingBox();
    // The width of the window without the gallery's padding.
    expect(box?.width).toBeCloseTo(288, 0);
    expect(box?.height).toBeCloseTo(icon?.height ?? 0, 0);
  }
});

test('More stays selected if a tablet is turned to landscape there', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.goto('/more');
  await expect(menuOf(page).locator('[aria-current=page]')).toHaveText('More');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(menuOf(page).locator('[aria-current=page]')).toHaveText('More');
  await menuOf(page).getByRole('link', { name: 'Books' }).click();
  await expect(menuOf(page).getByRole('link')).toHaveText(LINKS.side);
});

test('the theme changes with the device while the app is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await expect(page.locator('body')).toHaveCSS('background-color', backgrounds.light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).toHaveCSS('background-color', backgrounds.dark);
});

test('no page asks another site for anything', async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== baseURL) elsewhere.push(url.href);
  });
  for (const path of ['/', '/household', '/practice', '/books', '/more', '/settings', '/admin']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectBundledFonts(page);
  }
  expect(elsewhere).toEqual([]);
});

test('the menu works by keyboard, and focus moves to the new page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(menuOf(page).getByRole('link', { name: 'Household' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Household library' })).toBeVisible();
  await expect(page).toHaveTitle('Household library · Cleffolio');
  await expect(page.getByRole('main')).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 448, height: 998 } });

  test('pages inside More keep it selected and lead back to it', async ({ page }) => {
    await page.goto('/more');
    await page.getByRole('main').getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await expect(menuOf(page).locator('[aria-current]')).toHaveText('More');
    await page.getByRole('link', { name: 'Back to More' }).click();
    await expect(page.getByRole('heading', { name: 'More' })).toBeVisible();
  });
});

test('an unknown address leads back to the library', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to my library' }).click();
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
});

test.describe('shared components by keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/gallery/');
  });

  test('a dialog keeps focus, closes with Escape and gives focus back', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'Delete…', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Delete Minuet in G?' });
    for (const closeWith of ['Escape', 'Enter']) {
      await opener.focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeFocused();
      await page.keyboard.press(closeWith);
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    }
  });

  test('form controls have labels, and hints and errors are read out', async ({ page }) => {
    const title = page.getByRole('textbox', { name: 'Title' });
    await expect(title).toHaveAccessibleDescription('As printed on the score');
    await expect(title).toHaveAttribute('aria-invalid', 'false');
    const email = page.getByRole('textbox', { name: 'Email' });
    await expect(email).toHaveAccessibleDescription('Enter a full email address');
    await expect(email).toHaveAttribute('aria-invalid', 'true');

    const sort = page.getByRole('combobox', { name: 'Sort by' });
    await sort.focus();
    await page.keyboard.press('t');
    await expect(sort).toHaveValue('Title');

    const themes = page.getByRole('group', { name: 'Theme' });
    await page.keyboard.press('Tab');
    await expect(themes.getByRole('radio', { name: 'Match device' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(themes.getByRole('radio', { name: 'Light' })).toBeChecked();

    await page.keyboard.press('Tab');
    const household = page.getByRole('checkbox', { name: 'Show in the household library' });
    await expect(household).toHaveAccessibleDescription('Everyone in the household can see it');
    await page.keyboard.press('Space');
    await expect(household).toBeChecked();
  });

  test('a notice can be dismissed and an error retried', async ({ page }) => {
    const notice = page.getByRole('status').filter({ hasText: 'Anna shared a piece with you' });
    await expect(notice).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss: Anna shared a piece with you' }).focus();
    await page.keyboard.press('Enter');
    await expect(notice).toHaveCount(0);

    await page.getByRole('button', { name: 'Try again' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'Tried again: 1' })).toBeVisible();
  });
});
