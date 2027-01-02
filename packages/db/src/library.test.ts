import { randomUUID } from 'node:crypto';
import { fieldLimits } from '@cleffolio/contracts';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { NewEdition, NewPiece, PieceListQuery } from './library.ts';
import type { Database } from './repositories.ts';
import { testDatabases, type TestDatabase } from './testing/databases.ts';

const isoTime = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) as string;

describe.each(testDatabases)('$name', ({ skip, create }) => {
  describe.skipIf(skip)('library repositories', () => {
    let testDatabase: TestDatabase;
    let db: Database;
    let anna: string;
    let ben: string;

    beforeEach(async () => {
      testDatabase = await create();
      db = await testDatabase.open();
      [anna, ben] = [await createUser('anna'), await createUser('ben')];
    });
    afterEach(async () => {
      await db.close();
      await testDatabase.remove();
    });

    async function createUser(username: string): Promise<string> {
      const result = await db.users.create({ username, role: 'user', status: 'active' });
      if (!result.ok) throw new Error(result.error);
      return result.user.id;
    }

    const createUpload = (userId: string, values: { size?: number } = {}) => {
      const id = randomUUID();
      return db.uploads.create({
        id,
        userId,
        fileName: 'Für Elise.pdf',
        path: `uploads/${id}`,
        mimeType: 'application/pdf',
        size: 1234,
        hash: `hash of ${id}`,
        ...values,
      });
    };

    const newEdition = (uploadIds: string[], values: Partial<NewEdition> = {}): NewEdition => ({
      id: randomUUID(),
      name: 'Original',
      format: 'pdf',
      kind: 'score',
      instrumentIds: [],
      files: uploadIds.map((uploadId) => ({ uploadId, path: `library/${uploadId}.pdf` })),
      ...values,
    });

    /** With one edition of one file, unless told otherwise. */
    async function createPiece(
      ownerId: string,
      values: Partial<NewPiece> = {},
      edition: Partial<NewEdition> = {},
    ) {
      const editions = values.editions ?? [newEdition([(await createUpload(ownerId)).id], edition)];
      const result = await db.pieces.create(ownerId, {
        id: randomUUID(),
        title: 'Für Elise',
        ...values,
        editions,
      });
      if (!result.ok) throw new Error(result.error);
      return result.piece;
    }

    async function instrumentNamed(name: string) {
      const found = (await db.instruments.list()).find((instrument) => instrument.name === name);
      if (!found) throw new Error(`There is no ${name}`);
      return found;
    }

    async function levelNamed(name: string) {
      const found = (await db.difficultyLevels.list()).find((level) => level.name === name);
      if (!found) throw new Error(`There is no ${name}`);
      return found;
    }

    async function titles(query: Partial<PieceListQuery> = {}, ownerId = anna): Promise<string[]> {
      const { items } = await db.pieces.list(ownerId, {
        limit: 100,
        offset: 0,
        sort: 'title',
        order: 'asc',
        ...query,
      });
      return items.map(({ title }) => title);
    }

    const countRows = async (table: string) =>
      (await testDatabase.query(`SELECT 1 FROM ${table}`)).length;

    describe('the managed lists', () => {
      test.each(['instruments', 'difficultyLevels'] as const)(
        'names in %s are unique ignoring case, also when retired',
        async (list) => {
          const taken = { ok: false, error: 'name_taken' };
          expect(await db[list].create('Épinette')).toMatchObject({ ok: true });
          expect(await db[list].create('éPINETTE')).toEqual(taken);
          expect(await db[list].create('E\u0301pinette')).toEqual(taken);
          expect(await db[list].create('Epinette')).toMatchObject({ ok: true });

          const [first] = await db[list].list();
          if (!first) throw new Error('The list is empty');
          await db[list].setRetired(first.id, true);
          expect(await db[list].create(first.name.toUpperCase())).toEqual(taken);
        },
      );

      test('the database itself refuses a second name', async () => {
        const insert = (table: string, columns: string, values: string) =>
          testDatabase.query(
            `INSERT INTO ${table} (id, name, name_key${columns}) VALUES ('x', 'PIANO', ${values})`,
          );
        await expect(insert('instruments', '', "'piano'")).rejects.toThrow(/unique/i);
        await expect(insert('difficulty_levels', ', sort_order', "'grade 1', 1")).rejects.toThrow(
          /unique/i,
        );
      });

      test.each(['instruments', 'difficultyLevels'] as const)(
        'one of the %s is retired and brought back, and keeps its place',
        async (list) => {
          const before = await db[list].list();
          const item = before[3];
          if (!item) throw new Error('The list is too short');

          expect(await db[list].setRetired(item.id, true)).toEqual({ ...item, retiredAt: isoTime });
          const during = await db[list].list();
          expect(during.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
          expect(during.filter(({ retiredAt }) => retiredAt !== null)).toHaveLength(1);

          expect(await db[list].setRetired(item.id, false)).toEqual(item);
          expect(await db[list].list()).toEqual(before);
          expect(await db[list].setRetired(randomUUID(), true)).toBeUndefined();
        },
      );

      test('instruments are in name order, and a new level is the hardest', async () => {
        await db.instruments.create('Épinette');
        const names = (await db.instruments.list()).map(({ name }) => name);
        expect(names.slice(6, 9)).toEqual(['Drum kit', 'Épinette', 'Euphonium']);

        expect(await db.difficultyLevels.create('Diploma')).toEqual({
          ok: true,
          level: (await db.difficultyLevels.list()).at(-1),
        });
        expect((await db.difficultyLevels.list()).at(-1)?.name).toBe('Diploma');
      });

      test('one that is in use cannot be deleted, and still shows once retired', async () => {
        const [piano, grade] = [await instrumentNamed('Piano'), await levelNamed('Grade 5')];
        const { id } = await createPiece(
          anna,
          {},
          { instrumentIds: [piano.id], difficultyLevelId: grade.id },
        );
        for (const [table, used] of [
          ['instruments', piano.id],
          ['difficulty_levels', grade.id],
        ] as const) {
          const deleting = testDatabase.query(`DELETE FROM ${table} WHERE id = '${used}'`);
          await expect(deleting).rejects.toThrow(/foreign key/i);
        }
        await db.instruments.setRetired(piano.id, true);
        await db.difficultyLevels.setRetired(grade.id, true);

        expect((await db.pieces.find(anna, id))?.editions[0]).toMatchObject({
          instruments: [{ ...piano, retiredAt: isoTime }],
          difficultyLevel: { ...grade, retiredAt: isoTime },
        });
      });
    });

    describe('saving a piece', () => {
      test('stores it with its editions, and turns the uploads into files', async () => {
        const [piano, cello] = [await instrumentNamed('Piano'), await instrumentNamed('Cello')];
        const grade = await levelNamed('Grade 5');
        // Larger than a PostgreSQL integer.
        const size = 3_000_000_000;
        const uploads = [
          await createUpload(anna, { size }),
          await createUpload(anna),
          await createUpload(anna),
        ] as const;
        const waiting = await createUpload(anna);
        const pages = newEdition([uploads[2].id, uploads[1].id], {
          name: 'Scan',
          format: 'images',
        });
        const original = newEdition([uploads[0].id], {
          kind: 'part',
          arranger: 'Anna',
          key: 'a-minor',
          timeTop: 3,
          timeBottom: 8,
          difficultyLevelId: grade.id,
          instrumentIds: [piano.id, cello.id],
        });
        const details = {
          id: randomUUID(),
          title: 'Für Elise',
          description: 'Two\nlines',
          composer: 'Ludwig van Beethoven',
          style: 'Classical',
          source: 'A book',
        };

        const result = await db.pieces.create(anna, { ...details, editions: [original, pages] });

        const fileOf = (
          upload: (typeof uploads)[number],
          editionId: string,
          pageNumber: number,
        ) => ({
          id: upload.id,
          editionId,
          pageNumber,
          path: `library/${upload.id}.pdf`,
          mimeType: upload.mimeType,
          size: upload.size,
          hash: upload.hash,
        });
        const piece = {
          ...details,
          ownerId: anna,
          primaryEditionId: original.id,
          createdAt: isoTime,
          updatedAt: isoTime,
          editions: [
            {
              id: original.id,
              pieceId: details.id,
              position: 1,
              name: 'Original',
              format: 'pdf',
              kind: 'part',
              arranger: 'Anna',
              key: 'a-minor',
              timeTop: 3,
              timeBottom: 8,
              difficultyLevel: grade,
              instruments: [cello, piano],
              files: [fileOf(uploads[0], original.id, 1)],
            },
            {
              id: pages.id,
              pieceId: details.id,
              position: 2,
              name: 'Scan',
              format: 'images',
              kind: 'score',
              arranger: null,
              key: null,
              timeTop: null,
              timeBottom: null,
              difficultyLevel: null,
              instruments: [],
              files: [fileOf(uploads[2], pages.id, 1), fileOf(uploads[1], pages.id, 2)],
            },
          ],
        };
        expect(result).toEqual({ ok: true, piece });
        expect(await db.pieces.find(anna, details.id)).toEqual(piece);
        expect(await db.editions.find(anna, pages.id)).toEqual(piece.editions[1]);
        expect(await db.files.find(anna, uploads[0].id)).toEqual(piece.editions[0]?.files[0]);
        expect(await testDatabase.query('SELECT id FROM uploads')).toEqual([{ id: waiting.id }]);
      });

      test('works without editions, and leaves the piece out of the library', async () => {
        const piece = await createPiece(anna, { title: 'In a book', editions: [] });
        expect(piece).toMatchObject({ primaryEditionId: null, editions: [], composer: null });
        expect(await db.pieces.find(anna, piece.id)).toEqual(piece);
        expect(await titles()).toEqual([]);
        expect(await titles({ search: 'book' })).toEqual([]);
      });

      test.each(['missing', "someone else's", 'used twice'])(
        'saves nothing if an upload is %s',
        async (problem) => {
          const own = await createUpload(anna);
          const other = await createUpload(ben);
          const second = { missing: randomUUID(), "someone else's": other.id }[problem] ?? own.id;
          const piece = {
            id: randomUUID(),
            title: 'Für Elise',
            editions: [
              newEdition([own.id], { instrumentIds: [(await instrumentNamed('Piano')).id] }),
              newEdition([second]),
            ],
          };

          const refused = { ok: false, error: 'upload_not_found' };
          expect(await db.pieces.create(anna, piece)).toEqual(refused);
          for (const table of ['pieces', 'editions', 'edition_instruments', 'files']) {
            expect(await countRows(table)).toBe(0);
          }
          expect(await db.uploads.find(anna, own.id)).toEqual(own);
          expect(await db.uploads.find(ben, other.id)).toEqual(other);
        },
      );

      test('saves nothing if an instrument does not exist', async () => {
        const upload = await createUpload(anna);
        const edition = newEdition([upload.id], { instrumentIds: [randomUUID()] });
        await expect(
          db.pieces.create(anna, { id: randomUUID(), title: 'Secret', editions: [edition] }),
        ).rejects.toThrow(/foreign key/i);
        expect(await countRows('pieces')).toBe(0);
        expect(await db.uploads.find(anna, upload.id)).toEqual(upload);
      });

      test("a repeated ID with a missing upload leaves another user's piece alone", async () => {
        const piece = await createPiece(anna);
        const waiting = await createUpload(anna);
        const own = await createUpload(ben);

        for (const uploadIds of [
          [waiting.id, randomUUID()],
          [own.id, randomUUID()],
        ]) {
          const edition = newEdition(uploadIds, {
            instrumentIds: [(await instrumentNamed('Piano')).id],
          });
          expect(
            await db.pieces.create(ben, { id: piece.id, title: 'Mine', editions: [edition] }),
          ).toEqual({ ok: false, error: 'upload_not_found' });
        }
        expect(await db.pieces.find(anna, piece.id)).toEqual(piece);
        expect(await db.uploads.find(anna, waiting.id)).toEqual(waiting);
        expect(await db.uploads.find(ben, own.id)).toEqual(own);
      });

      test('saving again under the same ID is refused, and changes nothing', async () => {
        const upload = await createUpload(anna);
        const piece = await createPiece(anna, { editions: [newEdition([upload.id])] });
        const again = (uploadIds: string[]) =>
          db.pieces.create(anna, {
            id: piece.id,
            title: 'Again',
            editions: [newEdition(uploadIds)],
          });

        expect(await again([upload.id])).toEqual({ ok: false, error: 'upload_not_found' });
        expect(await db.pieces.find(anna, piece.id)).toEqual(piece);

        // With nothing missing, the repeated ID is a fault in the caller.
        const waiting = await createUpload(anna);
        await expect(again([waiting.id])).rejects.toThrow(/unique/i);
        await expect(again([])).rejects.toThrow(/unique/i);
        expect(await db.pieces.find(anna, piece.id)).toEqual(piece);
        expect(await db.uploads.find(anna, waiting.id)).toEqual(waiting);
      });

      test('of two pieces saved from one upload at the same moment, one is refused', async () => {
        const upload = await createUpload(anna);
        const other = await testDatabase.open();
        try {
          const results = await Promise.all(
            [db, other].map((each) =>
              each.pieces.create(anna, {
                id: randomUUID(),
                title: 'Für Elise',
                editions: [newEdition([upload.id])],
              }),
            ),
          );
          expect(results.filter(({ ok }) => ok)).toHaveLength(1);
          expect([await countRows('pieces'), await countRows('files')]).toEqual([1, 1]);
        } finally {
          await other.close();
        }
      });

      test('an upload discarded at the same moment is either saved or gone', async () => {
        const upload = await createUpload(anna);
        const other = await testDatabase.open();
        try {
          const [saved, discarded] = await Promise.all([
            db.pieces.create(anna, {
              id: randomUUID(),
              title: 'Für Elise',
              editions: [newEdition([upload.id])],
            }),
            other.uploads.delete(anna, upload.id),
          ]);
          expect(saved.ok).toBe(discarded === undefined);
          expect(await countRows('files')).toBe(saved.ok ? 1 : 0);
          expect(await countRows('pieces')).toBe(saved.ok ? 1 : 0);
        } finally {
          await other.close();
        }
      });
    });

    describe('changing and deleting', () => {
      test('an update changes only what it is given, and what it is found and sorted by', async () => {
        const piece = await createPiece(anna, { composer: 'Zoë Adams', style: 'Folk' });
        await testDatabase.query("UPDATE pieces SET updated_at = 'long ago'");

        const changes = { title: 'Été', composer: null };
        expect(await db.pieces.update(anna, piece.id, changes)).toEqual({
          ...piece,
          ...changes,
          updatedAt: isoTime,
        });
        expect(await titles({ search: 'ete folk' })).toEqual(['Été']);
        expect(await titles({ search: 'elise' })).toEqual([]);
        expect(await titles({ search: 'adams' })).toEqual([]);

        await createPiece(anna, { title: 'Other', composer: 'B' });
        expect(await titles({ sort: 'composer' })).toEqual(['Other', 'Été']);
        await db.pieces.update(anna, piece.id, { composer: 'Álvarez' });
        expect(await titles({ sort: 'composer' })).toEqual(['Été', 'Other']);
      });

      test("deleting a piece deletes its editions and files' rows, and no others", async () => {
        const instrumentIds = [(await instrumentNamed('Piano')).id];
        const piece = await createPiece(anna, {}, { instrumentIds });
        const kept = await createPiece(anna, {}, { instrumentIds });

        expect(await db.pieces.delete(anna, piece.id)).toBe(true);
        expect(await db.pieces.delete(anna, piece.id)).toBe(false);
        expect(await db.pieces.find(anna, piece.id)).toBeUndefined();
        expect(await db.pieces.find(anna, kept.id)).toEqual(kept);
        for (const table of ['pieces', 'editions', 'edition_instruments', 'files']) {
          expect(await countRows(table)).toBe(1);
        }
      });

      test("deleting a user deletes their music and uploads, and nobody else's", async () => {
        const instrumentIds = [(await instrumentNamed('Piano')).id];
        const kept = await createPiece(ben, {}, { instrumentIds });
        const waiting = await createUpload(ben);
        await createPiece(anna, {}, { instrumentIds });
        await createPiece(anna, { editions: [] });
        await createUpload(anna);

        expect(await db.users.delete(anna)).toEqual({ ok: true });
        for (const table of ['pieces', 'editions', 'edition_instruments', 'files', 'uploads']) {
          expect(await countRows(table)).toBe(1);
        }
        expect(await db.pieces.find(ben, kept.id)).toEqual(kept);
        expect(await db.uploads.find(ben, waiting.id)).toEqual(waiting);
      });
    });

    test("another user's music is the same as music that does not exist", async () => {
      const piece = await createPiece(anna);
      const upload = await createUpload(anna);
      const [edition] = piece.editions;
      const [file] = edition?.files ?? [];
      if (!edition || !file) throw new Error('The piece has no file');

      expect(await db.pieces.find(ben, piece.id)).toBeUndefined();
      expect(await db.editions.find(ben, edition.id)).toBeUndefined();
      expect(await db.files.find(ben, file.id)).toBeUndefined();
      expect(await db.uploads.find(ben, upload.id)).toBeUndefined();
      expect(await db.pieces.update(ben, piece.id, { title: 'Mine' })).toBeUndefined();
      expect(await db.pieces.delete(ben, piece.id)).toBe(false);
      expect(await db.uploads.delete(ben, upload.id)).toBeUndefined();
      const query = { limit: 10, offset: 0, sort: 'title', order: 'asc' } as const;
      const nothing = { items: [], total: 0 };
      expect(await db.pieces.list(ben, query)).toEqual(nothing);
      expect(await db.pieces.list(ben, { ...query, search: 'elise' })).toEqual(nothing);

      // None of that changed anything.
      expect(await db.pieces.find(anna, piece.id)).toEqual(piece);
      expect(await db.editions.find(anna, edition.id)).toEqual(edition);
      expect(await db.files.find(anna, file.id)).toEqual(file);
      expect(await db.uploads.delete(anna, upload.id)).toEqual(upload);
      expect(await db.uploads.find(anna, upload.id)).toBeUndefined();
    });

    describe('the library', () => {
      test('titles sort ignoring case and accents', async () => {
        // In the order of a server's own language, "Abacus" would be before "Ab ovo", and "~" first.
        const sorted = [
          '10 Études',
          '1: Air',
          'a-b',
          'Ab ovo',
          'Abacus',
          'éclair',
          'Edelweiss',
          'Érable',
          'zebra',
          '~',
          'Ода',
        ];
        for (const title of sorted.toReversed()) await createPiece(anna, { title });
        expect(await titles()).toEqual(sorted);
        expect(await titles({ order: 'desc' })).toEqual(sorted.toReversed());
      });

      test('composers sort by surname, with none last in either direction', async () => {
        const composers = {
          a: null,
          b: 'Ludwig van Beethoven',
          c: 'Dvořák, Antonín',
          d: 'J. S. Bach',
          e: 'Bach, C. P. E.',
          f: 'émile Dvorak',
          g: null,
          h: 'Bach, J. S.',
        };
        for (const [title, composer] of Object.entries(composers)) {
          await createPiece(anna, { title, composer });
        }
        const names = ['e', 'd', 'h', 'b', 'c', 'f'];
        expect(await titles({ sort: 'composer' })).toEqual([...names, 'a', 'g']);
        // The two by J. S. Bach stay in title order.
        expect(await titles({ sort: 'composer', order: 'desc' })).toEqual([
          'f',
          'c',
          'b',
          'd',
          'h',
          'e',
          'a',
          'g',
        ]);
      });

      test('pages are in date order, and count every piece once', async () => {
        for (const [index, title] of ['one', 'two', 'three', 'four'].entries()) {
          const { id } = await createPiece(anna, { title });
          // Two share a date, so they are told apart by their IDs.
          const day = String(Math.min(index, 2) + 1);
          await testDatabase.query(
            `UPDATE pieces SET created_at = '2027-01-0${day}T00:00:00.000Z' WHERE id = '${id}'`,
          );
        }
        const query = { sort: 'createdAt', order: 'desc', limit: 1 } as const;
        const pages = [];
        for (const offset of [0, 1, 2, 3]) pages.push(...(await titles({ ...query, offset })));
        expect(pages.slice(0, 2).sort()).toEqual(['four', 'three']);
        expect(pages.slice(2)).toEqual(['two', 'one']);
        expect((await db.pieces.list(anna, { ...query, offset: 1 })).total).toBe(4);
      });

      test('a listed piece has its editions', async () => {
        const pieces = [await createPiece(anna), await createPiece(anna)];
        const { items } = await db.pieces.list(anna, {
          limit: 10,
          offset: 0,
          sort: 'createdAt',
          order: 'asc',
        });
        expect(items).toHaveLength(2);
        expect(items).toEqual(expect.arrayContaining(pieces));
      });

      test('every word has to be somewhere in the details', async () => {
        const french = await db.instruments.create('Épinette');
        if (!french.ok) throw new Error(french.error);
        await createPiece(
          anna,
          {
            title: 'Élégie',
            description: 'For\nSunday',
            composer: 'Gabriel Fauré',
            style: 'Romantic',
            source: 'Blue book',
          },
          {
            arranger: 'Zoë',
            key: 'c-minor',
            format: 'musicxml',
            difficultyLevelId: (await levelNamed('Grade 7')).id,
            instrumentIds: [french.instrument.id],
          },
        );
        await createPiece(anna, { title: '100%_\\' });

        for (const search of [
          'elegie',
          'ÉLÉGIE',
          'sunday',
          'faure gabriel',
          'romantic',
          'blue',
          'zoe',
          'minor',
          'MusicXML',
          'grade 7',
          'epinette',
          '  faure   epinette\tgrade ',
        ]) {
          expect(await titles({ search }), search).toEqual(['Élégie']);
        }
        for (const search of ['faure piano', 'grade 8', 'e_egie', 'f%e']) {
          expect(await titles({ search }), search).toEqual([]);
        }
        for (const search of ['100%', '%_', '\\']) {
          expect(await titles({ search }), search).toEqual(['100%_\\']);
        }
        expect(await titles({ search: ' ' })).toHaveLength(2);
      });

      test.each([
        // The most words that can be typed, each in the names of many instruments.
        ['one-letter words', 'a '.repeat(fieldLimits.search.max / 2)],
        // One character that folds into four words, which makes the most words of all.
        ['characters that stand for a phrase', '\ufdfa'.repeat(fieldLimits.search.max)],
      ])('the longest search works, made of %s', async (_, search) => {
        await createPiece(anna, { title: 'A \ufdfa\ufdfa' });
        await createPiece(anna, { title: 'Ode' });
        expect(await titles({ search })).toEqual(['A \ufdfa\ufdfa']);
      });
    });
  });
});
