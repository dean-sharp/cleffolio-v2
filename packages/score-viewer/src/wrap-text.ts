export interface TextStyle {
  bold: boolean;
  italic: boolean;
}

/** Measures text at the size the score uses for markings, in the same unit as the width allowed. */
export type MeasureText = (text: string, style: TextStyle) => number;

interface Word {
  node: Text;
  /** Where the word starts in its node, or 0 for the metronome mark. */
  start: number;
  width: number;
}

const MEI = 'http://www.music-encoding.org/ns/mei';
const MARKING = 'tempo, dir';

/**
 * Adds line breaks to a tempo mark or direction so that no line is wider than `maxWidth`. A single
 * word is never split, and a metronome mark such as "♩ = 54" stays in one piece.
 */
export function wrapMarking(marking: Element, maxWidth: number, measure: MeasureText): void {
  const breaks: Word[] = [];
  let line = 0;
  for (const word of wordsOf(marking, measure)) {
    const space = line > 0 ? measure(' ', styleOf(word.node)) : 0;
    if (line > 0 && line + space + word.width > maxWidth) {
      breaks.push(word);
      line = word.width;
    } else {
      line += space + word.width;
    }
  }

  // From the end, so that the earlier positions in the same node stay right.
  for (const { node, start } of breaks.reverse()) {
    const lineBreak = marking.ownerDocument.createElementNS(MEI, 'lb');
    if (start === 0) {
      const styled = node.parentElement;
      const isStyled = styled !== null && styled !== marking;
      (isStyled ? styled : node).before(lineBreak);
    } else {
      node.splitText(start).before(lineBreak);
      node.data = node.data.trimEnd();
    }
  }
}

/** The tempo marks and directions in an MEI document, by ID. */
export function markingsById(mei: Document): Map<string, Element> {
  const markings = new Map<string, Element>();
  for (const marking of mei.querySelectorAll(MARKING)) {
    const id = marking.getAttribute('xml:id');
    if (id) markings.set(id, marking);
  }
  return markings;
}

function wordsOf(marking: Element, measure: MeasureText): Word[] {
  const words: Word[] = [];
  let metronome: Word | undefined;
  for (const node of textNodesOf(marking)) {
    const style = styleOf(node);
    if (metronome) {
      metronome.width += measure(node.data, style);
    } else if (node.parentElement?.hasAttribute('glyph.auth')) {
      metronome = { node, start: 0, width: measure(node.data, style) };
      words.push(metronome);
    } else {
      for (const match of node.data.matchAll(/\S+/g)) {
        words.push({ node, start: match.index, width: measure(match[0], style) });
      }
    }
  }
  return words;
}

function textNodesOf(parent: Node): Text[] {
  return [...parent.childNodes].flatMap((child) =>
    child.nodeType === child.TEXT_NODE ? [child as Text] : textNodesOf(child),
  );
}

function styleOf(node: Text): TextStyle {
  const styled = node.parentElement;
  return {
    bold: styled?.getAttribute('fontweight') === 'bold',
    italic: styled?.getAttribute('fontstyle') === 'italic',
  };
}
