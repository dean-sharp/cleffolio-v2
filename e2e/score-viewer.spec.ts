import path from 'node:path';
import { type Locator, type Page, expect, test } from '@playwright/test';
import {
  type FakeSpeakers,
  type Lead,
  type NotePlace,
  loudestSince,
  measureLead,
  recordSound,
  startMeasuring,
} from './support/score-timing.ts';

const DEMO = 'http://localhost:5174/';
/** The target in the issue. Don't raise it. */
const LARGEST_LEAD_MS = 50;

/** The pickup, then bars 1 and 2, the first ending, bars 1 and 2 again, the second ending, bar 5. */
const PLAYED = [
  0,
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16],
  ...[17, 18, 19, 20],
];
const NOTES_WRITTEN = 21;

async function openTimingPiece(page: Page, file: string, speakers?: FakeSpeakers): Promise<void> {
  await recordSound(page, speakers);
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 9');
  await page
    .getByLabel('Or open a file')
    .setInputFiles(path.join(import.meta.dirname, 'music', file));
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 6');
}

/** The tempo is a live region too, so the role alone isn't enough. */
function statusOf(page: Page): Locator {
  return page.locator('#status');
}

/** Reads the notes off the page, without asking the score viewer. Each is followed by a rest. */
async function findNotes(page: Page): Promise<NotePlace[]> {
  const readSymbols = () =>
    page.evaluate(() => {
      const EIGHTH_REST = '\uE4E6';
      const drawn = [
        ...document.querySelectorAll('#score g.notehead use, #score g.rest use'),
        // In the tab, only the fret numbers are in this font.
        ...[...document.querySelectorAll('#score svg text')].filter(
          (text) =>
            text.textContent === EIGHTH_REST ||
            (/^[1358]$/.test(text.textContent) &&
              text.getAttribute('style')?.includes('14px Arial')),
        ),
      ];
      return drawn.map((symbol) => {
        const box = symbol.getBoundingClientRect();
        return { x: box.x + box.width / 2 + scrollX, y: box.y + box.height / 2 + scrollY };
      });
    });
  // alphaTab adds the rows to the page a little after it has laid them out.
  await expect.poll(async () => (await readSymbols()).length).toBe(NOTES_WRITTEN * 2);
  const symbols = await readSymbols();
  // By row, then from left to right. The rows are much further apart than the notes on one.
  symbols.sort((a, b) => (Math.abs(a.y - b.y) > 50 ? a.y - b.y : a.x - b.x));
  return symbols.flatMap((note, index) => {
    const rest = symbols[index + 1];
    return index % 2 === 0 && rest ? [{ ...note, restX: rest.x, index: index / 2 }] : [];
  });
}

function inOrder(notes: readonly NotePlace[], order: readonly number[]): NotePlace[] {
  return order.flatMap((index) => notes[index] ?? []);
}

function expectTogether(lead: Lead, notes: number): void {
  expect(lead.notesHeard).toBe(notes);
  // The cursor was seen on its way between nearly all the notes, even on a slow machine.
  expect(lead.leads.length).toBeGreaterThan(notes * 5);
  expect(Math.max(...lead.leads), 'ahead of the sound').toBeLessThan(LARGEST_LEAD_MS);
  expect(Math.min(...lead.leads), 'behind the sound').toBeGreaterThan(-LARGEST_LEAD_MS);
}

/** Waits until the cursor is in the silence after a note, where a command can't cut a note in two. */
async function waitForSilenceAfter(page: Page, note: NotePlace, next: NotePlace): Promise<void> {
  await page.waitForFunction(
    ({ note, next }) => {
      const [, x = 0] = window.recording.frames.at(-1) ?? [];
      const share = (x - note.restX) / (next.x - note.restX);
      return share > 0.1 && share < 0.4;
    },
    { note, next },
    { polling: 'raf' },
  );
}

for (const file of ['timing.musicxml', 'timing.gp']) {
  test.describe(`the cursor stays with the sound in ${file}`, () => {
    test('from the first note, through a pickup and a repeat to the end', async ({ page }) => {
      await openTimingPiece(page, file);
      const notes = await findNotes(page);
      const since = await startMeasuring(page);
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(statusOf(page)).toHaveText(/^Playing/);
      await expect(statusOf(page)).toHaveText('Ready, bar 1 of 6', { timeout: 20_000 });

      const lead = await measureLead(page, since, inOrder(notes, PLAYED));
      expectTogether(lead, PLAYED.length);
      expect(lead.noteInterval).toBeCloseTo(500, -1);
    });

    test('when the browser is slow to say how late the speakers are', async ({ page }) => {
      await openTimingPiece(page, file, { latencyMs: 180, unknownForMs: 300 });
      const notes = await findNotes(page);
      const since = await startMeasuring(page);
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await page.waitForTimeout(3000);

      expectTogether(await measureLead(page, since, inOrder(notes, PLAYED.slice(0, 5))), 5);
    });

    test('after a pause, a tempo change and a jump to a bar', async ({ page }) => {
      await openTimingPiece(page, file);
      const notes = await findNotes(page);
      const [second, third, fourth, fifth] = inOrder(notes, [1, 2, 3, 4]);
      if (!second || !third || !fourth || !fifth) throw new Error('The piece has too few notes');
      await page.getByRole('button', { name: 'Play', exact: true }).click();

      await waitForSilenceAfter(page, second, third);
      await page.getByRole('button', { name: 'Pause' }).click();
      await page.waitForTimeout(600);
      let since = await startMeasuring(page);
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await page.waitForTimeout(2600);
      expectTogether(await measureLead(page, since, inOrder(notes, [2, 3, 4, 5])), 4);

      await page.getByRole('button', { name: 'Stop' }).click();
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      await waitForSilenceAfter(page, third, fourth);
      since = await startMeasuring(page);
      await page.getByLabel('Tempo').fill('60');
      await page.waitForTimeout(3600);
      const slower = await measureLead(page, since, inOrder(notes, [3, 4, 5, 6]));
      expectTogether(slower, 4);
      expect(slower.noteInterval).toBeCloseTo(500 / 0.6, -1);

      await page.getByLabel('Tempo').fill('100');
      const [seventh, eighth, target] = inOrder(notes, [7, 8, 14]);
      if (!seventh || !eighth || !target) throw new Error('The piece has too few notes');
      await waitForSilenceAfter(page, seventh, eighth);
      since = await startMeasuring(page);
      // The second note of the bar, to show that a click anywhere in it starts from its first note.
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(2300);
      const jumped = await measureLead(page, since, inOrder(notes, [13, 14, 15, 16]));
      expectTogether(jumped, 4);
    });
  });
}

test('the demo plays a piano piece, a multi-instrument piece and a tab', async ({ page }) => {
  await recordSound(page);
  await page.goto(DEMO);
  for (const [piece, bars] of [
    ['Moonlight Sonata, opening (piano)', 9],
    ['Evening Walk (flute, violin, cello)', 10],
    ['Ode to Joy (guitar and bass tab)', 13],
  ] as const) {
    await page.getByLabel('Piece').selectOption(piece);
    const status = statusOf(page);
    await expect(status).toHaveText(`Ready, bar 1 of ${String(bars)}`);
    const since = await startMeasuring(page);
    await page.getByLabel('Bar').fill('3');
    await page.getByRole('button', { name: 'Play from bar' }).click();
    await expect(status).toHaveText(`Playing, bar 3 of ${String(bars)}`);
    await expect.poll(() => loudestSince(page, since)).toBeGreaterThan(0.001);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(status).toHaveText(`Ready, bar 1 of ${String(bars)}`);
  }
});

test('a file that is not a score is refused with a message', async ({ page }) => {
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText(/^Ready/);
  await page
    .getByLabel('Or open a file')
    .setInputFiles({ name: 'x.musicxml', mimeType: 'text/xml', buffer: Buffer.from('not music') });
  await expect(statusOf(page)).toHaveText('This file could not be read as a score.');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
});

test('says so if the drawing engine can’t be fetched, and works on the next try', async ({
  page,
}) => {
  const engine = /assets\/verovio-.*\.js/;
  await page.route(engine, (route) => route.abort());
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText(
    'Part of the score viewer could not be loaded. Check your connection and try again.',
  );

  await page.unroute(engine);
  await page
    .getByLabel('Or open a file')
    .setInputFiles(path.join(import.meta.dirname, 'music', 'timing.musicxml'));
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 6');
});

test('fetches the sounds again after a failed download', async ({ page }) => {
  const sounds = /assets\/sonivox-.*\.sf3/;
  await page.route(sounds, (route) => route.abort());
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText('The instrument sounds could not be loaded.');

  await page.unroute(sounds);
  await page.getByLabel('Piece').selectOption('Evening Walk (flute, violin, cello)');
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 10');
});

test.describe('at phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const [piece, marking] of [
    ['Moonlight Sonata, opening (piano)', 'senza'],
    ['Ode to Joy (guitar and bass tab)', 'Allegro moderato'],
  ] as const) {
    test(`a long tempo marking stays on the page: ${piece}`, async ({ page }) => {
      await page.goto(DEMO);
      await page.getByLabel('Piece').selectOption(piece);
      await expect(statusOf(page)).toHaveText(/^Ready/);
      const score = page.locator('#score');
      await expect(score.getByText(marking).first()).toBeVisible();

      const edges = await score.evaluate((element) => ({
        page: element.getBoundingClientRect().right,
        text: [...element.querySelectorAll('svg text')].map(
          (text) => text.getBoundingClientRect().right,
        ),
      }));
      expect(Math.max(...edges.text)).toBeLessThanOrEqual(edges.page + 0.5);
    });
  }
});
