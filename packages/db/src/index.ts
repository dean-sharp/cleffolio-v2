import { openPostgres, type PostgresConfig } from './postgres.ts';
import type { Database } from './repositories.ts';
import { openSqlite, type SqliteConfig } from './sqlite.ts';

export { DatabaseError, DatabaseStartupError } from './errors.ts';
export type {
  DifficultyLevel,
  Edition,
  File,
  Instrument,
  NewEdition,
  NewPiece,
  NewUpload,
  Piece,
  PieceDetails,
  PieceListQuery,
  Upload,
} from './library.ts';
export type {
  Database,
  Identity,
  NewIdentity,
  NewUser,
  PasswordChanges,
  Repositories,
  Session,
  User,
  UserChanges,
  UserListQuery,
  UserStatus,
  UserTaken,
  UserWithIdentities,
} from './repositories.ts';

export type DatabaseConfig = SqliteConfig | PostgresConfig;

/**
 * Opens the database and brings it up to date. Wait for it before accepting requests. If it throws a
 * `DatabaseStartupError`, show the message and stop.
 */
export function openDatabase(config: DatabaseConfig): Promise<Database> {
  return config.type === 'sqlite' ? openSqlite(config) : openPostgres(config);
}
