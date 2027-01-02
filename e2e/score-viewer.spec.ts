import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import {
  type FakeSpeakers,
  type Lead,
  type NotePlace,
  loudestSince,
  measureArrivals,
  measureLead,
  recordSound,
  startMeasuring,
} from './support/score-timing.ts';
import { expect, test } from './support/test.ts';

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

test('the cursor is on grace notes, and the notes after them, as they sound', async ({ page }) => {
  await recordSound(page);
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 9');
  await page
    .getByLabel('Or open a file')
    .setInputFiles(path.join(import.meta.dirname, 'music', 'grace-notes.musicxml'));
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 3');
  const notes = await page.locator('#score g.notehead use').evaluateAll((heads) =>
    heads
      .map((head) => head.getBoundingClientRect())
      .map((box) => ({ x: box.x + box.width / 2 + scrollX, y: box.y }))
      .sort((a, b) => a.x - b.x),
  );
  // Four notes, then a grace note and four notes, twice, all on one row.
  expect(notes).toHaveLength(14);
  const [slashed, afterSlashed, plain, afterPlain] = [4, 5, 9, 10].map((i) => notes[i]?.x ?? NaN);

  const since = await startMeasuring(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(statusOf(page)).toHaveText(/^Playing, bar 3/, { timeout: 15_000 });
  await page.waitForTimeout(2000);

  // A beat is a second. alphaTab plays a grace note for an eighth of one: a slashed one just before
  // the beat, and a plain one on it.
  const { arrivals, beatsLate } = await measureArrivals(page, since, 1000, [
    { x: slashed ?? NaN, dueAt: 3875 },
    { x: afterSlashed ?? NaN, dueAt: 4000 },
    { x: plain ?? NaN, dueAt: 8000 },
    { x: afterPlain ?? NaN, dueAt: 8125 },
  ]);
  expect(beatsLate.filter((late) => Math.abs(late) < 20).length).toBeGreaterThanOrEqual(8);
  for (const early of arrivals) expect(Math.abs(early)).toBeLessThan(LARGEST_LEAD_MS);
});

test('the cursor stays with triplets that the file doesn’t mark as triplets', async ({ page }) => {
  await recordSound(page);
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 9');
  await page
    .getByLabel('Or open a file')
    .setInputFiles(path.join(import.meta.dirname, 'music', 'unmarked-triplets.musicxml'));
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 2');
  const xs = await page.locator('#score g.notehead use').evaluateAll((heads) =>
    heads
      .map((head) => head.getBoundingClientRect())
      .map((box) => box.x + box.width / 2 + scrollX)
      .sort((a, b) => a - b),
  );
  expect(xs).toHaveLength(16);

  const since = await startMeasuring(page);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(statusOf(page)).toHaveText(/^Playing, bar 2/, { timeout: 10_000 });
  await page.waitForTimeout(3500);

  // In each bar, two beats of triplets and then two beats of one note, at a beat a second.
  const third = 1000 / 3;
  const bar = [0, 1, 2, 3, 4, 5, 6, 9].map((thirds) => thirds * third);
  const due = [...bar, ...bar.map((at) => at + 4000)];
  const { arrivals, beatsLate } = await measureArrivals(
    page,
    since,
    third,
    // The cursor waits on the first note, so its arrival says nothing.
    xs.map((x, index) => ({ x, dueAt: due[index] ?? NaN })).slice(1),
  );
  expect(beatsLate.filter((late) => Math.abs(late) < 20).length).toBeGreaterThanOrEqual(8);
  for (const early of arrivals) expect(Math.abs(early)).toBeLessThan(LARGEST_LEAD_MS);
});

test.describe('the score scrolls to keep the cursor in view', () => {
  for (const [name, viewport] of [
    ['a phone on its side', { width: 844, height: 390 }],
    ['a phone', { width: 390, height: 844 }],
  ] as const) {
    test(`on ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto(DEMO);
      await page.getByLabel('Piece').selectOption('Ode to Joy (guitar and bass tab)');
      await expect(statusOf(page)).toHaveText('Ready, bar 1 of 13');

      // The last bar starts out of view. Going back to bar 3 must not leave it under the controls.
      for (const bar of ['13', '3']) {
        await page.getByLabel('Bar').fill(bar);
        await page.getByRole('button', { name: 'Play from bar' }).click();
        await expect(statusOf(page)).toHaveText(`Playing, bar ${bar} of 13`);
        await expect
          .poll(() =>
            page.evaluate(() => {
              const row = document.querySelector('.score-current-bar')?.getBoundingClientRect();
              const controls = document.querySelector('header')?.getBoundingClientRect();
              if (!row || !controls) return false;
              const space = innerHeight - controls.bottom;
              // On its side, a phone is too short for a whole row of this tab, so its top must show.
              if (row.height > space) return Math.abs(row.top - controls.bottom) <= 1;
              return row.top >= controls.bottom - 1 && row.bottom <= innerHeight + 1;
            }),
          )
          .toBe(true);
      }

      const isCovered = await page.locator('header').evaluate((header) => {
        scrollTo(0, 150);
        const { width, height } = header.getBoundingClientRect();
        const points = Array.from({ length: 400 }, (_, i) => [
          ((i % 20) + 0.5) * (width / 20),
          (Math.floor(i / 20) + 0.5) * (height / 20),
        ]);
        return points.some(([x = 0, y = 0]) => !header.contains(document.elementFromPoint(x, y)));
      });
      expect(isCovered, 'the score is drawn over the controls').toBe(false);
    });
  }
});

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

test('a score that can’t be played in time can still be read', async ({ page }) => {
  // Swing, written out in the lengths of the notes but not in their types.
  const music = path.join(import.meta.dirname, 'music', 'unmarked-triplets.musicxml');
  const swung = readFileSync(music, 'utf8').replaceAll(
    /<duration>6<([^]*?)<duration>6</g,
    '<duration>8<$1<duration>4<',
  );
  await page.goto(DEMO);
  await expect(statusOf(page)).toHaveText('Ready, bar 1 of 9');
  await page
    .getByLabel('Or open a file')
    .setInputFiles({ name: 'swing.musicxml', mimeType: 'text/xml', buffer: Buffer.from(swung) });
  await expect(statusOf(page)).toHaveText(/^This score can be read but not played/);
  await expect(page.locator('#score g.notehead')).toHaveCount(16);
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
