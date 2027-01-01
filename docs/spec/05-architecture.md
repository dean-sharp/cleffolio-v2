# Architecture and Deployment

Status: Agreed (Round 5 closed 2026-12-29)
Last updated: 2027-01-01

## 1. Stack
| Concern | Choice |
|---|---|
| API | Fastify, TypeScript |
| Database access | Drizzle |
| Web | React, built with Vite |
| Notation rendering | Verovio |
| Tab rendering, all playback | alphaTab |
| Image processing | `sharp`, Poppler `pdftoppm` |
| Validation and API contract | One schema per route, used for validation, types and OpenAPI |
| Tests | Vitest for unit and API tests, Playwright for end-to-end |
| Monorepo | pnpm workspaces |

## 2. Repository layout
```
apps/
  api/            Fastify server
  web/            React app
  mobile/         later
packages/
  contracts/      API schemas and shared types
  api-client/     generated client for web and mobile
  score-viewer/   ScoreViewer interface, Verovio and alphaTab adapters
  db/             schemas, migrations, repositories
docs/             specs, decisions, design images
docker/
docker-compose.example.yml
.env.example
CLAUDE.md
CONTRIBUTING.md
README.md
```
Packages have clear owners and interfaces so agents can work on them in parallel. `contracts` is agreed first because everything else depends on it. Which package may import which is listed in `CLAUDE.md` and enforced by lint.

## 3. Single-port hosting
- The web app is built during the Docker build and copied into the API's public folder.
- Fastify serves the web app at `/` and the API at `/api/v1`. Unknown non-API paths return the web app, so page links work on refresh.
- In development, Vite runs separately and proxies `/api` to Fastify.
- The app trusts Traefik's forwarded headers only when configured to.

## 4. API
- Versioned by path: `/api/v1`. Additive changes stay in the same version; a breaking change gets a new one, and the old one stays for a stated period.
- `GET /api/meta` (unversioned) returns the app version, supported API versions and minimum mobile version, so older mobile apps can tell the user to update.
- OpenAPI is generated from the route schemas, with Swagger UI at `/api/docs`.
- Files are streamed and support range requests. Every file request checks access.

### Files
Uploaded files are untrusted. A file is served with the type found by checking its content, with sniffing off and scripts blocked, so a browser can't run it as a page. MusicXML and Guitar Pro files are sent as attachments.

### Security headers
The app's pages have a content security policy that allows only what the app itself serves, and refuses framing. `Strict-Transport-Security` is left to the proxy.

### Authentication
- Web: server-side session in a secure, HTTP-only cookie, with CSRF protection.
- Mobile, later: access and refresh tokens per device, revocable by the user.
- Passwords hashed with Argon2id. Login attempts are rate limited.
- Session lengths, limits and the `ALLOW_HTTP` setting are in `02-web-functional.md` 6.

## 5. Database
- SQLite by default, in WAL mode, at `/data/db/cleffolio.sqlite`. PostgreSQL is selected with a connection string.
- **Known cost:** Drizzle defines tables separately for each database, so there are two schemas and two sets of migrations. To contain this:
  - only `packages/db` touches Drizzle; everything else uses repository interfaces
  - the same repository tests run against both databases
  - a check fails if the two schemas differ
  - database-specific features are avoided
- SQLite is the priority. PostgreSQL support must pass the shared tests before v1 is released.
- `/data/db` should be on a local disk, not a network share, because SQLite locking is unreliable over NFS and SMB.

### Migrations
- Migration files are committed and applied automatically at startup, before the server accepts requests.
- With SQLite, a backup is taken first whenever migrations are pending.
- If a migration fails, the app stops with a clear error and doesn't serve requests.

## 6. Backups
- Database only. SQLite only. PostgreSQL users use `pg_dump`.
- Uses SQLite's online backup, never a plain copy of the live file.
- Admins can run a backup, set a schedule, choose how many to keep, and download or delete backups.
- Stored in `/data/backups`.
- The README and the backup screen must say that music files aren't included, and that `/data/library` needs its own backup.
- Restore is a documented command-line step run while the app is stopped.
- Backup files contain all users' metadata and password hashes. A downloaded backup would let an admin see titles the app hides from them, so the README must say so.

## 7. Background work
Thumbnails, scheduled backups and cleanup run inside the same process with a small job queue stored in the database. No Redis. Rendering runs in worker threads with time and memory limits, so a bad file can't stall the API.

## 8. Docker
- `linux/amd64` only.
- Multi-stage build on Debian slim, running as a non-root user.
- Includes Poppler and the Bravura music font.
- One volume: `/data`.
- Health checks:
  - `/api/health/live`: the process is running
  - `/api/health/ready`: the database responds, migrations are done and `/data` is writable. Used by Docker's `HEALTHCHECK`.
- Configuration by environment variables, listed in `.env.example`. Startup fails with a clear message if one is invalid.
- The example compose file runs with SQLite, with optional PostgreSQL and Traefik sections.

## 9. Development
- Works locally and in a devcontainer, with the same commands in both.
- The devcontainer includes Poppler, the music font, Playwright browsers and an optional PostgreSQL service.
- Commands: `pnpm dev`, `pnpm check`, `pnpm test:e2e`, `pnpm fix`. The scaffold issue creates them.
- A seed script creates sample users and pieces from files whose licence allows redistribution.

### Quality checks
- `pnpm check` runs Prettier, ESLint (including package import rules), the type checker, and unit and API tests with coverage.
- At least 80% line coverage in `apps/api` and `packages/*`, excluding generated code. The web app has no number; end-to-end tests cover its main journeys.
- The same checks run locally and in CI.

## 10. Logging and privacy
- Structured JSON logs to stdout.
- Logs must not contain piece titles, file names, passwords, tokens or email addresses, so admins reading logs can't see what others have uploaded.
- Sign-ins, failures, lockouts, password changes and admin actions are logged, with the caller's address and user IDs. Never usernames.

## 11. Wording and languages
The app is in UK English in v1, but is built so that other languages can be added without changing the screens.
- All wording shown on screen is in a messages file, one for each language: `apps/web/src/messages/en-GB.json` for UK English, and for example `fr.json` beside it for French. UK English is the main one, and the fallback for anything a translation lacks.
- The files are in the i18next JSON v4 format, with no code in them, so translation software such as Weblate can read and write them directly. The format has no place for notes to translators, so the name of each message says where and how it is used, such as `signIn.passwordLabel`.
- `pnpm check` fails if a file isn't valid, or if a language has a message or value that UK English doesn't.
- The library is i18next with react-i18next, which the React Native app can also use. Message names are checked by TypeScript, and the values that a message needs by lint.
- The API, `contracts` and `score-viewer` report what happened as a code or named reason. The web app chooses the words. Their own messages are for developers and stay in English.
- Dates, numbers and plurals are formatted for the app's language with the browser's built-in `Intl`.
- Emails are written by the server, so their wording is in a messages file in `apps/api`.
- What users type is never translated. Nor are instrument and difficulty names, which admins can edit.
- Logs, the admin recovery script and the API documentation are in English only.

## Deferred
- Moving data from SQLite to PostgreSQL
- ARM images
- S3-compatible storage
