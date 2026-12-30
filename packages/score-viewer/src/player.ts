import * as alphaTab from '@coderline/alphatab';
import type { Performance } from './alphatab.ts';
import { PlaybackClock } from './playback-clock.ts';

/** How long to wait for the browser to say how far the speakers are behind. */
const LATENCY_TIMEOUT_MS = 500;
const LATENCY_POLL_MS = 10;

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
  readonly #ready: Promise<void>;
  #performance: Performance | undefined;
  #latencyKnown = false;
  /** Goes up with each command, so that a slow start can tell it was overtaken. */
  #command = 0;

  constructor(soundFont: Promise<Uint8Array>, events: PlayerEvents) {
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
    this.#ready = this.#prepare(soundFont);
    // Reported by load(). This stops the browser also reporting it as unhandled.
    this.#ready.catch(() => undefined);
  }

  /** Resolves when the score can be played. Rejects if the instrument sounds can't be loaded. */
  async load(score: Performance): Promise<void> {
    this.stop();
    await this.#ready;
    this.#performance = score;
    this.#clock.holdAt(0);
    // This player reads the score before the call returns, and keeps commands for its worker in order.
    this.#synth.loadMidiFile(score.midi);
    this.#synth.applyTranspositionPitches(score.transpositions);
    if (!this.#synth.isReadyForPlayback) throw new Error('alphaTab could not prepare the score');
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
  }

  async #prepare(soundFont: Promise<Uint8Array>): Promise<void> {
    const data = await soundFont;
    // alphaTab also calls new listeners for events that have already happened.
    await new Promise<void>((resolve) => {
      this.#synth.ready.on(resolve);
    });
    await new Promise<void>((resolve, reject) => {
      this.#synth.soundFontLoaded.on(resolve);
      this.#synth.soundFontLoadFailed.on(reject);
      this.#synth.loadSoundFont(data, false);
    });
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
