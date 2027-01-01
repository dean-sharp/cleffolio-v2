import {
  AlphaTabNotation,
  type AlphaTabScore,
  type Performance,
  createPerformance,
  readNoteTimes,
  readScore,
} from './alphatab.ts';
import { Cursor } from './cursor.ts';
import type { Notation } from './notation.ts';
import { Player } from './player.ts';
import { type ScoreLayout, barAtPoint, cursorAt } from './score-layout.ts';

export type ScoreFormat = 'musicxml' | 'guitar-pro';

export interface ScoreFile {
  format: ScoreFormat;
  data: Uint8Array;
}

/** Files the viewer needs. The app decides where they are served from. */
export interface ScoreAssets {
  /** An SF2 or SF3 file with the instrument sounds. */
  soundFontUrl: string;
  /** The Bravura music font, as WOFF2. */
  musicFontUrl: string;
}

export interface ScoreLoadError {
  /** What an app chooses its own message by. */
  code: keyof typeof ERROR_MESSAGES;
  /** For developers, in English. Not for an app to show. */
  message: string;
}

const ERROR_MESSAGES = {
  unreadable: 'This file could not be read as a score.',
  engine_unavailable:
    'Part of the score viewer could not be loaded. Check your connection and try again.',
  cannot_draw: 'This score could not be drawn.',
  bars_disagree: 'The bars that are drawn and the bars that are played do not match.',
  notes_disagree:
    'This score can be read but not played, because its written notes and their timing do not match.',
  cannot_play: 'This score could not be prepared for playing.',
  sounds_unavailable: 'The instrument sounds could not be loaded.',
};

/** Errors that only stop a score from being played. It stays on the page to be read. */
const STILL_READABLE = new Set<ScoreLoadError['code']>([
  'notes_disagree',
  'cannot_play',
  'sounds_unavailable',
]);

function loadError(code: ScoreLoadError['code']): ScoreLoadError {
  return { code, message: ERROR_MESSAGES[code] };
}

export interface ScoreState {
  /** Whether a score is loaded and can be played. */
  ready: boolean;
  playing: boolean;
  /** How many bars are written, not counting repeats. */
  barCount: number;
  /** The bar at the cursor, counted from 0. A pickup bar is bar 0. */
  barIndex: number;
  /** The written tempo at the cursor, in quarter notes a minute. */
  originalBpm: number;
  /** 1 is the written tempo. */
  speed: number;
  /** Set if a loaded score had to be taken away, because it couldn't be drawn at a new width. */
  error: ScoreLoadError | undefined;
}

/** Shows and plays a score. The caller doesn't need to know which engine draws it. */
export interface ScoreViewer {
  readonly state: ScoreState;
  /**
   * Replaces the score. Returns an error if it can't be shown and played. Returns nothing if
   * another load replaced this one.
   */
  load(file: ScoreFile): Promise<ScoreLoadError | undefined>;
  play(): Promise<void>;
  /** Stops where it is. */
  pause(): void;
  /** Stops and goes back to the start. */
  stop(): void;
  playFromBar(barIndex: number): Promise<void>;
  setSpeed(speed: number): void;
  /** Calls the listener after each change of state. Returns a function that ends it. */
  subscribe(listener: (state: ScoreState) => void): () => void;
  destroy(): void;
}

const EMPTY: ScoreState = {
  ready: false,
  playing: false,
  barCount: 0,
  barIndex: 0,
  originalBpm: 0,
  speed: 1,
  error: undefined,
};

/** Creates a viewer inside an element, and fits the score to the element's width. */
export function createScoreViewer(container: HTMLElement, assets: ScoreAssets): ScoreViewer {
  return new EngineScoreViewer(container, assets);
}

class EngineScoreViewer implements ScoreViewer {
  readonly #assets: ScoreAssets;
  readonly #surface = document.createElement('div');
  readonly #cursor: Cursor;
  readonly #player: Player;
  readonly #listeners = new Set<(state: ScoreState) => void>();
  #state = EMPTY;
  #notation: Notation | undefined;
  #host: HTMLElement | undefined;
  #performance: Performance | undefined;
  #layout: ScoreLayout = [];
  /** Goes up with each load, so that a slow one can tell it was replaced. */
  #loadCount = 0;
  #frame = 0;

  constructor(container: HTMLElement, assets: ScoreAssets) {
    this.#assets = assets;
    // Scores are black on white in both themes.
    Object.assign(this.#surface.style, {
      position: 'relative',
      // Keeps alphaTab's layers from covering the app's own controls.
      isolation: 'isolate',
      background: '#fff',
      color: '#000',
    });
    this.#surface.addEventListener('click', this.#onClick);
    container.append(this.#surface);
    this.#cursor = new Cursor(this.#surface);
    this.#player = new Player(() => fetchBytes(assets.soundFontUrl), {
      playingChanged: (playing) => {
        this.#update({ playing });
      },
      tempoChanged: (originalBpm) => {
        this.#update({ originalBpm });
      },
    });
    this.#followSound();
  }

  get state(): ScoreState {
    return this.#state;
  }

  async load(file: ScoreFile): Promise<ScoreLoadError | undefined> {
    const load = ++this.#loadCount;
    const isCurrent = () => load === this.#loadCount;
    this.#clear();
    const code = await this.#open(file, isCurrent);
    // The score on the page is another one by now, so this one's errors no longer matter.
    if (!code || !isCurrent()) return undefined;
    if (!STILL_READABLE.has(code)) this.#clear();
    return loadError(code);
  }

  /** Stops early, without an error, once `isCurrent` says that the load was replaced. */
  async #open(
    file: ScoreFile,
    isCurrent: () => boolean,
  ): Promise<ScoreLoadError['code'] | undefined> {
    const score = readScore(file.data);
    if (!score) return 'unreadable';

    let notation: Notation | undefined;
    try {
      notation =
        file.format === 'musicxml'
          ? await drawWithVerovio(file.data, score)
          : new AlphaTabNotation(score, this.#assets.musicFontUrl);
    } catch {
      return 'engine_unavailable';
    }
    if (!notation) return 'unreadable';
    if (!isCurrent()) {
      notation.destroy();
      return undefined;
    }

    const host = document.createElement('div');
    this.#surface.prepend(host);
    this.#host = host;
    this.#notation = notation;
    try {
      await notation.attach(host, {
        onLayout: (layout) => {
          if (isCurrent()) this.#layout = layout;
        },
        onError: () => {
          if (!isCurrent()) return;
          this.#clear();
          this.#update({ error: loadError('cannot_draw') });
        },
      });
    } catch {
      return 'cannot_draw';
    }
    if (!isCurrent()) return undefined;

    // The cursor finds its place by bar number, so both engines must count the same bars.
    if (this.#layout.length !== score.masterBars.length) return 'bars_disagree';
    if (this.#layout.some((bar) => bar.hasUnplayedNotes)) return 'notes_disagree';

    let performance: Performance;
    try {
      performance = createPerformance(score);
    } catch {
      return 'cannot_play';
    }
    const error = await this.#player.load(performance);
    if (error) return error;
    if (!isCurrent()) return undefined;
    // It can be drawn again, and fail, while the sounds are loading.
    if (this.#state.error) return this.#state.error.code;
    this.#performance = performance;
    this.#update({ ready: true, barCount: score.masterBars.length });
    return undefined;
  }

  async play(): Promise<void> {
    if (this.#state.ready) await this.#player.play();
  }

  pause(): void {
    this.#player.pause();
  }

  stop(): void {
    this.#player.stop();
  }

  async playFromBar(barIndex: number): Promise<void> {
    // A repeated bar starts from its first time through.
    const bar = this.#performance?.playedBars.find((played) => played.barIndex === barIndex);
    if (!bar) return;
    this.#player.seek(bar.startTick);
    await this.play();
  }

  setSpeed(speed: number): void {
    this.#player.setSpeed(speed);
    this.#update({ speed });
  }

  subscribe(listener: (state: ScoreState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  destroy(): void {
    this.#loadCount++;
    cancelAnimationFrame(this.#frame);
    this.#listeners.clear();
    this.#notation?.destroy();
    this.#notation = undefined;
    this.#player.destroy();
    this.#cursor.remove();
    this.#surface.remove();
  }

  readonly #onClick = (event: MouseEvent): void => {
    const { left, top } = this.#surface.getBoundingClientRect();
    const barIndex = barAtPoint(this.#layout, event.clientX - left, event.clientY - top);
    if (barIndex !== undefined) void this.playFromBar(barIndex);
  };

  /** Moves the cursor on every frame, to wherever the sound is by then. */
  #followSound(): void {
    this.#frame = requestAnimationFrame(() => {
      const position =
        this.#performance &&
        cursorAt(this.#layout, this.#performance.playedBars, this.#player.tick);
      this.#cursor.moveTo(position, this.#state.playing);
      if (position) this.#update({ barIndex: position.barIndex });
      this.#followSound();
    });
  }

  #clear(): void {
    this.#player.stop();
    this.#notation?.destroy();
    this.#host?.remove();
    this.#notation = undefined;
    this.#performance = undefined;
    this.#layout = [];
    this.#update({ ready: false, barCount: 0, barIndex: 0, error: undefined });
  }

  #update(change: Partial<ScoreState>): void {
    const next = { ...this.#state, ...change };
    const keys = Object.keys(change) as (keyof ScoreState)[];
    if (keys.every((key) => next[key] === this.#state[key])) return;
    this.#state = next;
    for (const listener of this.#listeners) listener(next);
  }
}

/** Verovio is several megabytes, so it is only fetched for the scores that need it. */
async function drawWithVerovio(
  data: Uint8Array,
  score: AlphaTabScore,
): Promise<Notation | undefined> {
  const { createVerovioNotation } = await import('./verovio.ts');
  return createVerovioNotation(data, readNoteTimes(score));
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${String(response.status)}`);
  return new Uint8Array(await response.arrayBuffer());
}
