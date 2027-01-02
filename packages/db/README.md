# Database

Tables, migrations and repositories, for SQLite and PostgreSQL. This is the only package that uses Drizzle. Everything else calls `openDatabase` and uses the repositories on what it returns.

```ts
const db = await openDatabase({ type: 'sqlite', file, backupFolder });
const result = await db.users.create({ username, email, role: 'user', status: 'active' });
if (!result.ok) return result.error; // 'username_taken' or 'email_taken'
```

- `openDatabase` applies pending migrations before it returns. It backs SQLite up first, unless the database is new. If that fails, it throws a `DatabaseStartupError` whose message is for whoever runs the app.
- `users.createFirst` creates an admin only if there are no users. `users.update` and `users.delete` refuse to leave the app without an active admin. All three are safe when two requests arrive at the same moment, so don't check first and change afterwards.
- For someone new who signs in through a provider, give `users.create` or `users.createFirst` their identity as well. Creating the two separately could leave an account that nobody can sign in to.
- An account has a password or a provider identity, never both. `users.create` and `users.createFirst` throw if given the two, and `users.update` doesn't take a password. `users.setPassword` sets one, removes the identity and ends the sessions, all or none of it. It refuses a provider account that is waiting for approval.
- Setting `passwordHash` also records when, and makes the password permanent unless `mustChangePassword` and `temporaryPasswordExpiresAt` are given with it.
- When someone replaces their own password, use `users.replacePassword` with the hash that was checked. `users.setPassword` would also overwrite one that an admin set in the meantime.
- Failures the caller can act on are returned. Anything else is thrown as an error without the query's values, because those can be email addresses and password hashes.

### Music
```ts
const upload = await db.uploads.create({ id, userId, fileName, path, mimeType, size, hash });
const saved = await db.pieces.create(userId, { id, title, editions: [{ id, name, format, kind, instrumentIds, files: [{ uploadId, path }] }] });
const { items, total } = await db.pieces.list(userId, { limit, offset, sort: 'composer', order: 'asc', search });
```

- `pieces`, `editions`, `files` and `uploads` take the user's ID first. Something that belongs to someone else gives the same result as something that doesn't exist.
- `pieces.create` turns uploads into files, all or none of it. The caller chooses the IDs, because they are in the files' paths. A file keeps the ID of its upload. If an upload has gone or belongs to someone else, it gives `upload_not_found`.
- It doesn't check whether an instrument or level is retired, or whether the files suit the format. That is for the API to do first.
- `pieces.list` leaves out pieces with no editions, which are only in a book. `pieces.find` gives them.
- Nothing here touches the disk. After deleting a piece, an upload or a user, the caller removes the files.
- The instruments and difficulty levels are added by the migration that made their tables, not at startup, so one that an admin deletes stays deleted.

## Sample users
`pnpm seed` adds an admin and two other users to the database that the API uses, creating or updating that first if needed. `src/seed.ts` has their names. They all get the password in the environment variable `SEED_PASSWORD`, which has to follow the password rule. Without it, they get a random one, which is printed.

It refuses if the database has any user who isn't one of these, by username and email together. It checks before it updates anything, so a database it refuses is unchanged. Running it again adds only the ones that are missing, but gives all of them the new password and signs them out.

## Changing the tables
1. Change `src/schema/sqlite.ts` and `src/schema/postgres.ts` in the same way. A test fails if they differ.
2. Run `pnpm --filter @cleffolio/db generate --name <what-changed>`, and read the SQL it writes to `migrations/`. A test fails if you forget.
   - Always give a name that says what changes, in small letters with underscores, such as `account_settings`. Both databases get a migration with that name. Without one, each gets a different random name, and a test fails.
   - A required column with no default can't be added to a table that has rows, and the SQL has to be changed by hand to fill it in. `0001_account_settings.sql` is an example for each database. Test it on a database from before the migration, with `withFirstMigrations`.
3. Never edit a migration that has been merged. If `main` gained a migration while you worked, delete yours, update from `main` and generate it again. Migrations are applied by date, so an older one would be left out.

## Keeping the databases the same
- The repositories are written once, for both. Test them in `src/repositories.test.ts`, which runs on both.
- Times are text, in the format `contracts` uses, so that sorting and comparing them is the same.
- Usernames and emails are stored in lower case, and `findByUsername` ignores case. SQLite's `lower()` only knows A to Z, so the unique indexes can't do it alone.
- Sorting other text differs: SQLite goes by character code, PostgreSQL by the server's language. A column to sort by uses `sortText` in the PostgreSQL schema, which goes by character code as well.
- Searching and sorting ignore case and accents by using a second column, such as `title_folded`, filled by `foldText` in `src/text.ts`. Names in the managed lists are unique by `name_key`, which ignores case but not accents. If you change how either is made, add a migration that fills the columns in again.
- Whole numbers are `bigint` in PostgreSQL, because its `integer` is smaller than SQLite's. A test fails for any other type.
- Drizzle's `transaction` isn't available to the repositories. The SQLite one can't wait for anything asynchronous. When a change to a user depends on the other users, such as whether this is the last admin, give its statements to `withUsersLocked`. It does the same for changes that must all happen or not at all. The statements are fixed before the first one runs, so a later one that depends on an earlier one has to say so in its SQL.

## Testing on PostgreSQL
The tests always run on SQLite. They also run on PostgreSQL when `TEST_DATABASE_URL` names a server and a user who may create databases. Each test makes its own database and removes it.

```
docker run --rm -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:18
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm check
```

In CI they always run, and fail if the variable is missing.
