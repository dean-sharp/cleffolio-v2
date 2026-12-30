import type { ScoreLayout } from './score-layout.ts';

/** Draws a score. Each engine has an adapter that implements this. */
export interface Notation {
  /**
   * Draws the score in an element and keeps it fitted to the element's width. Resolves once the
   * score is drawn. `onLayout` is called each time it is drawn, including the first.
   */
  attach(host: HTMLElement, onLayout: (layout: ScoreLayout) => void): Promise<void>;
  destroy(): void;
}
