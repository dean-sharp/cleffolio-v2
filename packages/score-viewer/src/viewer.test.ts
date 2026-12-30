// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { NotationEvents } from './notation.ts';
import type { PlayerEvents, PlayerLoadError } from './player.ts';
import type { ScoreLayout } from './score-layout.ts';
import { type ScoreViewer, createScoreViewer } from './viewer.ts';

const { player, notation } = vi.hoisted(() => ({
  player: {
    tick: 0,
    events: undefined as PlayerEvents | undefined,
    load: vi.fn((): Promise<PlayerLoadError | undefined> => Promise.resolve(undefined)),
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    stop: vi.fn(),
    seek: vi.fn(),
    setSpeed: vi.fn(),
    destroy: vi.fn(),
  },
  notation: {
    layout: [] as ScoreLayout,
    events: undefined as NotationEvents | undefined,
    create: vi.fn(() => Promise.resolve()),
    draw: vi.fn(() => Promise.resolve()),
    destroy: vi.fn(),
  },
}));

// The player needs a browser's audio, and the end-to-end tests cover it with real sound.
vi.mock('./player.ts', () => ({
  Player: function (_soundFont: unknown, events: PlayerEvents) {
    player.events = events;
    return player;
  },
}));
vi.mock('./verovio.ts', () => ({
  createVerovioNotation: async () => {
    await notation.create();
    return {
      attach: async (_host: HTMLElement, events: NotationEvents) => {
        notation.events = events;
        await notation.draw();
        events.onLayout(notation.layout);
      },
      destroy: notation.destroy,
    };
  },
}));

// A pickup, then five bars of four beats, with bars 1 and 2 repeated.
const file = path.join(import.meta.dirname, '../../../e2e/music/timing.musicxml');
const score = { format: 'musicxml', data: new Uint8Array(readFileSync(file)) } as const;
const layout: ScoreLayout = Array.from({ length: 6 }, (_, index) => ({
  system: Math.floor(index / 3),
  left: (index % 3) * 100,
  right: (index % 3) * 100 + 100,
  top: Math.floor(index / 3) * 200,
  bottom: Math.floor(index / 3) * 200 + 40,
  onsets: [{ ticks: 0, x: (index % 3) * 100 + 20 }],
}));

let container: HTMLElement;
let viewer: ScoreViewer;
let drawFrame: () => void;
const scrollIntoView = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  player.tick = 0;
  notation.layout = layout;
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array())));
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    drawFrame = callback;
    return 1;
  });
  Element.prototype.scrollIntoView = scrollIntoView;
  container = document.createElement('div');
  viewer = createScoreViewer(container, { soundFontUrl: '/sounds', musicFontUrl: '/font' });
});

afterEach(() => {
  viewer.destroy();
  vi.unstubAllGlobals();
});

function cursor(): { visibility: string; transform: string } {
  const element = container.querySelector<HTMLElement>('.score-cursor');
  if (!element) throw new Error('There is no cursor');
  return element.style;
}

test('loads a score and says when it can be played', async () => {
  expect(viewer.state.ready).toBe(false);
  await viewer.play();
  expect(player.play).not.toHaveBeenCalled();

  expect(await viewer.load(score)).toBeUndefined();
  expect(viewer.state).toMatchObject({ ready: true, barCount: 6, barIndex: 0 });
  await viewer.play();
  expect(player.play).toHaveBeenCalledOnce();
});

test('the cursor and the bar number follow the sound', async () => {
  drawFrame();
  expect(cursor().visibility).toBe('hidden');

  await viewer.load(score);
  player.tick = 960;
  drawFrame();
  expect(cursor().visibility).toBe('visible');
  expect(cursor().transform).toContain('translate(119px');
  expect(viewer.state.barIndex).toBe(1);
});

test('scrolls to a new row, but only while playing', async () => {
  await viewer.load(score);
  player.tick = 960 * 9;
  drawFrame();
  expect(viewer.state.barIndex).toBe(3);
  player.tick = 0;
  drawFrame();
  expect(scrollIntoView).not.toHaveBeenCalled();

  player.events?.playingChanged(true);
  player.tick = 960 * 9;
  drawFrame();
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

test('lines up the top of a row that is too tall to fit', async () => {
  const pageHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get');
  await viewer.load(score);
  player.events?.playingChanged(true);
  // The rows are 40 px tall.
  for (const [height, block] of [
    [100, 'nearest'],
    [30, 'start'],
  ] as const) {
    pageHeight.mockReturnValue(height);
    player.tick = player.tick === 0 ? 960 * 9 : 0;
    drawFrame();
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block, behavior: 'smooth' });
  }
  pageHeight.mockRestore();
});

test('a click plays from that bar, the first time it comes', async () => {
  await viewer.load(score);
  const surface = container.firstElementChild;
  surface?.dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 20 }));
  await vi.waitFor(() => {
    expect(player.play).toHaveBeenCalledOnce();
  });
  expect(player.seek).toHaveBeenCalledWith(960 * 5);

  surface?.dispatchEvent(new MouseEvent('click', { clientX: 250, clientY: 120 }));
  await viewer.playFromBar(99);
  expect(player.seek).toHaveBeenCalledOnce();
});

test('passes on commands, and tells listeners what changed', async () => {
  await viewer.load(score);
  const listener = vi.fn();
  const unsubscribe = viewer.subscribe(listener);
  viewer.setSpeed(0.5);
  player.events?.tempoChanged(120);
  player.events?.tempoChanged(120);
  expect(listener).toHaveBeenCalledTimes(2);
  expect(viewer.state).toMatchObject({ speed: 0.5, originalBpm: 120 });
  expect(player.setSpeed).toHaveBeenCalledWith(0.5);

  unsubscribe();
  viewer.pause();
  viewer.stop();
  player.events?.playingChanged(true);
  expect(player.pause).toHaveBeenCalledOnce();
  expect(listener).toHaveBeenCalledTimes(2);
});

test('refuses a file it can’t read', async () => {
  const data = new TextEncoder().encode('not music');
  expect(await viewer.load({ format: 'musicxml', data })).toMatchObject({ code: 'unreadable' });
  expect(viewer.state.ready).toBe(false);
});

test('refuses a score that the two engines count differently', async () => {
  notation.layout = layout.slice(1);
  expect(await viewer.load(score)).toMatchObject({ code: 'bars_disagree' });
  expect(notation.destroy).toHaveBeenCalledOnce();
});

test('shows, but won’t play, a score whose notes the two engines time differently', async () => {
  notation.layout = layout.map((bar, index) => ({ ...bar, hasUnplayedNotes: index === 3 }));
  expect(await viewer.load(score)).toMatchObject({ code: 'notes_disagree' });
  expect(notation.destroy).not.toHaveBeenCalled();
  expect(viewer.state.ready).toBe(false);
  await viewer.playFromBar(0);
  expect(player.play).not.toHaveBeenCalled();
  drawFrame();
  expect(cursor().visibility).toBe('hidden');
});

test('says so if the sounds can’t be loaded', async () => {
  player.load.mockResolvedValueOnce('sounds_unavailable');
  expect(await viewer.load(score)).toMatchObject({ code: 'sounds_unavailable' });
  expect(viewer.state.ready).toBe(false);
});

test('a score that can’t be played isn’t blamed on the sounds, and stays on the page', async () => {
  player.load.mockResolvedValueOnce('cannot_play');
  expect(await viewer.load(score)).toMatchObject({ code: 'cannot_play' });
  expect(viewer.state.ready).toBe(false);
  expect(notation.destroy).not.toHaveBeenCalled();
});

test('scrolls to the row it starts from, if that was chosen while stopped', async () => {
  await viewer.load(score);
  player.tick = 960 * 9;
  drawFrame();
  expect(scrollIntoView).not.toHaveBeenCalled();
  player.events?.playingChanged(true);
  drawFrame();
  drawFrame();
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

test('only the last of two loads counts', async () => {
  const results = await Promise.all([viewer.load(score), viewer.load(score)]);
  expect(results).toEqual([undefined, undefined]);
  expect(player.load).toHaveBeenCalledOnce();
  expect(viewer.state.ready).toBe(true);
});

test('says so if the drawing engine can’t be loaded, and tries again next time', async () => {
  notation.create.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await viewer.load(score)).toMatchObject({ code: 'engine_unavailable' });
  expect(viewer.state.ready).toBe(false);
  expect(await viewer.load(score)).toBeUndefined();
  expect(viewer.state.ready).toBe(true);
});

test('says so if the score can’t be drawn', async () => {
  notation.draw.mockRejectedValueOnce(new Error('broken'));
  expect(await viewer.load(score)).toMatchObject({ code: 'cannot_draw' });
  expect(notation.destroy).toHaveBeenCalledOnce();
  expect(viewer.state.ready).toBe(false);
});

test('takes the score away if it can’t be drawn again, until the next load', async () => {
  await viewer.load(score);
  notation.events?.onError(new Error('broken'));
  expect(viewer.state).toMatchObject({ ready: false, error: { code: 'cannot_draw' } });
  expect(notation.destroy).toHaveBeenCalledOnce();

  await viewer.load(score);
  expect(viewer.state).toMatchObject({ ready: true, error: undefined });
});

test('a score that can’t be drawn again while the sounds load is an error', async () => {
  player.load.mockImplementationOnce(() => {
    notation.events?.onError(new Error('broken'));
    return Promise.resolve(undefined);
  });
  expect(await viewer.load(score)).toMatchObject({ code: 'cannot_draw' });
  expect(viewer.state.ready).toBe(false);
});

test('a replaced load doesn’t report that its sounds failed', async () => {
  const { promise, resolve } = Promise.withResolvers<PlayerLoadError>();
  player.load.mockReturnValueOnce(promise);
  const first = viewer.load(score);
  await vi.waitFor(() => {
    expect(player.load).toHaveBeenCalledOnce();
  });
  expect(await viewer.load(score)).toBeUndefined();

  resolve('sounds_unavailable');
  expect(await first).toBeUndefined();
  expect(viewer.state.ready).toBe(true);
});

test.each([
  ['drawing engine', notation.create],
  ['drawing', notation.draw],
])('a replaced load doesn’t report that its %s failed', async (_name, step) => {
  const { promise, reject } = Promise.withResolvers<undefined>();
  step.mockReturnValueOnce(promise);
  const first = viewer.load(score);
  await vi.waitFor(() => {
    expect(step).toHaveBeenCalledOnce();
  });
  expect(await viewer.load(score)).toBeUndefined();

  reject(new Error('too late'));
  expect(await first).toBeUndefined();
  expect(viewer.state.ready).toBe(true);
});
