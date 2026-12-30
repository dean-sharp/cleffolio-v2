// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { addTupletMarkers } from './tuplet-markers.ts';

const TRIPLET =
  '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';

function note(type: string, extra = '', voice = 1): string {
  return `<note><rest/><duration>4</duration><voice>${String(voice)}</voice><type>${type}</type>${extra}</note>`;
}

/** The markers on each note: `(` where a tuplet starts, `)` where one stops, `.` for neither. */
function markers(...notes: string[]): string {
  const xml = addTupletMarkers(
    `<score-partwise><part><measure>${notes.join('')}</measure></part></score-partwise>`,
  );
  const score = new DOMParser().parseFromString(xml, 'application/xml');
  return [...score.querySelectorAll('note')]
    .map((element) => {
      const types = [...element.querySelectorAll('tuplet')].map((tuplet) =>
        tuplet.getAttribute('type') === 'start' ? '(' : ')',
      );
      return types.join('') || '.';
    })
    .join(' ');
}

const eighth = note('eighth', TRIPLET);

test('marks each triplet', () => {
  expect(markers(eighth, eighth, eighth, eighth, eighth, eighth)).toBe('( . ) ( . )');
  expect(markers(note('quarter', TRIPLET), eighth, note('quarter'))).toBe('( ) .');
  expect(markers(eighth, note('quarter', TRIPLET), eighth)).toBe('( ) ()');
  const dotted = note('eighth', `<dot/>${TRIPLET}`);
  expect(markers(dotted, note('16th', TRIPLET), eighth, note('quarter'))).toBe('( . ) .');
});

test('keeps voices and different tuplets apart', () => {
  const backup = '<backup><duration>8</duration></backup>';
  const second = note('eighth', TRIPLET, 2);
  expect(markers(eighth, eighth, backup, second, second, second)).toBe('( ) ( . )');
  const quintuplet = note('16th', TRIPLET.replace('>3<', '>5<').replace('>2<', '>4<'));
  expect(markers(eighth, eighth, eighth, ...Array<string>(5).fill(quintuplet))).toBe(
    '( . ) ( . . . )',
  );
});

test('leaves alone what is marked already, and what isn’t a tuplet', () => {
  const marked = (type: string) =>
    note('eighth', `${TRIPLET}<notations><tuplet type="${type}"/></notations>`);
  expect(markers(marked('start'), eighth, marked('stop'), eighth, eighth, eighth)).toBe(
    '( . ) ( . )',
  );
  const tremolo = (type: string) =>
    note(
      'half',
      `${TRIPLET}<notations><ornaments><tremolo type="${type}">3</tremolo></ornaments></notations>`,
    );
  expect(markers(tremolo('start'), tremolo('stop'))).toBe('. .');
  expect(markers(eighth, note('eighth', TRIPLET).replace('<rest/>', '<grace/>'))).toBe('() .');
  expect(markers(eighth, eighth.replace('<rest/>', '<chord/>'), eighth, eighth)).toBe('( . . )');

  const unchanged = `<score-partwise>${marked('start')}${marked('stop')}</score-partwise>`;
  expect(addTupletMarkers(unchanged)).toBe(unchanged);
  expect(addTupletMarkers('<time-modification')).toBe('<time-modification');
});

test('the markers draw nothing, and go before the words', () => {
  const xml = addTupletMarkers(`<part>${note('eighth', `${TRIPLET}<lyric/>`)}</part>`);
  expect(xml).toContain('<tuplet type="start" bracket="no" show-number="none"/>');
  expect(xml).toMatch(/<\/notations><lyric\/>/);
});
