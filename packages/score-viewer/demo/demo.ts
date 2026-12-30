import musicFontUrl from '@coderline/alphatab/font/Bravura.woff2?url';
import soundFontUrl from '@coderline/alphatab/soundfont/sonivox.sf3?url';
import { type ScoreFile, type ScoreState, createScoreViewer } from '../src/index.ts';

const pieces = import.meta.glob<string>('./pieces/*', {
  query: '?url',
  import: 'default',
  eager: true,
});

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`The page has no #${id}`);
  return found;
}

const piece = element('piece', HTMLSelectElement);
const file = element('file', HTMLInputElement);
const speed = element('speed', HTMLInputElement);
const tempo = element('tempo', HTMLOutputElement);
const bar = element('bar', HTMLInputElement);
const status = element('status', HTMLElement);
const play = element('play', HTMLButtonElement);
const pause = element('pause', HTMLButtonElement);
const stop = element('stop', HTMLButtonElement);
const fromBar = element('from-bar', HTMLButtonElement);

const viewer = createScoreViewer(element('score', HTMLElement), { soundFontUrl, musicFontUrl });

function show(state: ScoreState): void {
  for (const button of [play, pause, stop, fromBar]) button.disabled = !state.ready;
  const bpm = Math.round(state.originalBpm * state.speed);
  tempo.value = `${String(bpm)} BPM, ${String(Math.round(state.speed * 100))}%`;
  bar.max = String(state.barCount);
  if (state.error) status.textContent = state.error.message;
  if (!state.ready) return;
  const place = `bar ${String(state.barIndex + 1)} of ${String(state.barCount)}`;
  status.textContent = `${state.playing ? 'Playing' : 'Ready'}, ${place}`;
}

async function load(name: string, data: Promise<ArrayBuffer>): Promise<void> {
  status.textContent = 'Loading…';
  const format: ScoreFile['format'] = /\.(gp|gp3|gp4|gp5|gpx)$/i.test(name)
    ? 'guitar-pro'
    : 'musicxml';
  const error = await viewer.load({ format, data: new Uint8Array(await data) });
  if (error) status.textContent = error.message;
}

async function loadPiece(): Promise<void> {
  const url = pieces[`./pieces/${piece.value}`];
  if (!url) throw new Error('The demo is missing a piece');
  const response = await fetch(url);
  await load(piece.value, response.arrayBuffer());
}

// The controls stay on top of the page, so rows of music must scroll to below them.
const controls = document.querySelector('header');
if (controls) {
  new ResizeObserver(() => {
    document.documentElement.style.scrollPaddingTop = `${String(controls.offsetHeight)}px`;
  }).observe(controls);
}

viewer.subscribe(show);
piece.addEventListener('change', () => void loadPiece());
file.addEventListener('change', () => {
  const chosen = file.files?.[0];
  if (chosen) void load(chosen.name, chosen.arrayBuffer());
});
play.addEventListener('click', () => void viewer.play());
pause.addEventListener('click', () => {
  viewer.pause();
});
stop.addEventListener('click', () => {
  viewer.stop();
});
speed.addEventListener('change', () => {
  viewer.setSpeed(speed.valueAsNumber / 100);
});
fromBar.addEventListener('click', () => void viewer.playFromBar(bar.valueAsNumber - 1));
show(viewer.state);
void loadPiece();
