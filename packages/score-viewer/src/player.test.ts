import * as alphaTab from '@coderline/alphatab';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Performance } from './alphatab.ts';
import { Player } from './player.ts';

/** alphaTab's player needs a browser. This one records the commands and lets a test send events. */
class FakeSynth {
  commands: string[] = [];
  state = alphaTab.synth.PlayerState.Paused;
  isReadyForPlayback = true;
  output: { context: { outputLatency: number; resume: () => Promise<void> } } = {
    context: { outputLatency: 0.05, resume: () => Promise.resolve() },
  };
  listeners = new Map<string, ((event: unknown) => void)[]>();

  #event(name: string, happened = false) {
    return {
      on: (listener: (event: unknown) => void) => {
        this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
        if (happened) listener(undefined);
        return () => {
          const others = this.listeners.get(name)?.filter((other) => other !== listener);
          this.listeners.set(name, others ?? []);
        };
      },
    };
  }
  send(name: string, event?: unknown): void {
    for (const listener of this.listeners.get(name) ?? []) listener(event);
  }

  stateChanged = this.#event('stateChanged');
  positionChanged = this.#event('positionChanged');
  midiLoaded = this.#event('midiLoaded');
  ready = this.#event('ready', true);
  soundFontLoaded = this.#event('soundFontLoaded');
  soundFontLoadFailed = this.#event('soundFontLoadFailed');

  loadSoundFont(): void {
    this.send('soundFontLoaded');
  }
  loadMidiFile(): void {
    this.send('midiLoaded', { originalTempo: 90 });
  }
  applyTranspositionPitches(): void {
    this.commands.push('transpose');
  }
  play(): void {
    this.commands.push('play');
    this.state = alphaTab.synth.PlayerState.Playing;
    this.send('stateChanged', { state: this.state });
  }
  pause(): void {
    this.commands.push('pause');
  }
  stop(): void {
    this.commands.push('stop');
  }
  destroy(): void {
    this.commands.push('destroy');
  }
  set tickPosition(tick: number) {
    this.commands.push(`seek ${String(tick)}`);
  }
  set playbackSpeed(speed: number) {
    this.commands.push(`speed ${String(speed)}`);
  }
}

const score: Performance = {
  midi: new alphaTab.midi.MidiFile(),
  playedBars: [],
  transpositions: new Map(),
  tickShift: 120,
};
const events = { playingChanged: vi.fn(), tempoChanged: vi.fn() };
let synth: FakeSynth;

beforeEach(() => {
  synth = new FakeSynth();
  vi.spyOn(alphaTab.synth.AlphaSynth, 'createWithPlatformOutput').mockReturnValue(
    synth as unknown as alphaTab.synth.IAlphaSynth,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const fetchSounds = () => Promise.resolve(new Uint8Array());

async function loadedPlayer(): Promise<Player> {
  const player = new Player(fetchSounds, events);
  await player.load(score);
  synth.commands = [];
  return player;
}

test('reports the tempo of the score, and whether it is playing', async () => {
  const player = await loadedPlayer();
  expect(events.tempoChanged).toHaveBeenLastCalledWith(90);
  await player.play();
  expect(events.playingChanged).toHaveBeenLastCalledWith(true);
});

test('doesn’t start until the browser knows how late the speakers are', async () => {
  const player = await loadedPlayer();
  synth.output.context.outputLatency = 0;
  const started = player.play();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(synth.commands).toEqual([]);

  synth.output.context.outputLatency = 0.1;
  await started;
  expect(synth.commands).toEqual(['play']);
});

test('starts anyway if the browser never says', async () => {
  const player = await loadedPlayer();
  synth.output.context.outputLatency = 0;
  await player.play();
  expect(synth.commands).toEqual(['play']);
});

test('a pause during a slow start wins', async () => {
  const player = await loadedPlayer();
  synth.output.context.outputLatency = 0;
  const started = player.play();
  player.pause();
  synth.output.context.outputLatency = 0.1;
  await started;
  expect(synth.commands).toEqual(['pause']);
});

test('a speed change while playing also seeks, to drop sound prepared at the old speed', async () => {
  const player = await loadedPlayer();
  player.setSpeed(0.5);
  expect(synth.commands).toEqual(['speed 0.5']);

  await player.play();
  synth.send('positionChanged', {
    currentTick: 5120,
    modifiedTempo: 0,
    originalTempo: 90,
    isSeek: false,
  });
  player.setSpeed(0.75);
  expect(synth.commands).toEqual(['speed 0.5', 'play', 'speed 0.75', 'seek 5120']);
});

test('waits on the grace notes before bar 1', async () => {
  const player = await loadedPlayer();
  expect(player.tick).toBe(-120);
});

test('ticks are the score’s, without the time alphaTab adds for grace notes', async () => {
  const player = await loadedPlayer();
  player.seek(960);
  expect(synth.commands).toEqual(['seek 1080']);
  expect(player.tick).toBe(960);
  synth.send('positionChanged', {
    currentTick: 2040,
    modifiedTempo: 90,
    originalTempo: 90,
    isSeek: true,
  });
  expect(player.tick).toBe(1920);
});

test('load fails if the sounds or the score can’t be loaded', async () => {
  const silent = new Player(() => Promise.reject(new Error('offline')), events);
  expect(await silent.load(score)).toBe('sounds_unavailable');

  synth.isReadyForPlayback = false;
  const player = new Player(fetchSounds, events);
  expect(await player.load(score)).toBe('cannot_play');

  vi.spyOn(synth, 'loadMidiFile').mockImplementationOnce(() => {
    throw new Error('broken');
  });
  expect(await player.load(score)).toBe('cannot_play');
});

test('fetches the sounds again after a failure, and only then', async () => {
  const fetching = vi.fn(fetchSounds).mockRejectedValueOnce(new Error('offline'));
  const player = new Player(fetching, events);
  expect(await player.load(score)).toBe('sounds_unavailable');
  expect(await player.load(score)).toBeUndefined();
  await player.load(score);
  expect(fetching).toHaveBeenCalledTimes(2);
});

test('sounds that alphaTab can’t read are also fetched again', async () => {
  const fetching = vi.fn(fetchSounds);
  const player = new Player(fetching, events);
  vi.spyOn(synth, 'loadSoundFont').mockImplementationOnce(() => {
    synth.send('soundFontLoadFailed', new Error('not a sound font'));
  });
  expect(await player.load(score)).toBe('sounds_unavailable');
  expect(await player.load(score)).toBeUndefined();
  expect(fetching).toHaveBeenCalledTimes(2);
});

test('destroy ends a load that is waiting for the sounds', async () => {
  const player = new Player(() => new Promise(() => undefined), events);
  const loading = player.load(score);
  player.destroy();
  expect(await loading).toBe('sounds_unavailable');
});

test('destroy stops the synthesiser', async () => {
  const player = await loadedPlayer();
  player.destroy();
  expect(synth.commands).toEqual(['destroy']);
});
