import * as alphaTab from '@coderline/alphatab';
import { fitMarking, scaleAbout } from './fit-marking.ts';
import type { Notation, NotationEvents } from './notation.ts';
import { BarTimes } from './note-times.ts';
import { type BarLayout, type PlayedBar, type ScoreLayout, tidyOnsets } from './score-layout.ts';

export type AlphaTabScore = alphaTab.model.Score;

export interface Performance {
  midi: alphaTab.midi.MidiFile;
  /** The bars in the order they are played, with repeats written out. */
  playedBars: readonly PlayedBar[];
  transpositions: Map<number, number>;
  /** How far the player's ticks are ahead of the score's, when grace notes come before bar 1. */
  tickShift: number;
}

/** Reads any supported file. Returns undefined if alphaTab can't read it. */
export function readScore(data: Uint8Array): AlphaTabScore | undefined {
  try {
    return alphaTab.importer.ScoreLoader.loadScoreFromBytes(data);
  } catch {
    // Broken files make its importers fail in many ways, not only with UnsupportedFormatError.
    return undefined;
  }
}

export function createPerformance(score: AlphaTabScore): Performance {
  const midi = new alphaTab.midi.MidiFile();
  const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midi);
  const generator = new alphaTab.midi.MidiFileGenerator(score, new alphaTab.Settings(), handler);
  // The player applies them, as in alphaTab's own viewer.
  generator.applyTranspositionPitches = false;
  generator.generate();
  return {
    midi,
    playedBars: generator.tickLookup.masterBars.map((bar) => ({
      barIndex: bar.masterBar.index,
      startTick: bar.start,
      endTick: bar.end,
    })),
    transpositions: generator.transpositionPitches,
    tickShift: handler.tickShift,
  };
}

/** Reads when alphaTab plays the notes of each written bar. */
export function readNoteTimes(score: AlphaTabScore): BarTimes[] {
  const staves = score.tracks.flatMap((track) => track.staves);
  return score.masterBars.map((_, barIndex) => {
    const times = new BarTimes();
    const voices = staves.flatMap((staff) => staff.bars[barIndex]?.voices ?? []);
    const beats = voices.flatMap((voice) => (voice.isEmpty ? [] : voice.beats));
    for (const beat of beats) {
      if (beat.graceType !== alphaTab.model.GraceType.None) continue;
      times.addNote(beat.displayStart, beat.playbackStart);
      const graces = beat.graceGroup?.beats.filter(isPlayedGrace) ?? [];
      if (graces.length > 0) {
        times.addGraces(
          beat.displayStart,
          graces.map((grace) => grace.playbackStart),
        );
      }
    }
    // Grace notes that end a bar have a group that no note completes.
    const endings = new Set(beats.map(({ graceGroup }) => graceGroup));
    for (const group of endings) {
      if (!group || group.isComplete) continue;
      times.addEnding(group.beats.filter(isPlayedGrace).map((grace) => grace.playbackStart));
    }
    return times;
  });
}

/** alphaTab also uses grace beats for bends, which are part of the note they belong to. */
function isPlayedGrace({ graceType }: alphaTab.model.Beat): boolean {
  const { BeforeBeat, OnBeat } = alphaTab.model.GraceType;
  return graceType === BeforeBeat || graceType === OnBeat;
}

/** Reads where alphaTab drew each bar and beat. */
export function readAlphaTabLayout(bounds: alphaTab.rendering.BoundsLookup): ScoreLayout {
  const layout: BarLayout[] = [];
  bounds.staffSystems.forEach((system, systemIndex) => {
    for (const bar of system.bars) {
      const { x, y, w, h } = bar.visualBounds;
      const beats = bar.bars.flatMap((staff) => staff.beats);
      const onsetsOf = (chosen: typeof beats) =>
        chosen.map(({ beat, onNotesX }) => ({ ticks: beat.playbackStart, x: onNotesX }));
      layout[bar.index] = {
        system: systemIndex,
        left: x,
        right: x + w,
        top: y,
        bottom: y + h,
        onsets: tidyOnsets(
          onsetsOf(beats.filter(({ beat }) => beat.graceType === alphaTab.model.GraceType.None)),
          onsetsOf(beats.filter(({ beat }) => isPlayedGrace(beat))),
        ),
      };
    }
  });
  return layout;
}

/** Draws tabs with alphaTab. */
export class AlphaTabNotation implements Notation {
  readonly #score: AlphaTabScore;
  readonly #musicFontUrl: string;
  #api: alphaTab.AlphaTabApi | undefined;
  #observer: MutationObserver | undefined;
  /** Ends a wait for the first drawing. */
  #stopWaiting: (() => void) | undefined;

  constructor(score: AlphaTabScore, musicFontUrl: string) {
    this.#score = score;
    this.#musicFontUrl = musicFontUrl;
  }

  attach(host: HTMLElement, events: NotationEvents): Promise<void> {
    const settings = new alphaTab.Settings();
    settings.core.smuflFontSources = new Map([[alphaTab.FontFileFormat.Woff2, this.#musicFontUrl]]);
    // alphaTab's own player and cursor stay off. See the README for what is wrong with the cursor.
    settings.player.playerMode = alphaTab.PlayerMode.Disabled;
    const api = new alphaTab.AlphaTabApi(host, settings);
    this.#api = api;

    // alphaTab adds each part of the score when it scrolls into view, so there is no one moment when
    // everything is drawn.
    const tempoTexts = tempoTextsOf(this.#score);
    this.#observer = new MutationObserver(() => {
      fitTempoMarks(host, tempoTexts);
    });
    this.#observer.observe(host, { childList: true, subtree: true });

    return new Promise((resolve, reject) => {
      this.#stopWaiting = resolve;
      let drawn = false;
      api.error.on((error) => {
        if (drawn) events.onError(error);
        else reject(error);
      });
      api.postRenderFinished.on(() => {
        if (!api.boundsLookup) return;
        events.onLayout(readAlphaTabLayout(api.boundsLookup));
        drawn = true;
        resolve();
      });
      api.renderScore(
        this.#score,
        this.#score.tracks.map((track) => track.index),
      );
    });
  }

  destroy(): void {
    this.#observer?.disconnect();
    this.#api?.destroy();
    this.#stopWaiting?.();
  }
}

function tempoTextsOf(score: AlphaTabScore): Set<string> {
  const texts = score.masterBars.flatMap((bar) => bar.tempoAutomations.map(({ text }) => text));
  return new Set(texts.map((text) => text.trim()).filter((text) => text !== ''));
}

/** alphaTab lets a long tempo mark run off the page. It keeps no space for a second line. */
function fitTempoMarks(host: HTMLElement, tempoTexts: ReadonlySet<string>): void {
  for (const text of host.querySelectorAll<SVGTextElement>('svg > text')) {
    if (!tempoTexts.has(text.textContent.trim())) continue;
    // A tempo mark is three elements in a row: the words, the note symbol and the number.
    const symbol = text.nextElementSibling;
    const value = symbol?.nextElementSibling;
    if (!symbol || !value) continue;
    const mark = {
      left: text.getBoundingClientRect().left,
      right: value.getBoundingClientRect().right,
    };
    const { shift, scale } = fitMarking(mark, host.getBoundingClientRect());
    if (shift === 0) continue;

    const x = Number(text.getAttribute('x'));
    const y = Number(text.getAttribute('y'));
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('transform', scaleAbout({ x, y }, { x: x + shift, y }, scale));
    text.before(group);
    group.append(text, symbol, value);
  }
}
