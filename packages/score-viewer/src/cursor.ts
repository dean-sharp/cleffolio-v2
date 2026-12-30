import type { CursorPosition } from './score-layout.ts';

/** The cursor colour in the UI spec. It is the same in both themes, because scores stay white. */
const COLOUR = '#2f4d73';
const LINE_WIDTH = 2;

/** The line that follows the music, and the tint over the bar being played. */
export class Cursor {
  readonly #line = document.createElement('div');
  readonly #bar = document.createElement('div');
  #drawnBar: CursorPosition['bar'] | undefined;
  /** The row last scrolled to. Not set while nothing is followed, so the next start scrolls. */
  #followedRow: number | undefined;

  constructor(host: HTMLElement) {
    this.#line.className = 'score-cursor';
    this.#bar.className = 'score-current-bar';
    for (const element of [this.#bar, this.#line]) {
      element.setAttribute('aria-hidden', 'true');
      Object.assign(element.style, {
        position: 'absolute',
        top: '0',
        left: '0',
        background: COLOUR,
        // Clicks go to the bar underneath.
        pointerEvents: 'none',
        // Its own layer, so that moving it doesn't repaint the score.
        willChange: 'transform',
        visibility: 'hidden',
      });
      host.append(element);
    }
    this.#line.style.width = `${String(LINE_WIDTH)}px`;
    this.#bar.style.opacity = '0.14';
  }

  /** @param follow Whether to scroll when the music moves to a row that isn't fully in view. */
  moveTo(position: CursorPosition | undefined, follow: boolean): void {
    if (!position) {
      this.#drawnBar = undefined;
      this.#line.style.visibility = this.#bar.style.visibility = 'hidden';
      return;
    }
    const { bar, x } = position;
    if (bar !== this.#drawnBar) {
      this.#drawnBar = bar;
      const height = `${String(bar.bottom - bar.top)}px`;
      this.#line.style.height = this.#bar.style.height = height;
      this.#bar.style.width = `${String(bar.right - bar.left)}px`;
      this.#bar.style.transform = translate(bar.left, bar.top);
      this.#line.style.visibility = this.#bar.style.visibility = 'visible';
    }
    if (follow && bar.system !== this.#followedRow) {
      // A row that is too tall to fit shows its top, whichever way the page scrolls.
      const block = bar.bottom - bar.top > visibleHeight(this.#bar) ? 'start' : 'nearest';
      this.#bar.scrollIntoView({ block, behavior: 'smooth' });
    }
    this.#followedRow = follow ? bar.system : undefined;
    this.#line.style.transform = translate(x - LINE_WIDTH / 2, bar.top);
  }

  remove(): void {
    this.#line.remove();
    this.#bar.remove();
  }
}

/** The height of whatever scrolls the element, without the parts the app keeps covered. */
function visibleHeight(element: Element): number {
  let scroller = element.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
    scroller = scroller.parentElement;
  }
  scroller ??= document.documentElement;
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroller);
  const covered = [scrollPaddingTop, scrollPaddingBottom].map((size) => Number.parseFloat(size));
  return covered.reduce((height, size) => height - (size || 0), scroller.clientHeight);
}

function translate(x: number, y: number): string {
  return `translate(${String(x)}px, ${String(y)}px)`;
}
