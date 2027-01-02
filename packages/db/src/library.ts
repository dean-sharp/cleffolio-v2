import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, exists, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  now,
  orFailure,
  rowIf,
  run,
  type Failure,
  type Queries,
  type Tables,
  type WithUsersLocked,
} from './queries.ts';
import { composerSortKey, foldText, nameKey } from './text.ts';

export type Instrument = Omit<Tables['instruments']['$inferSelect'], 'nameKey'>;
export type DifficultyLevel = Omit<Tables['difficultyLevels']['$inferSelect'], 'nameKey'>;

type PieceRow = Tables['pieces']['$inferSelect'];
/** What the owner can fill in. */
type PieceFields = Pick<PieceRow, 'title'> &
  Partial<Pick<PieceRow, 'description' | 'composer' | 'style' | 'source'>>;
export type Piece = Required<PieceFields> &
  Pick<PieceRow, 'id' | 'ownerId' | 'primaryEditionId' | 'createdAt' | 'updatedAt'>;

export type File = Tables['files']['$inferSelect'];
type EditionRow = Omit<Tables['editions']['$inferSelect'], 'arrangerFolded'>;
/** Its instruments and level include retired ones, which still show where they are used. */
export type Edition = Omit<EditionRow, 'difficultyLevelId'> & {
  difficultyLevel: DifficultyLevel | null;
  instruments: Instrument[];
  /** In page order. */
  files: File[];
};
export type PieceDetails = Piece & { editions: Edition[] };

export type Upload = Tables['uploads']['$inferSelect'];
/** The caller chooses the ID, because the file is stored under it first. */
export type NewUpload = Omit<Upload, 'createdAt'>;

/**
 * The caller chooses the ID here and in `NewPiece`, because they are in the paths of the files. A
 * saved file keeps the ID of its upload.
 */
export type NewEdition = Omit<
  Tables['editions']['$inferInsert'],
  'pieceId' | 'position' | 'arrangerFolded'
> & {
  instrumentIds: string[];
  /** In page order, each with where the file will be. */
  files: { uploadId: string; path: string }[];
};
/** The first edition is the primary one. */
export type NewPiece = PieceFields & { id: string; editions: NewEdition[] };

export interface PieceListQuery {
  limit: number;
  offset: number;
  sort: 'title' | 'composer' | 'createdAt';
  order: 'asc' | 'desc';
  /** Every word has to be somewhere in the piece's details or its editions'. */
  search?: string | undefined;
}

const foldOptional = (text: string | null | undefined) =>
  typeof text === 'string' ? foldText(text) : text;

/** Adds what each field is searched and sorted by. A field that isn't given stays that way. */
function withFolded<T extends Partial<PieceFields>>(fields: T) {
  const { title, description, composer, style, source } = fields;
  return {
    ...fields,
    ...(title !== undefined && { titleFolded: foldText(title) }),
    descriptionFolded: foldOptional(description),
    composerFolded: foldOptional(composer),
    composerSort: typeof composer === 'string' ? composerSortKey(composer) : composer,
    styleFolded: foldOptional(style),
    sourceFolded: foldOptional(source),
  };
}

const byName = (a: Instrument, b: Instrument) => {
  const [first, second] = [foldText(a.name), foldText(b.name)];
  return first < second ? -1 : Number(first > second);
};

const wordsOf = (search: string) => foldText(search).split(/\s+/).filter(Boolean);

/**
 * The managed lists, and each user's music. Everything that belongs to a user is found by their ID as
 * well as its own, so that what belongs to someone else looks the same as what doesn't exist.
 */
export function createLibraryRepositories(
  db: Queries,
  { instruments, difficultyLevels, pieces, editions, editionInstruments, files, uploads }: Tables,
  withUsersLocked: WithUsersLocked,
) {
  const instrumentColumns = {
    id: instruments.id,
    name: instruments.name,
    retiredAt: instruments.retiredAt,
  };
  const levelColumns = {
    id: difficultyLevels.id,
    name: difficultyLevels.name,
    sortOrder: difficultyLevels.sortOrder,
    retiredAt: difficultyLevels.retiredAt,
  };
  const pieceColumns = {
    id: pieces.id,
    ownerId: pieces.ownerId,
    title: pieces.title,
    description: pieces.description,
    composer: pieces.composer,
    style: pieces.style,
    source: pieces.source,
    primaryEditionId: pieces.primaryEditionId,
    createdAt: pieces.createdAt,
    updatedAt: pieces.updatedAt,
  };
  const editionColumns = {
    id: editions.id,
    pieceId: editions.pieceId,
    position: editions.position,
    name: editions.name,
    format: editions.format,
    kind: editions.kind,
    arranger: editions.arranger,
    key: editions.key,
    timeTop: editions.timeTop,
    timeBottom: editions.timeBottom,
  };

  async function listInstruments(): Promise<Instrument[]> {
    const found = await run(db.select(instrumentColumns).from(instruments));
    // Sorted here, because the databases would put accented letters in different places.
    return found.sort(byName);
  }

  function listLevels(): Promise<DifficultyLevel[]> {
    return run(
      db
        .select(levelColumns)
        .from(difficultyLevels)
        .orderBy(asc(difficultyLevels.sortOrder), asc(difficultyLevels.id)),
    );
  }

  /** The caller has to check that the user may see these. */
  async function findEditions(condition: SQL): Promise<Edition[]> {
    const found = await run(
      db
        .select({ edition: editionColumns, level: levelColumns })
        .from(editions)
        .leftJoin(difficultyLevels, eq(difficultyLevels.id, editions.difficultyLevelId))
        .where(condition)
        .orderBy(asc(editions.position), asc(editions.id)),
    );
    const ids = found.map(({ edition }) => edition.id);
    const used = await run(
      db
        .select({ editionId: editionInstruments.editionId, instrument: instrumentColumns })
        .from(editionInstruments)
        .innerJoin(instruments, eq(instruments.id, editionInstruments.instrumentId))
        .where(inArray(editionInstruments.editionId, ids)),
    );
    const stored = await run(
      db
        .select()
        .from(files)
        .where(inArray(files.editionId, ids))
        .orderBy(asc(files.pageNumber), asc(files.id)),
    );
    return found.map(({ edition, level }) => ({
      ...edition,
      difficultyLevel: level,
      instruments: used
        .filter(({ editionId }) => editionId === edition.id)
        .map(({ instrument }) => instrument)
        .sort(byName),
      files: stored.filter(({ editionId }) => editionId === edition.id),
    }));
  }

  async function withEditions(found: Piece[]): Promise<PieceDetails[]> {
    const ids = found.map(({ id }) => id);
    const all = await findEditions(inArray(editions.pieceId, ids));
    return found.map((piece) => ({
      ...piece,
      editions: all.filter(({ pieceId }) => pieceId === piece.id),
    }));
  }

  const isOwned = (ownerId: string, id: string) =>
    and(eq(pieces.id, id), eq(pieces.ownerId, ownerId));

  async function findPiece(ownerId: string, id: string): Promise<PieceDetails | undefined> {
    const found = await run(db.select(pieceColumns).from(pieces).where(isOwned(ownerId, id)));
    return (await withEditions(found))[0];
  }

  /**
   * One condition for each word. The names of instruments and levels are compared here instead of
   * being stored with the edition, because an admin can change them.
   */
  async function matches(search: string): Promise<(SQL | undefined)[]> {
    const words = wordsOf(search);
    if (words.length === 0) return [];
    const [allInstruments, allLevels] = [await listInstruments(), await listLevels()];
    return words.map((word) => {
      const pattern = `%${word.replace(/[\\%_]/g, String.raw`\$&`)}%`;
      const has = (text: unknown) => sql`${text} like ${pattern} escape '\\'`;
      const named = (items: { id: string; name: string }[]) =>
        items.filter(({ name }) => foldText(name).includes(word)).map(({ id }) => id);
      const inEdition = or(
        has(editions.arrangerFolded),
        has(editions.format),
        has(sql`lower(${editions.key})`),
        inArray(editions.difficultyLevelId, named(allLevels)),
        exists(
          db
            .select({ id: editionInstruments.instrumentId })
            .from(editionInstruments)
            .where(
              and(
                eq(editionInstruments.editionId, editions.id),
                inArray(editionInstruments.instrumentId, named(allInstruments)),
              ),
            ),
        ),
      );
      return or(
        has(pieces.titleFolded),
        has(pieces.descriptionFolded),
        has(pieces.composerFolded),
        has(pieces.styleFolded),
        has(pieces.sourceFolded),
        hasEdition(inEdition),
      );
    });
  }

  const hasEdition = (condition?: SQL) =>
    exists(
      db
        .select({ id: editions.id })
        .from(editions)
        .where(and(eq(editions.pieceId, pieces.id), condition)),
    );

  return {
    instruments: {
      /** By name, including retired ones. */
      list: listInstruments,

      /** A retired instrument still has its name, so `name_taken` can be about one of those. */
      create(name: string): Promise<{ ok: true; instrument: Instrument } | Failure<'name_taken'>> {
        const insert = async () => {
          const instrument = { id: randomUUID(), name, retiredAt: null };
          await run(db.insert(instruments).values({ ...instrument, nameKey: nameKey(name) }));
          return { ok: true as const, instrument };
        };
        return orFailure(insert(), { instruments_name_key_unique: 'name_taken' });
      },

      /** Retires it, or brings it back. Gives nothing if there is no such instrument. */
      async setRetired(id: string, retired: boolean): Promise<Instrument | undefined> {
        const [instrument] = await run(
          db
            .update(instruments)
            .set({ retiredAt: retired ? now() : null })
            .where(eq(instruments.id, id))
            .returning(instrumentColumns),
        );
        return instrument;
      },
    },

    difficultyLevels: {
      /** Easiest first, including retired ones. */
      list: listLevels,

      /** Adds it as the hardest. As with an instrument, `name_taken` can be about a retired one. */
      create(name: string): Promise<{ ok: true; level: DifficultyLevel } | Failure<'name_taken'>> {
        const insert = async () => {
          const last = sql<number>`(select coalesce(max(${difficultyLevels.sortOrder}), 0) + 1 from ${difficultyLevels})`;
          const [level] = await run(
            db
              .insert(difficultyLevels)
              .values({ id: randomUUID(), name, nameKey: nameKey(name), sortOrder: last })
              .returning(levelColumns),
          );
          return { ok: true as const, level: level as DifficultyLevel };
        };
        return orFailure(insert(), { difficulty_levels_name_key_unique: 'name_taken' });
      },

      /** Retires it, or brings it back. Gives nothing if there is no such level. */
      async setRetired(id: string, retired: boolean): Promise<DifficultyLevel | undefined> {
        const [level] = await run(
          db
            .update(difficultyLevels)
            .set({ retiredAt: retired ? now() : null })
            .where(eq(difficultyLevels.id, id))
            .returning(levelColumns),
        );
        return level;
      },
    },

    uploads: {
      async create(values: NewUpload): Promise<Upload> {
        const upload = { ...values, createdAt: now() };
        await run(db.insert(uploads).values(upload));
        return upload;
      },

      async find(userId: string, id: string): Promise<Upload | undefined> {
        const [upload] = await run(
          db
            .select()
            .from(uploads)
            .where(and(eq(uploads.id, id), eq(uploads.userId, userId))),
        );
        return upload;
      },

      /** Gives back the one it deleted, whose file is still on the disk. */
      async delete(userId: string, id: string): Promise<Upload | undefined> {
        const [upload] = await run(
          db
            .delete(uploads)
            .where(and(eq(uploads.id, id), eq(uploads.userId, userId)))
            .returning(),
        );
        return upload;
      },
    },

    pieces: {
      /**
       * Saves a piece with its editions, and turns the uploads they use into files. All of it
       * happens, or none. Gives `upload_not_found` if an upload isn't the owner's, is used twice, or
       * has been saved or discarded in the meantime.
       */
      async create(
        ownerId: string,
        { editions: newEditions, ...fields }: NewPiece,
      ): Promise<{ ok: true; piece: PieceDetails } | Failure<'upload_not_found'>> {
        const at = now();
        const uploadIds = newEditions.flatMap((edition) =>
          edition.files.map(({ uploadId }) => uploadId),
        );
        const isUsed = and(eq(uploads.userId, ownerId), inArray(uploads.id, uploadIds));
        // On every statement, so that without all of the uploads none of them does anything. Asking
        // whether the piece is there wouldn't do: it could be an older one with the same ID.
        const hasUploads = sql`(select count(*) from ${uploads} where ${isUsed}) = ${sql.raw(String(uploadIds.length))}`;
        const [, inserted] = await run(
          withUsersLocked((locked) => [
            // Changes nothing, but until this is finished nobody else can discard the uploads.
            locked
              .update(uploads)
              .set({ userId: ownerId })
              .where(isUsed)
              .returning({ id: uploads.id }),
            locked
              .insert(pieces)
              .select(
                rowIf(
                  pieces,
                  {
                    ...withFolded(fields),
                    titleFolded: foldText(fields.title),
                    ownerId,
                    createdAt: at,
                    updatedAt: at,
                  },
                  hasUploads,
                ),
              )
              .returning({ id: pieces.id }),
            ...newEditions.flatMap(({ instrumentIds, files: newFiles, ...edition }, index) => [
              locked
                .insert(editions)
                .select(
                  rowIf(
                    editions,
                    {
                      ...edition,
                      arrangerFolded: foldOptional(edition.arranger),
                      pieceId: fields.id,
                      position: index + 1,
                    },
                    hasUploads,
                  ),
                )
                .returning({ id: editions.id }),
              ...instrumentIds.map((instrumentId) =>
                locked
                  .insert(editionInstruments)
                  .select(
                    rowIf(editionInstruments, { editionId: edition.id, instrumentId }, hasUploads),
                  )
                  .returning({ id: editionInstruments.editionId }),
              ),
              ...newFiles.map(({ uploadId, path }, page) =>
                locked
                  .insert(files)
                  .select(
                    sql`select ${uploads.id}, ${edition.id}, ${sql.raw(String(page + 1))}, ${path},
                        ${uploads.mimeType}, ${uploads.size}, ${uploads.hash}
                      from ${uploads} where ${uploads.id} = ${uploadId} and ${hasUploads}`,
                  )
                  .returning({ id: files.id }),
              ),
            ]),
            // Not with the piece, because the two rows refer to each other.
            locked
              .update(pieces)
              .set({ primaryEditionId: newEditions[0]?.id ?? null })
              .where(and(isOwned(ownerId, fields.id), hasUploads))
              .returning({ id: pieces.id }),
            // Last, because the others need them.
            locked.delete(uploads).where(and(isUsed, hasUploads)).returning({ id: uploads.id }),
          ]),
        );
        if (inserted.length === 0) return { ok: false, error: 'upload_not_found' };
        const piece = await findPiece(ownerId, fields.id);
        if (!piece) throw new Error('The piece was deleted as soon as it was saved');
        return { ok: true, piece };
      },

      find: findPiece,

      /**
       * One page of the user's library, and how many pieces there are on all pages. Leaves out pieces
       * with no editions, which are only in a book.
       */
      async list(
        ownerId: string,
        { limit, offset, sort, order, search = '' }: PieceListQuery,
      ): Promise<{ items: PieceDetails[]; total: number }> {
        const direction = order === 'asc' ? asc : desc;
        const by = {
          title: [direction(pieces.titleFolded)],
          // No composer comes last in either direction.
          composer: [
            asc(isNull(pieces.composerSort)),
            direction(pieces.composerSort),
            asc(pieces.titleFolded),
          ],
          createdAt: [direction(pieces.createdAt)],
        }[sort];
        const matching = and(eq(pieces.ownerId, ownerId), hasEdition(), ...(await matches(search)));
        const found = await run(
          db
            .select(pieceColumns)
            .from(pieces)
            .where(matching)
            .orderBy(...by, asc(pieces.id))
            .limit(limit)
            .offset(offset),
        );
        const [counted] = await run(db.select({ total: count() }).from(pieces).where(matching));
        return { items: await withEditions(found), total: counted?.total ?? 0 };
      },

      /** Changes only the fields it is given. */
      async update(
        ownerId: string,
        id: string,
        changes: Partial<PieceFields>,
      ): Promise<PieceDetails | undefined> {
        await run(
          db
            .update(pieces)
            .set({ ...withFolded(changes), updatedAt: now() })
            .where(isOwned(ownerId, id)),
        );
        return findPiece(ownerId, id);
      },

      /** Also deletes its editions and their files' rows, but not the files on the disk. */
      async delete(ownerId: string, id: string): Promise<boolean> {
        const deleted = await run(
          db.delete(pieces).where(isOwned(ownerId, id)).returning({ id: pieces.id }),
        );
        return deleted.length > 0;
      },
    },

    editions: {
      async find(ownerId: string, id: string): Promise<Edition | undefined> {
        const owned = db
          .select({ id: pieces.id })
          .from(pieces)
          .where(and(eq(pieces.id, editions.pieceId), eq(pieces.ownerId, ownerId)));
        const [edition] = await findEditions(sql`${editions.id} = ${id} and ${exists(owned)}`);
        return edition;
      },
    },

    files: {
      async find(ownerId: string, id: string): Promise<File | undefined> {
        const [found] = await run(
          db
            .select({ file: files })
            .from(files)
            .innerJoin(editions, eq(editions.id, files.editionId))
            .innerJoin(pieces, eq(pieces.id, editions.pieceId))
            .where(and(eq(files.id, id), eq(pieces.ownerId, ownerId))),
        );
        return found?.file;
      },
    },
  };
}
