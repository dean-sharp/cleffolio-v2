/** Lengths of the note types in quarter notes. */
const TYPES = new Map([
  ['breve', 8],
  ['whole', 4],
  ['half', 2],
  ['quarter', 1],
  ['eighth', 1 / 2],
  ['16th', 1 / 4],
  ['32nd', 1 / 8],
  ['64th', 1 / 16],
  ['128th', 1 / 32],
]);

interface Run {
  voice: string;
  ratio: string;
  notes: Element[];
}

/**
 * Adds the tuplet markers that a MusicXML file left out, without a number or bracket to draw.
 *
 * The length of a triplet note is in its `<time-modification>`, and `<tuplet>` only describes how
 * the group is drawn, so a file can leave it out. Verovio needs it, and otherwise gives the notes
 * their full length. Returns the same text if nothing is missing.
 */
export function addTupletMarkers(xml: string): string {
  if (!xml.includes('<time-modification')) return xml;
  const score = new DOMParser().parseFromString(xml, 'application/xml');
  if (score.querySelector('parsererror')) return xml;

  // The notes of one part in one measure share a parent, whichever way round the file is written.
  const bars = new Set([...score.querySelectorAll('note')].map((note) => note.parentElement));
  const runs = [...bars].flatMap((bar) => (bar ? unmarkedRuns(bar) : []));
  if (runs.length === 0) return xml;
  for (const { notes } of runs) {
    mark(notes.at(0), 'start');
    mark(notes.at(-1), 'stop');
  }
  return new XMLSerializer().serializeToString(score);
}

/** The groups of notes in a bar that are shortened, but not marked as a tuplet. */
function unmarkedRuns(bar: Element): Run[] {
  const runs: Run[] = [];
  /** How many marked tuplets are open in each voice. */
  const open = new Map<string, number>();
  let run: Run | undefined;

  for (const element of bar.children) {
    if (element.tagName === 'backup' || element.tagName === 'forward') run = undefined;
    if (element.tagName !== 'note') continue;
    // The other notes of a chord share the first one's markers, and grace notes have no length.
    if (childOf(element, 'chord') || childOf(element, 'grace')) continue;

    const voice = textOf(element, 'voice');
    const started = element.querySelectorAll('notations > tuplet[type="start"]').length;
    const stopped = element.querySelectorAll('notations > tuplet[type="stop"]').length;
    const depth = (open.get(voice) ?? 0) + started;
    open.set(voice, Math.max(depth - stopped, 0));

    const ratio = ratioOf(element);
    if (!ratio || depth > 0 || stopped > 0) {
      run = undefined;
      continue;
    }
    if (run?.voice !== voice || run.ratio !== ratio) {
      run = { voice, ratio, notes: [] };
      runs.push(run);
    }
    run.notes.push(element);
    if (isComplete(run)) run = undefined;
  }
  return runs;
}

/** How a note is shortened, or undefined if it isn't part of a tuplet. */
function ratioOf(note: Element): string | undefined {
  const change = childOf(note, 'time-modification');
  // Two notes that alternate are also written with half their length, but aren't a tuplet.
  if (!change || note.querySelector('tremolo[type="start"], tremolo[type="stop"]')) {
    return undefined;
  }
  return `${textOf(change, 'actual-notes')}:${textOf(change, 'normal-notes')}`;
}

/** Whether a run fills a whole tuplet, such as three eighths, or a quarter and an eighth. */
function isComplete({ notes, ratio }: Run): boolean {
  const lengths = notes.map((note) => TYPES.get(textOf(note, 'type')) ?? NaN);
  const written = notes.map((note, index) => {
    const dots = [...note.children].filter(({ tagName }) => tagName === 'dot').length;
    return (lengths[index] ?? NaN) * (2 - 1 / 2 ** dots);
  });
  const total = written.reduce((sum, length) => sum + length, 0);
  return total % (Math.min(...lengths) * Number.parseInt(ratio, 10)) === 0;
}

function mark(note: Element | undefined, type: 'start' | 'stop'): void {
  if (!note) return;
  const create = (name: string) => note.ownerDocument.createElementNS(note.namespaceURI, name);
  let notations = childOf(note, 'notations');
  if (!notations) {
    notations = create('notations');
    // The format fixes the order, and only these come after it.
    const after = [...note.children].find(({ tagName }) => /^(lyric|play|listen)$/.test(tagName));
    note.insertBefore(notations, after ?? null);
  }
  const tuplet = create('tuplet');
  tuplet.setAttribute('type', type);
  if (type === 'start') {
    tuplet.setAttribute('bracket', 'no');
    tuplet.setAttribute('show-number', 'none');
  }
  notations.append(tuplet);
}

function childOf(element: Element, name: string): Element | undefined {
  return [...element.children].find(({ tagName }) => tagName === name);
}

function textOf(element: Element, name: string): string {
  return childOf(element, name)?.textContent.trim() ?? '';
}
