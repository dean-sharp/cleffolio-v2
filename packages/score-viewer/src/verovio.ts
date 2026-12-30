import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
import { fitMarking, scaleAbout } from './fit-marking.ts';
import type { Notation, NotationEvents } from './notation.ts';
import type { BarTimes } from './note-times.ts';
import type { ScoreLayout } from './score-layout.ts';
import { addTupletMarkers } from './tuplet-markers.ts';
import { type TimemapEntry, readVerovioLayout } from './verovio-layout.ts';
import { markingsById, wrapMarking } from './wrap-text.ts';

/** Verovio's size for the music, as a percentage. */
const SCALE = 40;
/** Space around the page, in Verovio units. */
const MARGIN = 50;
/** The font family that Verovio names in its SVG. */
const TEXT_FONT = 'Times, Tinos, serif';
/** Resizing the window sends a stream of sizes. Draw once it settles. */
const RESIZE_DELAY_MS = 150;

let verovioModule: ReturnType<typeof createVerovioModule> | undefined;

/**
 * Draws MusicXML with Verovio. Returns undefined if Verovio can't read the file.
 *
 * @param noteTimes When the notes of each written bar are played.
 */
export async function createVerovioNotation(
  data: Uint8Array,
  noteTimes: readonly BarTimes[],
): Promise<VerovioNotation | undefined> {
  const toolkit = new VerovioToolkit(await startVerovio());
  toolkit.setOptions({
    adjustPageHeight: true,
    breaks: 'auto',
    footer: 'none',
    header: 'none',
    pageHeight: 60_000,
    pageMarginBottom: MARGIN,
    pageMarginLeft: MARGIN,
    pageMarginRight: MARGIN,
    pageMarginTop: MARGIN,
    scale: SCALE,
    xmlIdSeed: 1,
  });
  try {
    if (loadMusicXml(toolkit, data)) return new VerovioNotation(toolkit, noteTimes);
  } catch {
    // A broken file can also make Verovio throw. Either way, it can't be read.
  }
  toolkit.destroy();
  return undefined;
}

async function startVerovio(): ReturnType<typeof createVerovioModule> {
  try {
    return await (verovioModule ??= createVerovioModule());
  } catch (error) {
    // Lets the next score try again.
    verovioModule = undefined;
    throw error;
  }
}

function loadMusicXml(toolkit: VerovioToolkit, data: Uint8Array): boolean {
  const isZip = data[0] === 0x50 && data[1] === 0x4b;
  if (isZip) return toolkit.loadZipDataBuffer(data.slice().buffer);
  const isUtf16 = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
  const encoding = isUtf16 ? (data[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8';
  return toolkit.loadData(addTupletMarkers(new TextDecoder(encoding).decode(data)));
}

export class VerovioNotation implements Notation {
  readonly #toolkit: VerovioToolkit;
  /** The score as Verovio's own format, without added line breaks. */
  readonly #mei: string;
  readonly #graceIds: ReadonlySet<string>;
  readonly #noteTimes: readonly BarTimes[];
  #observer: ResizeObserver | undefined;
  #resizeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Ends a wait for the first drawing. */
  #stopWaiting: (() => void) | undefined;

  constructor(toolkit: VerovioToolkit, noteTimes: readonly BarTimes[]) {
    this.#toolkit = toolkit;
    this.#mei = toolkit.getMEI();
    this.#graceIds = readGraceIds(this.#mei);
    this.#noteTimes = noteTimes;
  }

  attach(host: HTMLElement, events: NotationEvents): Promise<void> {
    return new Promise((resolve, reject) => {
      this.#stopWaiting = resolve;
      let drawnWidth = 0;
      const draw = () => {
        const width = host.clientWidth;
        // Hidden, or already drawn at this width.
        if (width === 0 || width === drawnWidth) return;
        try {
          events.onLayout(this.#draw(host, width));
          drawnWidth = width;
          resolve();
        } catch (error) {
          if (drawnWidth > 0) events.onError(error);
          else reject(error instanceof Error ? error : new Error(String(error)));
        }
      };
      // Also called once at the start, which draws the score for the first time.
      this.#observer = new ResizeObserver(() => {
        clearTimeout(this.#resizeTimer);
        this.#resizeTimer = setTimeout(draw, drawnWidth === 0 ? 0 : RESIZE_DELAY_MS);
      });
      this.#observer.observe(host);
    });
  }

  /** Draws the score `width` CSS pixels wide. */
  #draw(host: HTMLElement, width: number): ScoreLayout {
    this.#toolkit.setOptions({ pageWidth: Math.round((width * 100) / SCALE) });
    this.#toolkit.loadData(this.#mei);
    let svg = this.#render(host);

    const wrapped = this.#wrapLongMarkings(svg);
    if (wrapped) {
      this.#toolkit.loadData(wrapped);
      svg = this.#render(host);
    }
    for (const text of overflowingMarkings(svg)) shrinkToFit(text, svg);

    const timemap = this.#toolkit.renderToTimemap({ includeMeasures: true, includeRests: true });
    return readVerovioLayout(svg, timemap as TimemapEntry[], {
      barsIn: (measure) => this.#barsIn(measure),
      graceIds: this.#graceIds,
      noteTimes: this.#noteTimes,
    });
  }

  destroy(): void {
    this.#observer?.disconnect();
    clearTimeout(this.#resizeTimer);
    this.#toolkit.destroy();
    this.#stopWaiting?.();
  }

  #render(host: HTMLElement): SVGSVGElement {
    // Parsed as XML, so nothing in an uploaded file can turn into a script.
    const parsed = new DOMParser().parseFromString(this.#toolkit.renderToSVG(1), 'image/svg+xml');
    const svg = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement;
    host.replaceChildren(svg);
    return svg;
  }

  /** Verovio lets a long marking run off the page. Returns the score with breaks added, if needed. */
  #wrapLongMarkings(svg: SVGSVGElement): string | undefined {
    const tooLong = overflowingMarkings(svg);
    if (tooLong.length === 0) return undefined;

    const mei = new DOMParser().parseFromString(this.#mei, 'application/xml');
    const markings = markingsById(mei);
    const page = svg.getBoundingClientRect();
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return undefined;
    for (const text of tooLong) {
      const marking = markings.get(text.parentElement?.id ?? '');
      if (!marking) continue;
      // The extra lines move the music a little, so don't fill the last few pixels.
      const available = (page.right - text.getBoundingClientRect().left) * 0.95;
      wrapMarking(marking, Math.max(available, page.width / 2), (words, { bold, italic }) => {
        const size = fontSizeOf(text, page.width / svgUnits(svg));
        context.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${String(size)}px ${TEXT_FONT}`;
        return context.measureText(words).width;
      });
    }
    return new XMLSerializer().serializeToString(mei);
  }

  /** Verovio joins several bars of rest into one measure, with the number of bars on it. */
  #barsIn(measure: Element): number {
    const rest = measure.querySelector('g.multiRest');
    if (!rest) return 1;
    const { num } = this.#toolkit.getElementAttr(rest.id) as { num?: string };
    return Number(num ?? 1);
  }
}

/** Verovio's drawing doesn't say which notes are grace notes, but its MEI does. */
export function readGraceIds(mei: string): Set<string> {
  const score = new DOMParser().parseFromString(mei, 'application/xml');
  const graces = score.querySelectorAll('[grace], [grace] *');
  return new Set([...graces].map((element) => element.getAttribute('xml:id') ?? ''));
}

function overflowingMarkings(svg: SVGSVGElement): SVGTextElement[] {
  const { right } = svg.getBoundingClientRect();
  return [...svg.querySelectorAll<SVGTextElement>('g.tempo > text, g.dir > text')].filter(
    (text) => text.getBoundingClientRect().right > right,
  );
}

/** For what wrapping can't fix, such as one very long word or a marking near the end of a line. */
function shrinkToFit(text: SVGTextElement, svg: SVGSVGElement): void {
  const page = svg.getBoundingClientRect();
  const { shift, scale } = fitMarking(text.getBoundingClientRect(), page);
  const { x, y } = text.getBBox();
  const newX = x + (shift * svgUnits(svg)) / page.width;
  text.setAttribute('transform', scaleAbout({ x, y }, { x: newX, y }, scale));
}

/** The width of the page in the units of the SVG's own coordinates. */
function svgUnits(svg: SVGSVGElement): number {
  return svg.querySelector<SVGSVGElement>('svg.definition-scale')?.viewBox.baseVal.width ?? 1;
}

function fontSizeOf(text: SVGTextElement, scale: number): number {
  const sized = text.querySelector('tspan[font-size]')?.getAttribute('font-size') ?? '';
  return Number.parseFloat(sized) * scale;
}
