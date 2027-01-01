# Decision Log

Short-form decisions. Major ones get a full ADR when the repo is created.

| # | Date | Decision | Notes |
|---|---|---|---|
| D-001 | 2026-10-29 | TypeScript end to end: Node backend, React web, React Native mobile | Lets the three share types and an API client in a monorepo |
| D-002 | 2026-10-29 | Household scale, LAN-only behind Traefik in v1 | Keep the design open to internet exposure later |
| D-003 | 2026-10-29 | Files stored in a mounted volume at `/data` | |
| D-004 | 2026-10-29 | Specs written as markdown before the repo existed; the repo's copies are now the ones to change | |
| D-005 | 2026-10-29 | Open source, hosted on GitHub; CI to follow soon after development starts | |
| D-006 | 2026-10-31 | Guitar Pro formats supported, provided no paid libraries are needed | alphaTab (MPL-2.0) meets this |
| D-007 | 2026-11-08 | A piece has many editions; image editions have many page files; a primary edition is designated | See D-071 for pieces in books |
| D-008 | 2026-11-08 | Sharing: per-piece shares and a household library; shared content is read-only | |
| D-009 | 2026-11-08 | Shared pieces aren't counted in the recipient's usage; the recipient's stats show a shared-with-me count | |
| D-010 | 2026-11-08 | Tags are personal; composer is free text with autocomplete; instruments are a managed list | |
| D-011 | 2026-11-08 | No folders; tags plus saved searches over any metadata | |
| D-012 | 2026-11-08 | ~~Import scanning references files in place~~ | Superseded by D-016 |
| D-013 | 2026-11-08 | No deduplication | Avoids shared-file deletion problems |
| D-014 | 2026-11-08 | Printing required for all formats | |
| D-015 | 2026-11-08 | Out of scope: transposition, looping, OMR | |
| D-016 | 2026-11-12 | Import-folder scanning and bulk import removed from v1; manual upload only | Deferred, not rejected |
| D-017 | 2026-11-12 | Library files stored by ID: `/data/library/<pieceId>/<editionId>/<fileId>.<ext>` | Renames never move files |
| D-018 | 2026-11-12 | Arranger, instruments, key, time signature and difficulty live on the edition; title, composer, style and source on the piece | |
| D-019 | 2026-11-12 | Household library is a flag on a piece, set by its owner; read-only for everyone else | |
| D-020 | 2026-11-12 | Users can add personal tags to shared and household pieces; tags are never visible to others | |
| D-021 | 2026-11-12 | Instrument list is admin-managed, seeded with piano, guitar and common orchestral instruments | |
| D-022 | 2026-11-12 | Delete is immediate and permanent in v1, behind a clear irreversible-action confirmation | Trash deferred |
| D-023 | 2026-11-12 | Difficulty is an admin-configurable ordered list, seeded with ABRSM grades | |
| D-024 | 2026-11-12 | Licence: Apache-2.0 | |
| D-025 | 2026-11-12 | Library has grid and list views; grid is the default; the choice is saved per user | |
| D-026 | 2026-11-12 | Own and shared pieces appear together in My Library, with shared pieces marked; the Household Library is a separate section | |
| D-027 | 2026-11-12 | Sort by title, composer, date added, last opened | |
| D-028 | 2026-11-12 | Search covers metadata only in v1 | |
| D-029 | 2026-11-12 | Multi-file upload asks how to treat the files (separate pieces, pages of one edition, or editions of one piece) | |
| D-030 | 2026-11-12 | Admin-configurable maximum upload size | |
| D-031 | 2026-11-12 | No bulk editing in v1 | |
| D-032 | 2026-11-12 | Shares can go to several users at once; recipients get an in-app notification and can print and download | |
| D-033 | 2026-11-12 | Accounts are created by admins or by OIDC first login; the first account becomes admin | See D-045 |
| D-034 | 2026-11-12 | Generic OIDC, with Google supported through it | |
| D-035 | 2026-11-12 | Without SMTP, admins reset passwords; a CLI script in the container recovers a locked-out admin | |
| D-036 | 2026-11-12 | Deleting a user deletes their pieces and files, behind a strong warning | |
| D-037 | 2026-11-12 | Usage stats only; no storage quotas in v1 | |
| D-038 | 2026-12-28 | PDF/image viewer has single and two-page layouts; pages turn by tapping either half of the screen or by keyboard | |
| D-039 | 2026-12-28 | Annotations left out of v1 | On the future features list |
| D-040 | 2026-12-28 | Playback includes a metronome click and starting from a chosen bar | |
| D-041 | 2026-12-28 | Guitar files can be switched between tab only and tab with standard notation | |
| D-042 | 2026-12-28 | Printing: original PDF; one image per sheet; rendered pages through the browser. A4 only in v1 | |
| D-043 | 2026-12-28 | Run a rendering spike before the architecture round | Done: `spike-01-rendering.md` |
| D-044 | 2026-12-28 | Email notifications are optional, only when SMTP is configured | |
| D-045 | 2026-12-28 | OIDC: allowlisted emails or domains get an account straight away; anyone else waits for admin approval | |
| D-046 | 2026-12-28 | Tempo shown as BPM and percentage; optional one-bar count-in | |
| D-047 | 2026-12-28 | Practice milestones M1 to M3 (log, timer, statistics) in v1; goals/streaks and recordings later | |
| D-048 | 2026-12-28 | A session holds several entries, each with its own time and notes; entries can have no piece | |
| D-049 | 2026-12-28 | Entries can record a self-rating and the section practised; both optional | Tempo reached not included |
| D-050 | 2026-12-28 | Personal piece status: want to learn, learning, polishing, repertoire; usable in saved searches | |
| D-051 | 2026-12-28 | Statistics: time per day/week, time per piece, calendar, neglected pieces (mainly repertoire) | |
| D-052 | 2026-12-28 | Practice history is private by default and can be shared by its owner | |
| D-053 | 2026-12-28 | Practice history survives piece deletion or loss of access | Title and composer copied to the entry |
| D-054 | 2026-12-28 | Verovio for MusicXML notation; alphaTab for tabs and all playback | Spike page reviewed by the maintainer; cursor start-up timing to be fixed |
| D-055 | 2026-12-28 | Self-rating is 1 to 5 stars | |
| D-056 | 2026-12-28 | Repertoire counts as neglected after 30 days, adjustable per user; owners choose whether shared history includes notes and ratings | |
| D-057 | 2026-12-28 | Fastify, Drizzle, and React with Vite, with the web build served by the API | |
| D-058 | 2026-12-28 | SQLite is the initial priority; PostgreSQL also supported | Two schemas and migration sets, tested by the same suite |
| D-059 | 2026-12-28 | App backups cover the SQLite database only; music files and PostgreSQL are backed up outside the app | README must say so |
| D-060 | 2026-12-28 | Moving from SQLite to PostgreSQL left out of v1 | On the future features list |
| D-061 | 2026-12-28 | x86 (`linux/amd64`) Docker images only at first | |
| D-062 | 2026-12-28 | Design for a landscape tablet on a piano stand first, then desktop, then phone (library, practice recording, history) | |
| D-063 | 2026-12-28 | Light and dark themes; scores stay white in both | |
| D-064 | 2026-12-29 | Calm, paper-like style, plus a "Carry on practising" banner and a full-screen score with floating controls | See `docs/spec/06-ui-design.md` |
| D-065 | 2026-12-29 | Player controls stay visible while playing | Fading them is a possible later change |
| D-066 | 2026-12-29 | Tapping a piece in the library opens the score; details are in its menu | |
| D-067 | 2026-12-29 | Mute/solo and the tab/notation switch sit behind one "Instruments" button, shown only when needed | |
| D-068 | 2026-12-29 | Portrait tablet and phone use a bottom menu; the phone's main button is "Start timer" | |
| D-069 | 2026-12-29 | The practice calendar can move to earlier months, by arrows or a month picker | |
| D-070 | 2026-12-29 | Books: practice can be logged against printed books, workbooks and lesson sheets by page. In v1, straight after basic logging. Personal, never shared | Shared books and an offline catalogue are on the future list |
| D-071 | 2026-12-29 | A piece in a book is a normal piece without files. It never appears in My Library or its search until a score is uploaded, and then keeps its practice history | The library is for uploaded music |
| D-072 | 2026-12-29 | The maintainer approves every merge | May be relaxed for low-risk changes later |
| D-073 | 2026-12-29 | Vitest and Playwright. At least 80% coverage for the API and shared packages; end-to-end tests for the web app | |
| D-074 | 2026-12-29 | pnpm workspaces, with the repository layout in `docs/spec/05-architecture.md` | |
| D-075 | 2026-12-29 | Web sign-in uses server-side sessions in HTTP-only cookies; mobile will use per-device tokens; passwords use Argon2id | |
| D-076 | 2026-12-29 | One schema per API route for validation, types and docs; background jobs queued in the database, no Redis; restoring a backup is a command-line step | |
| D-077 | 2026-12-29 | Email addresses are unique, and users can change their own to one that isn't in use. Email is never used to sign in, and accounts are never joined automatically because an address matches | |
| D-078 | 2026-12-29 | Passwords need at least 12 characters, with a capital letter, a small letter, a number and a symbol | |
| D-079 | 2026-12-29 | New shares show as a notice in the library; the theme follows the device by default; sign-in and mail server settings are read-only in the app; fonts are bundled | |
| D-080 | 2026-12-29 | `CLAUDE.md` and `CONTRIBUTING.md` agreed as the rules for agents and contributors | |
| D-081 | 2026-12-29 | Agents never merge, approve or push to `main` | Backed by `.claude/settings.json` and a rule on `main` |
| D-082 | 2026-12-29 | Deleting an instrument or difficulty level that is in use retires it: it still shows where it's used, but can't be chosen for anything new. The admin first sees how many items use it and how it will look to users | See `docs/spec/01-domain-model.md` |
| D-083 | 2026-12-29 | Milestones and their order agreed | See `docs/plan/task-breakdown.md` |
| D-084 | 2026-12-29 | The PDF and image viewer chooses one or two pages from the screen width, and the user can override it. In two-page layout, a turn moves by two pages | |
| D-085 | 2026-12-29 | An edition is one of four kinds: score, part, tab or lead sheet | |
| D-086 | 2026-12-29 | BlueOak-1.0.0 and CC-BY-4.0 licences accepted for development tools that aren't shipped with the app | Needed by the lint tooling. The rule is in `CLAUDE.md` |
| D-087 | 2026-12-30 | Every text field has one agreed limit, used by the API and the forms. Text that is too long is refused, never cut off silently, except details read from an uploaded file, which are shortened to fit | See "Field limits" in `docs/spec/01-domain-model.md` |
| D-088 | 2026-12-30 | BlueOak-1.0.0 licence accepted in the shipped app as well as in development tools. CC-BY-4.0 stays allowed for development tools only | Widens D-086. Needed by the plugins that serve the web app and Swagger UI. The rule is in `CLAUDE.md` |
| D-089 | 2026-12-31 | Sessions last 30 days from last use with "Keep me signed in" (the default); without it they end with the browser, or after 12 hours | |
| D-090 | 2026-12-31 | 5 failed sign-ins for a username from one address, or 20 from one address, block it for 15 minutes. Accounts are never locked for everyone | |
| D-091 | 2026-12-31 | Temporary passwords expire after 7 days | |
| D-092 | 2026-12-31 | Users can't delete their own account; admins delete accounts, though not their own | |
| D-093 | 2026-12-31 | Uploads are limited to 100 MB a file and 200 pages an image edition by default. Admins can change both | |
| D-094 | 2026-12-31 | Key is picked from a fixed list; time signature is typed as two numbers and checked | |
| D-095 | 2026-12-31 | Style is free text with autocomplete | |
| D-096 | 2026-12-31 | The instrument list starts with the 28 in the domain model | |
| D-097 | 2026-12-31 | In filters, several instruments match any; several tags match all | |
| D-098 | 2026-12-31 | "Last opened" is recorded per user and seen by no one else | |
| D-099 | 2026-12-31 | Users have a display name, separate from the username, which is what other people see | |
| D-100 | 2026-12-31 | `ALLOW_HTTP` is off by default, but on in the basic example Docker setup so it works before HTTPS is set up | |
| D-101 | 2026-12-31 | ~~Linking or unlinking a sign-in provider needs the current password~~ | Superseded by D-115 |
| D-102 | 2027-01-01 | The app's wording is kept in message files from the start, so it can be translated. UK English only in v1 | Uses i18next. Translations, a language setting and right-to-left layouts are on the future list |
| D-103 | 2027-01-01 | Filters for instrument, difficulty, key and format must all match the same edition |  |
| D-104 | 2027-01-01 | Keys are the 15 major and 15 minor keys; no modes |  |
| D-105 | 2027-01-01 | Upload pre-fills key and time signature from the first bar of MusicXML and Guitar Pro files | A key without a stated major or minor is left empty |
| D-106 | 2027-01-01 | An edition's type starts as tab for Guitar Pro and score otherwise, and can be changed |  |
| D-107 | 2027-01-01 | Composers are shown in full and sorted by surname | Before the first comma, or the last word |
| D-108 | 2027-01-01 | Only a title is required to save an upload |  |
| D-109 | 2027-01-01 | Uploads are held for up to 24 hours before saving; thumbnails are made after saving |  |
| D-110 | 2027-01-01 | Search and sorting ignore case and accents; every search word must match; the default sort is newest first | The same on both databases |
| D-111 | 2027-01-01 | Password-protected PDFs are refused |  |
| D-112 | 2027-01-01 | Uploaded files are served so a browser can't run them; the app sends a content security policy | See `05-architecture.md` 4 |
| D-113 | 2027-01-01 | Sign-ins, lockouts and admin actions are logged by user ID, with the caller's address | No usernames. See `05-architecture.md` 10 |
| D-114 | 2027-01-01 | Until the viewer exists, tapping a piece opens its details; "Carry on practising" arrives with practice (M4) | Plan only: D-066 still holds |
| D-115 | 2027-01-01 | An account signs in with a password or through the provider, never both, as set when it is created. An admin or the recovery script can switch a provider account to a password, which replaces the provider sign-in | No linking or unlinking. Replaces D-101 |

## Pending
Nothing at the moment.
