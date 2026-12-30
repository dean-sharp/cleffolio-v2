import * as alphaTab from '@coderline/alphatab';
import type { Performance } from './alphatab.ts';
import { PlaybackClock } from './playback-clock.ts';

/** How long to wait for the browser to say how far the speakers are behind. */
const LATENCY_TIMEOUT_MS = 500;
const LATENCY_POLL_MS = 10;

export type PlayerLoadError = 'sounds_unavailable' | 'cannot_play';

export interface PlayerEvents {
  playingChanged(playing: boolean): void;
  /** The written tempo at the current position, before any speed change. */
  tempoChanged(bpm: number): void;
}

/**
 * Plays a score with alphaTab's synthesiser, and knows which tick is being heard.
 *
 * The README explains the timing problems that this class works around.
 */
export class Player {
  readonly #synth: alphaTab.synth.IAlphaSynth;
  readonly #clock = new PlaybackClock();
  readonly #fetchSounds: () => Promise<Uint8Array>;
  /** Settles when the instrument sounds are loaded. Not set after a failure, so they are retried. */
  #ready: Promise<void> | undefined;
  /** Rejects when the player is destroyed. */
  readonly #destroyed = Promise.withResolvers<never>();
  #performance: Performance | undefined;
  #latencyKnown = false;
  /** Goes up with each command, so that a slow start can tell it was overtaken. */
  #command = 0;

  constructor(fetchSounds: () => Promise<Uint8Array>, events: PlayerEvents) {
    this.#fetchSounds = fetchSounds;
    const settings = new alphaTab.Settings();
    settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
    this.#synth = alphaTab.synth.AlphaSynth.createWithPlatformOutput(settings);

    this.#synth.stateChanged.on(({ state }) => {
      const playing = state === alphaTab.synth.PlayerState.Playing;
      this.#clock.setPlaying(playing, performance.now());
      events.playingChanged(playing);
    });
    this.#synth.positionChanged.on((position) => {
      this.#clock.report(
        {
          tick: position.currentTick - (this.#performance?.tickShift ?? 0),
          bpm: position.modifiedTempo,
          isSeek: position.isSeek,
        },
        performance.now(),
      );
      events.tempoChanged(position.originalTempo);
    });
    this.#synth.midiLoaded.on(({ originalTempo }) => {
      events.tempoChanged(originalTempo);
    });
    // load() reports these. This stops the browser also reporting them as unhandled.
    this.#destroyed.promise.catch(() => undefined);
    this.#prepareOnce().catch(() => undefined);
  }

  /** Resolves when the score can be played, or with the reason why it can't be. */
  async load(score: Performance): Promise<PlayerLoadError | undefined> {
    this.stop();
    try {
      await Promise.race([this.#prepareOnce(), this.#destroyed.promise]);
    } catch {
      return 'sounds_unavailable';
    }
    this.#performance = score;
    // Grace notes before bar 1 are played before tick 0.
    this.#clock.holdAt(-score.tickShift);
    // This player reads the score before the call returns, and keeps commands for its worker in order.
    try {
      this.#synth.loadMidiFile(score.midi);
      this.#synth.applyTranspositionPitches(score.transpositions);
    } catch {
      return 'cannot_play';
    }
    return this.#synth.isReadyForPlayback ? undefined : 'cannot_play';
  }

  async play(): Promise<void> {
    const command = ++this.#command;
    await this.#wakeSpeakers();
    if (command === this.#command) this.#synth.play();
  }

  pause(): void {
    this.#command++;
    this.#synth.pause();
  }

  stop(): void {
    this.#command++;
    this.#synth.stop();
  }

  seek(tick: number): void {
    this.#clock.holdAt(tick);
    this.#synth.tickPosition = tick + (this.#performance?.tickShift ?? 0);
  }

  /** @param speed 1 is the written tempo. */
  setSpeed(speed: number): void {
    const tick = this.tick;
    this.#synth.playbackSpeed = speed;
    // The synthesiser goes on playing what it prepared at the old speed, but counts it at the new
    // one. Seeking throws that sound away, so the two agree again.
    if (this.#synth.state === alphaTab.synth.PlayerState.Playing) this.seek(tick);
  }

  /** The tick being heard now. */
  get tick(): number {
    return this.#clock.tickAt(performance.now());
  }

  destroy(): void {
    this.#command++;
    this.#synth.destroy();
    this.#destroyed.reject(new Error('The player was destroyed'));
  }

  #prepareOnce(): Promise<void> {
    this.#ready ??= this.#prepare().catch((error: unknown) => {
      this.#ready = undefined;
      throw error;
    });
    return this.#ready;
  }

  async #prepare(): Promise<void> {
    const data = await this.#fetchSounds();
    // alphaTab also calls new listeners for events that have already happened.
    await new Promise<void>((resolve) => {
      this.#synth.ready.on(resolve);
    });
    const { promise, resolve, reject } = Promise.withResolvers<undefined>();
    const unsubscribe = [
      this.#synth.soundFontLoaded.on(() => {
        resolve(undefined);
      }),
      this.#synth.soundFontLoadFailed.on(reject),
    ];
    try {
      this.#synth.loadSoundFont(data, false);
      await promise;
    } finally {
      for (const end of unsubscribe) end();
    }
  }

  /**
   * Starts the audio device before the music. Just after it starts, a browser can say the sound has
   * no delay when it does, and the cursor would then run ahead of the first notes.
   */
  async #wakeSpeakers(): Promise<void> {
    const { context } = this.#synth.output as alphaTab.synth.IWebAudioSynthOutput;
    if (!context) return;
    const deadline = performance.now() + LATENCY_TIMEOUT_MS;
    // Not awaited: it never settles if the browser is still blocking sound.
    void context.resume();
    // Safari doesn't have this property, whatever the types say.
    if (this.#latencyKnown || !('outputLatency' in context)) return;
    while (context.outputLatency === 0 && performance.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, LATENCY_POLL_MS));
    }
    this.#latencyKnown = true;
  }
}
