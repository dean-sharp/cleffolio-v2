import type { ScoreLayout } from './score-layout.ts';

export interface NotationEvents {
  /** Called each time the score is drawn, including the first. */
  onLayout(layout: ScoreLayout): void;
  /** Called if the score can't be drawn again later, for example at a new width. */
  onError(error: unknown): void;
}

/** Draws a score. Each engine has an adapter that implements this. */
export interface Notation {
  /**
   * Draws the score in an element and keeps it fitted to the element's width. Resolves once the
   * score is drawn, or when the notation is destroyed before that. Rejects if it can't be drawn.
   */
  attach(host: HTMLElement, events: NotationEvents): Promise<void>;
  destroy(): void;
}
