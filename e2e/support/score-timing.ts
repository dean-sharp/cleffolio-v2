import type { Page } from '@playwright/test';

/**
 * Compares what is heard with where the cursor is.
 *
 * It listens to the samples on their way to the speakers and reads the cursor off the page, and it
 * doesn't ask the score viewer about either. The music it plays has a short note then silence on
 * every beat, so that each note can be found in the recorded sound.
 */

/** [time heard, loudest sample]. Times are on the clock of `performance.now()`. */
type Sound = [at: number, peak: number];
type CursorFrame = [at: number, x: number, top: number, bottom: number];

const NOWHERE: CursorFrame = [NaN, NaN, NaN, NaN];
/** Rows of music are further apart than this, and the notes on one row are closer. */
const ROW_HEIGHT = 40;

interface Recording {
  context: AudioContext | undefined;
  /** [context time, loudest sample] */
  peaks: [number, number][];
  /** How far `performance.now()` is ahead of the context's clock at the speakers. */
  offsets: number[];
  frames: CursorFrame[];
}

declare global {
  interface Window {
    recording: Recording;
  }
}

export interface FakeSpeakers {
  /** How late the sound leaves the speakers. */
  latencyMs: number;
  /** How long after starting the browser goes on saying that there is no delay. */
  unknownForMs: number;
}

/** Call before opening the page. */
export async function recordSound(page: Page, speakers?: FakeSpeakers): Promise<void> {
  await page.addInitScript((fake) => {
    const recording: Recording = { context: undefined, peaks: [], offsets: [], frames: [] };
    window.recording = recording;

    const processor = `registerProcessor('recorder', class extends AudioWorkletProcessor {
      process([channels]) {
        let peak = 0;
        for (const channel of channels) for (const s of channel) peak = Math.max(peak, Math.abs(s));
        this.port.postMessage([currentTime, peak]);
        return true;
      }
    })`;
    const processorUrl = URL.createObjectURL(
      new Blob([processor], { type: 'application/javascript' }),
    );
    const recorders = new WeakMap<BaseAudioContext, Promise<AudioWorkletNode>>();
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        recording.context = this;
        recorders.set(
          this,
          this.audioWorklet.addModule(processorUrl).then(() => {
            const recorder = new AudioWorkletNode(this, 'recorder');
            recorder.port.onmessage = ({ data }: MessageEvent<[number, number]>) => {
              recording.peaks.push(data);
            };
            return recorder;
          }),
        );
      }
    };
    const connect = Object.getOwnPropertyDescriptor(AudioNode.prototype, 'connect')?.value as (
      this: AudioNode,
      to: AudioNode,
    ) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        void recorders.get(this.context)?.then((recorder) => connect.call(this, recorder));
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;

    let extraMs = 0;
    if (fake) {
      let startedAt: number | undefined;
      const real = Object.getOwnPropertyDescriptor(AudioContext.prototype, 'outputLatency');
      Object.defineProperty(Object.getPrototypeOf(AudioContext.prototype), 'outputLatency', {
        get(this: AudioContext) {
          if (this.state !== 'running') return 0;
          startedAt ??= performance.now();
          extraMs = fake.latencyMs - Number(real?.get?.call(this) ?? 0) * 1000;
          return performance.now() - startedAt < fake.unknownForMs ? 0 : fake.latencyMs / 1000;
        },
      });
    }

    const watch = () => {
      const now = performance.now();
      if (recording.context?.state === 'running') {
        const { contextTime = 0, performanceTime = 0 } = recording.context.getOutputTimestamp();
        if (contextTime > 0) {
          recording.offsets.push(performanceTime - contextTime * 1000 + extraMs);
        }
      }
      // Read once every callback for this frame has run, which is what the frame shows.
      setTimeout(() => {
        const cursor = document.querySelector('.score-cursor')?.getBoundingClientRect();
        if (!cursor) return;
        recording.frames.push([
          now,
          cursor.x + cursor.width / 2 + scrollX,
          cursor.top + scrollY,
          cursor.bottom + scrollY,
        ]);
      });
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }, speakers ?? null);
}

/** The middle of a note head or fret number, and of the rest that follows half a beat later. */
export interface NotePlace {
  x: number;
  y: number;
  restX: number;
  /** Its place in the written music, counted from 0. */
  index: number;
}

/** Whether the cursor is on the same row of music as a note. The tests' notes can be above it. */
export function isOnRow([, , top, bottom]: CursorFrame, note: NotePlace): boolean {
  return note.y > top - 25 && note.y < bottom + 25;
}

/** The time now on the page's clock, for `measureLead`. Call it during silence. */
export function startMeasuring(page: Page): Promise<number> {
  return page.evaluate(() => performance.now());
}

/** The loudest sample since a time that `startMeasuring` returned. */
export function loudestSince(page: Page, since: number): Promise<number> {
  return page.evaluate((since) => {
    const { peaks, offsets } = window.recording;
    const offset = offsets.at(-1) ?? NaN;
    const heard = peaks.filter(([time]) => time * 1000 + offset >= since);
    return Math.max(0, ...heard.map(([, peak]) => peak));
  }, since);
}

function readRecording(page: Page): Promise<{ sounds: Sound[]; frames: CursorFrame[] }> {
  return page.evaluate(() => {
    const { peaks, offsets, frames } = window.recording;
    const offset = [...offsets].sort((a, b) => a - b)[Math.floor(offsets.length / 2)] ?? NaN;
    return {
      sounds: peaks.map(([time, peak]): [number, number] => [time * 1000 + offset, peak]),
      frames,
    };
  });
}

/**
 * How early the cursor reaches each place, in milliseconds, or late if negative.
 *
 * Grace notes are too close to the next note to be found in the sound, so `dueAt` counts from the
 * first note that is heard. `beatMs` is used to check that the later beats were heard on time.
 */
export async function measureArrivals(
  page: Page,
  since: number,
  beatMs: number,
  places: readonly { x: number; dueAt: number }[],
): Promise<{ arrivals: number[]; beatsLate: number[] }> {
  const { sounds, frames } = await readRecording(page);
  const [first = NaN, ...later] = noteStarts(sounds).filter((at) => at >= since);
  const seen = frames.filter(([at]) => at >= since);
  return {
    arrivals: places.map(({ x, dueAt }) => {
      const reached = seen.find((frame) => frame[1] >= x - 0.5)?.[0] ?? NaN;
      return first + dueAt - reached;
    }),
    beatsLate: later.map((at) => {
      const beats = (at - first) / beatMs;
      return (beats - Math.round(beats)) * beatMs;
    }),
  };
}

export interface Lead {
  /** How many of the expected notes were heard. */
  notesHeard: number;
  /** Milliseconds from Play to the first note. */
  firstNoteAt: number;
  /** Milliseconds between notes, on average. */
  noteInterval: number;
  /** For each frame: milliseconds the cursor is ahead of the sound, or behind if negative. */
  leads: number[];
}

/**
 * @param expected The notes that should be heard from now on, as places on the page. The cursor must
 * reach them in this order, so a missed repeat shows up as a large error.
 */
export async function measureLead(
  page: Page,
  since: number,
  expected: readonly NotePlace[],
): Promise<Lead> {
  const { sounds, frames } = await readRecording(page);
  const heard = noteStarts(sounds)
    .filter((at) => at >= since)
    .slice(0, expected.length);

  const leads: number[] = [];
  let index = frames.findIndex(([at]) => at >= since);
  for (let note = 0; note + 1 < heard.length; note++) {
    const place = expected[note];
    const next = expected[note + 1];
    const start = heard[note];
    const end = heard[note + 1];
    if (!place || !next || start === undefined || end === undefined) break;
    const middle = (start + end) / 2;
    const steps = [{ from: place.x, to: place.restX, start, end: middle }];
    // Where the music jumps, the cursor goes on to the bar line, so check only as far as the rest.
    const isSameRow = Math.abs(next.y - place.y) < ROW_HEIGHT;
    if (next.index === place.index + 1 && isSameRow) {
      steps.push({ from: place.restX, to: next.x, start: middle, end });
    }

    for (const step of steps) {
      // Wait for the cursor to leave the first place, then take every frame up to the second.
      const isBetween = (frame: CursorFrame) =>
        frame[1] > step.from + 1 && frame[1] < step.to && isOnRow(frame, place);
      while (index < frames.length && !isBetween(frames[index] ?? NOWHERE)) index++;
      for (; isBetween(frames[index] ?? NOWHERE); index++) {
        const [at, x] = frames[index] ?? NOWHERE;
        const share = (x - step.from) / (step.to - step.from);
        leads.push(step.start + share * (step.end - step.start) - at);
      }
    }
  }

  return {
    notesHeard: heard.length,
    firstNoteAt: (heard[0] ?? NaN) - since,
    noteInterval: ((heard.at(-1) ?? NaN) - (heard[0] ?? NaN)) / (heard.length - 1),
    leads,
  };
}

/**
 * A note starts where the sound suddenly gets much louder. Silence before it isn't needed, because a
 * jump can cut off the end of the note before.
 */
function noteStarts(sounds: readonly Sound[]): number[] {
  const loud = Math.max(...sounds.map(([, peak]) => peak)) / 4;
  const starts: number[] = [];
  let recent: Sound[] = [];
  for (const sound of sounds) {
    const [at, peak] = sound;
    recent = [...recent.filter(([earlier]) => at - earlier < 40), sound];
    const quietest = Math.min(...recent.map(([, earlier]) => earlier));
    // The notes are at least 250 ms apart.
    const isNew = at - (starts.at(-1) ?? -Infinity) > 100;
    if (!isNew || peak < loud || peak < quietest * 2.5) continue;
    // The rise began at the last moment that was still about as quiet as it had been.
    const quiet = Math.max(quietest * 1.5, loud / 10);
    starts.push(recent.findLast(([, earlier]) => earlier <= quiet)?.[0] ?? at);
  }
  return starts;
}
