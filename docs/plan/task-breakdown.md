# Task Breakdown

Status: Agreed 2026-12-29
Last updated: 2027-01-01

Covers v1 of the web app: 7 milestones and 52 issues. Mobile comes later.

- **Foundations** and **Accounts** issues are written out in full and can be created as they are.
- **Later milestones** list each issue's outcome, dependencies and key checks. Write them out in the `CONTRIBUTING.md` template when the milestone before is nearly finished, so they reflect what was actually built.

## Milestones
| | Milestone | At the end you can | Issues |
|---|---|---|---|
| M0 | Foundations | Run an empty Cleffolio in Docker, and see a cursor follow the Moonlight Sonata | 10 |
| M1 | Accounts | Set up, sign in, and manage users | 10 |
| M2 | Library | Upload, browse, search and edit music | 11 |
| M3 | Viewer | Read, play and print everything | 6 |
| M4 | Practice | Log, time and review practice, including from books | 6 |
| M5 | Sharing | Share pieces and use the household library | 3 |
| M6 | Release | Back up, install from the README, publish v1 | 6 |

M3, M4 and M5 can overlap once M2's data model and piece screens are in.

**First version worth using at home:** the end of M3. Use it at the piano for a while before finishing the rest.

## How to run it in parallel
- Do **F1, then F3** one at a time. Everything builds on them.
- Then keep two issues going from different areas (`API`, `Web`, `Viewer`, `Ops`), as long as their "Touches" don't overlap.
- Schema and contract issues (marked ◆) go first in each milestone, alone.
- The maintainer's review is likely to be the bottleneck. More than two or three open pull requests will just queue.

---

# M0: Foundations

| Order | Issues |
|---|---|
| 1 | F1 |
| 2 | F3 |
| 3 | F2, F8 |
| 4 | F4, F6 |
| 5 | F5, F9 |
| 6 | F7, F10 |

## F1: Monorepo scaffold
**Outcome:** a developer can clone the repo, install, and run every check with one command.
**Specs:** `05-architecture.md` 1, 2 and 9; `CLAUDE.md`
**Acceptance criteria**
- [ ] The workspaces in `05-architecture.md` section 2 exist (not `mobile`), each with a placeholder and one passing test
- [ ] `pnpm check` runs formatting, lint, types and tests with coverage, and fails if any of them fails
- [ ] Importing a package that `CLAUDE.md` doesn't allow fails lint
- [ ] Dropping below 80% coverage in `apps/api` or `packages/*` fails the check
- [ ] `pnpm fix` and `pnpm dev` work; `pnpm test:e2e` runs one placeholder test
- [ ] Node and pnpm versions are pinned
- [ ] `LICENSE` (Apache-2.0), `AGENTS.md` pointing to `CLAUDE.md`, and GitHub issue and pull request templates exist
- [ ] `.claude/settings.json` is unchanged

**Out of scope:** real features, Docker, CI
**Depends on:** nothing
**Touches:** everything

## F2: Checks on every pull request
**Outcome:** GitHub runs the same checks as a developer and shows the result on the pull request.
**Specs:** `05-architecture.md` 9
**Acceptance criteria**
- [ ] `pnpm check` and `pnpm test:e2e` run on every pull request and on `main`
- [ ] The result is reported under the stable name `check`, so the rule on `main` can require it
- [ ] A pull request title that doesn't follow the format in CONTRIBUTING.md fails the `check` status, and editing the title runs the check again
- [ ] The workflow has read-only permissions and uses no secrets
- [ ] Third-party actions are pinned to a commit

**Out of scope:** publishing images
**Depends on:** F1
**Touches:** `.github`

## F3 ◆: API conventions
**Outcome:** every later API issue follows one agreed pattern.
**Specs:** `05-architecture.md` 1 and 4; `CLAUDE.md`
**Acceptance criteria**
- [ ] `packages/contracts` defines the error response, IDs, dates, paging and sorting
- [ ] One example route schema gives validation, a TypeScript type and OpenAPI from a single definition
- [ ] The pattern is explained in a short `packages/contracts/README.md`, including how to add a route
- [ ] Not found and not allowed look identical to the caller

**Out of scope:** real endpoints
**Depends on:** F1
**Touches:** `contracts`

## F4 ◆: Database package
**Outcome:** repositories work the same on SQLite and PostgreSQL.
**Specs:** `05-architecture.md` 5
**Acceptance criteria**
- [ ] Tables for users, linked identities, sessions and settings exist for both databases, with migrations
- [ ] Email is unique ignoring case, enforced by both databases, and may be empty
- [ ] One test suite runs against both; PostgreSQL is skipped with a clear message if it isn't available locally, and always runs in CI
- [ ] A check fails if the two schemas differ
- [ ] Migrations run at startup; SQLite is backed up first when any are pending; a failed migration stops the app with a clear error
- [ ] Nothing outside the package imports Drizzle

**Out of scope:** music tables
**Depends on:** F2, F3
**Touches:** `db`, `.github`

## F5: API server
**Outcome:** the API runs, documents itself and serves the web app.
**Specs:** `05-architecture.md` 3, 4, 8 and 10
**Acceptance criteria**
- [ ] `/api/meta`, `/api/health/live` and `/api/health/ready` work as specified; `ready` fails when the database or `/data` isn't usable
- [ ] Swagger UI is at `/api/docs`, and the `api-client` package is generated from it by a command that `pnpm check` verifies is up to date
- [ ] The built web app is served at `/`; refreshing a deep link works; an unknown `/api` path returns a JSON 404
- [ ] Invalid configuration stops startup with a message naming the setting
- [ ] A test proves that titles, file names, email addresses, passwords and tokens passed to the logger are not written

**Depends on:** F3, F4
**Touches:** `api`, `api-client`

## F6: Web app shell
**Outcome:** an empty app with the agreed look, on all three layouts.
**Specs:** `06-ui-design.md`; design images `library`, `more-menu`
**Acceptance criteria**
- [ ] Every colour token is defined for light and dark, and the theme follows the device by default
- [ ] Newsreader and Inter are bundled; the app makes no requests to other sites
- [ ] Side menu in landscape and desktop, bottom menu in portrait and on phones
- [ ] Shared components exist for button, field, select, checkbox, segmented control, dialog (centred on tablet, bottom sheet on phone), list row and notice, each with keyboard support and a label
- [ ] Shared empty, loading and error states exist
- [ ] An end-to-end test captures the shell in three sizes and two themes

**Out of scope:** real data
**Depends on:** F1
**Touches:** `web`

## F7: Docker image
**Outcome:** Cleffolio runs at home with `docker compose up`.
**Specs:** `05-architecture.md` 3 and 8
**Acceptance criteria**
- [ ] A multi-stage Debian slim image runs as a non-root user and includes Poppler and Bravura
- [ ] Data survives removing and recreating the container
- [ ] The health check uses `/api/health/ready`
- [ ] `docker-compose.example.yml` and `.env.example` work unedited with SQLite, with optional PostgreSQL and Traefik sections
- [ ] A test inside the container renders a thumbnail from a PDF, a MusicXML file and a Guitar Pro file

**Depends on:** F5, F6
**Touches:** `docker`, root

## F8: Score engine with a following cursor
**Outcome:** the riskiest part of the viewer is proven: Verovio draws the score, alphaTab plays it, and the cursor stays with the sound.
**Specs:** `03-viewer-playback.md` 3; `spike-01-rendering.md`
**Acceptance criteria**
- [ ] `packages/score-viewer` has one interface with a Verovio adapter and an alphaTab adapter
- [ ] A demo page plays a piano piece, a multi-instrument piece and a tab, with play, pause, stop, tempo and start from a clicked bar
- [ ] The cursor is within 50 ms of the sound at the first note, after a pause, after a tempo change, and after jumping to a bar. An automated test checks this
- [ ] The cause of the cursor running ahead at the start, seen in the spike, is found and written down
- [ ] Repeats and pickup bars keep the cursor and sound together
- [ ] A long tempo marking wraps or shrinks at phone width instead of running off the page

**If it can't be done:** stop and report the options. Don't lower the target.
**Out of scope:** the real player screens
**Depends on:** F1
**Touches:** `score-viewer`

## F9: Devcontainer
**Outcome:** the repo opens in a container with everything installed.
**Specs:** `05-architecture.md` 9
**Acceptance criteria**
- [ ] All commands in `CLAUDE.md` work inside it with no extra steps
- [ ] It includes Poppler, Bravura, the Playwright browsers and an optional PostgreSQL service
- [ ] `docs/development.md` explains setup with and without it

**Depends on:** F1, F4
**Touches:** `.devcontainer`, `docs`

## F10: Test music and sample data
**Outcome:** agents and the maintainer have safe, realistic music to work with.
**Specs:** `CLAUDE.md`, dependencies and content
**Acceptance criteria**
- [ ] At least one file of each: piano MusicXML with notes crossing between staves, multi-instrument MusicXML, tab in MusicXML, `.gp5`, `.gp`, PDF, scanned PDF, and page images
- [ ] A list records each file's source and licence, and all allow redistribution
- [ ] Broken files for testing: wrong extension, truncated, oversized, and a zip bomb `.mxl`
- [ ] `pnpm seed` creates two users and an admin. It refuses to run against a database that has real users

**Depends on:** F4. Sample pieces are added to the seed in L3
**Touches:** `fixtures`, `db`

---

# M1: Accounts

Order: A1, A2, A9, A3, A4, A10, then A5 to A8. A5 can run alongside A10.

## A1 ◆: Account contracts and database changes
**Outcome:** every later account issue builds on agreed request and response shapes, one password rule and the columns it needs.
**Specs:** `01-domain-model.md`, User and Field limits; `02-web-functional.md` 6 to 8; `05-architecture.md` 4 and 5; `packages/contracts/README.md`
**Acceptance criteria**
- [ ] `packages/contracts` has route definitions for first-run setup, sign-in options, sign in, sign out, the current user, admin user management and a user's own settings, each listing every response and error code it can send
- [ ] No response schema includes a password hash, session token or temporary password
- [ ] One password schema holds the rule in `02-web-functional.md` 6, and says which of its requirements a given text meets, so forms can show them
- [ ] Given passwords of 11, 12, 128 and 129 characters, only those of 12 and 128 are accepted; a symbol outside the Basic Multilingual Plane counts as one character; spaces count as symbols and are never trimmed
- [ ] Usernames and email addresses use the schemas in `fields.ts`, which gains one for display names
- [ ] Migrations for both databases add: when the password was changed, when a temporary password expires, whether a session stays signed in, and a user's theme and display name
- [ ] Repositories cover what A2 to A8 need to read and write for these, and the same tests pass on both databases
- [ ] Existing data survives the migration: a test upgrades a database that already has users and sessions, and each user's display name starts as their username

**Out of scope:** route handlers, screens, OIDC flow routes (A4 adds them), music tables
**Depends on:** F3, F4
**Touches:** `contracts`, `db`

## A2: Setup, sign in and sessions
**Outcome:** the first admin can be created, and people can sign in and out safely.
**Specs:** `02-web-functional.md` 6, First-run setup, Signing in, Sessions and Passwords; `05-architecture.md` 4, 8 and 10
**Acceptance criteria**
- [ ] Given no users, setup creates an active admin and signs them in; given any user, setup is refused
- [ ] Given two setup requests at the same moment, exactly one admin is created, on both databases
- [ ] Passwords are stored as Argon2id hashes, and session tokens only as hashes
- [ ] A wrong password, an unknown username and a disabled account get the same response
- [ ] The session cookie is HTTP-only and `SameSite`, and `Secure` unless `ALLOW_HTTP` is on
- [ ] With "keep me signed in", a session ends after 30 days without use; without it, the cookie ends with the browser and the server refuses it 12 hours after sign-in
- [ ] A request that changes anything is refused without valid CSRF protection
- [ ] Signing out ends that session on the server
- [ ] Guards for "signed in" and "admin" exist for later routes: signed out gets 401, a non-admin gets the standard 404
- [ ] `pnpm seed` gives the sample users a password taken from `SEED_PASSWORD`, or generates one and prints it. None is committed
- [ ] `.env.example` describes `ALLOW_HTTP`, which is off by default in the app
- [ ] `docker-compose.example.yml` turns `ALLOW_HTTP` on, so signing in over `http://<the server>:3000` works with the files unedited. A comment there, and the Traefik instructions, say to remove it once behind HTTPS

**Out of scope:** sign-in limits and temporary passwords (A9), OIDC, admin user management, screens, changing email
**Depends on:** A1, F5, F7
**Touches:** `api`, `api-client`, `db` (seed), `docker-compose.example.yml`, `.env.example`

## A9: Sign-in limits and temporary passwords
**Outcome:** guessing passwords is slowed down, and a temporary password works only until its owner replaces it.
**Specs:** `02-web-functional.md` 6, Failed sign-ins and Passwords; `05-architecture.md` 4 and 8
**Acceptance criteria**
- [ ] After 5 failures for one username from one address within 15 minutes, further attempts from that pair get 429 for 15 minutes, even with the right password; other addresses can still sign in
- [ ] After 20 failures from one address within 15 minutes, every attempt from it gets 429 for 15 minutes
- [ ] Unknown usernames are counted and limited like real ones
- [ ] Behind a proxy listed in `TRUST_PROXY`, the limits use the caller's address; otherwise forwarded headers are ignored
- [ ] A user who must change their password can do only that, see who they are, and sign out
- [ ] A temporary password stops working 7 days after it was set, and the response says it has expired only when the password was right
- [ ] A user with a temporary password can set their own, which clears the expiry and signs out their other sessions
- [ ] Limits and expiry are tested with a controlled clock, not by waiting

**Out of scope:** creating temporary passwords (A5 and A8), screens
**Depends on:** A2
**Touches:** `api`, `api-client`

## A3: Setup, sign-in and waiting screens
**Outcome:** a person can set up the app, sign in and change a temporary password in the browser.
**Specs:** `02-web-functional.md` 6; `06-ui-design.md`; design images `sign-in`, `first-run-setup`, `waiting-for-approval`, `change-password`
**Acceptance criteria**
- [ ] Given no users, every page leads to setup; otherwise a signed-out visitor gets sign-in, and returns to the page they asked for afterwards
- [ ] Sign-in has a "Keep me signed in" box, ticked by default, which applies to both ways of signing in
- [ ] Password requirements update while typing, and the button works only when all are met and both entries match
- [ ] A temporary password leads to a change-password step that can't be skipped
- [ ] The provider button shows only when the server reports a provider, with its configured name
- [ ] A pending user sees the waiting screen; "Check again" lets them in once approved, and "Use a different account" signs them out
- [ ] Wrong details, too many attempts, an expired temporary password and a server that can't be reached each have a clear message
- [ ] Over plain HTTP with `ALLOW_HTTP` off, sign-in explains that HTTPS is needed instead of failing silently
- [ ] A session that ends while the app is open returns to sign-in
- [ ] All three layouts work in light and dark, by keyboard; end-to-end tests cover setup, sign-in, sign-out and the forced change

**Out of scope:** the provider sign-in itself (A4), settings, admin screens
**Depends on:** A9, F6
**Touches:** `web`

## A4: Sign in with an OpenID Connect provider
**Outcome:** people can sign in through the household's provider, with approval for anyone not on the allowlist.
**Specs:** `02-web-functional.md` 6, Creating accounts, Email addresses and OIDC; `05-architecture.md` 8
**Acceptance criteria**
- [ ] One provider is set by `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_NAME`, `OIDC_ALLOWLIST` and `APP_URL`, all in `.env.example`; a partial or invalid set stops startup, naming the setting
- [ ] The flow uses the authorisation code with PKCE, and checks state, nonce, issuer, audience and signature
- [ ] Given no users, a first provider sign-in creates an active admin
- [ ] A new user whose verified address or domain is on the allowlist is active; anyone else is pending and can reach nothing but their own status and sign out
- [ ] An unverified address never matches the allowlist and isn't stored
- [ ] Given an address another account uses, no account is created or joined, and the user is told to sign in and link the provider in settings
- [ ] A new username is made from the provider's details, fits the username rule, and gets a number if taken
- [ ] The display name starts as the provider's name for the person, or the username if there is none or it breaks the field's rules
- [ ] A disabled user is refused
- [ ] "Keep me signed in" behaves as it does for passwords
- [ ] After a refused or failed sign-in the person is back on the sign-in screen with a clear reason, including for an address already in use, a disabled account and cancelling at the provider
- [ ] The provider button and waiting screen from A3 work end to end, covered by an end-to-end test
- [ ] Tokens, codes, names and addresses are never logged, including in callback URLs
- [ ] Tests run against a local test provider, with no calls to the internet

**Out of scope:** linking and unlinking (A7), approving users (A5), more than one provider
**Depends on:** A3
**Touches:** `api`, `contracts`, `api-client`, `web`

## A10: Put the app's wording in one place
**Outcome:** everything the app says on screen comes from one file of messages, so it can be translated later without changing the screens.
**Specs:** `05-architecture.md` 11; `06-ui-design.md`, Wording; `CLAUDE.md`, Screens
**Acceptance criteria**
- [ ] All wording the web app shows is in one UK English messages file, grouped by screen. This includes labels, hints, errors, button states, page titles and text read only by screen readers
- [ ] Nobody using the app sees a difference: the end-to-end tests that were there before pass without changing the text they look for
- [ ] Using a message that doesn't exist, or leaving out a value it needs, fails `pnpm check`
- [ ] `pnpm check` fails when wording is typed straight into a screen, either as text or as a label, title, hint or placeholder. A test proves the rule catches each
- [ ] The app never shows wording from the API, `contracts` or `score-viewer`. Each gives a code or named reason that the web app has its own message for, including every field rule and password requirement
- [ ] API error codes and the meaning of each response stay the same. Messages for developers stay in English
- [ ] Sentences with a name, number or link in them are one message with a gap for it, never joined from pieces
- [ ] One shared helper each formats dates, numbers and plurals for the app's language, not the browser's. Tests cover 0, 1 and 2 for plurals
- [ ] A made-up test language with longer, accented text can be turned on in development and tests, and isn't in the built app. A test opens each screen with it and finds no English wording left, apart from the name Cleffolio and what users typed
- [ ] With that language on, nothing is cut off or overlaps in any of the three layouts
- [ ] The page's `lang` matches the language in use
- [ ] `docs/development.md` explains how to add a message and how to turn on the test language

**Out of scope:** translations, choosing a language, right-to-left layouts, instrument and difficulty names, emails (S3), log messages, API documentation
**Depends on:** A4
**Touches:** `web`, `contracts`, `score-viewer`, `e2e`, `eslint.config.js`, `tools/eslint`, `docs/development.md`

## A5: Admin user management API
**Outcome:** an admin can add, approve, disable, reset, change the role of and delete users.
**Specs:** `02-web-functional.md` 6 and 7
**Acceptance criteria**
- [ ] An admin can list users with display name, username, email, role, status and ways of signing in
- [ ] A new local user has a temporary password that expires after 7 days and must be changed at first sign-in
- [ ] Approving makes a pending user active; declining deletes the pending account
- [ ] Disabling ends that user's sessions at once; enabling lets them sign in again
- [ ] Resetting a password sets a temporary one and ends that user's sessions
- [ ] A role change applies to the user's next request
- [ ] The last active admin can't be disabled, demoted or deleted, including when two admins act on each other at the same moment
- [ ] An admin can't delete their own account
- [ ] Deleting removes the user, their identities and sessions
- [ ] Every route is tested signed out (401) and as a non-admin (the standard 404)

**Out of scope:** piece counts and sizes (L11), removing music files (L3 adds this to user deletion), screens
**Depends on:** A9
**Touches:** `api`, `api-client`

## A6: Admin users screens
**Outcome:** an admin can manage users in the browser.
**Specs:** `02-web-functional.md` 7; `06-ui-design.md`; design images `admin-users`, `manage-a-user`, `add-a-user`
**Acceptance criteria**
- [ ] Admin appears in the menu only for admins, and its pages show "not found" to anyone else
- [ ] Users are listed with display name, username, role and ways of signing in; pending ones have Approve and Decline
- [ ] Adding a user shows password requirements and says they choose their own at first sign-in
- [ ] Role, reset password, disable, enable and delete work from "Manage"
- [ ] Delete works only after the username is typed, and says it is permanent
- [ ] Actions the server refuses, such as on the last admin, show why
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test adds, disables and deletes a user

**Out of scope:** the piece, storage and sharing columns (L11), other admin tabs
**Depends on:** A5, A10
**Touches:** `web`

## A7: Account settings
**Outcome:** a user can change their display name, theme, email, password and linked provider.
**Specs:** `02-web-functional.md` 6 and 8; `06-ui-design.md`; design images `settings`, `change-email`, `change-password`
**Acceptance criteria**
- [ ] Theme (match device, light or dark) is saved to the account and applies on every device signed in to it
- [ ] Changing the display name shows straight away wherever it is used, and refuses empty or too long names
- [ ] Changing email needs the current password; an address in use is refused; of two simultaneous changes to the same address only one succeeds
- [ ] Changing password needs the current one and signs out the user's other sessions
- [ ] Wrong current passwords count towards the sign-in limits
- [ ] Linking or unlinking the provider needs the current password
- [ ] A user without a password confirms an email change, or sets a first password, by signing in through the provider again, within the last 5 minutes
- [ ] A user can link the provider, and can't link one already linked to someone else
- [ ] Unlinking is refused if it would leave no way to sign in
- [ ] Sign out is available from settings and the More page
- [ ] Every route refuses a signed-out caller and can only act on the caller's own account
- [ ] All three layouts work in light and dark, by keyboard

**Out of scope:** email confirmation links (S3), library view and sort (L6), tags and saved searches, practice settings, deleting your own account
**Depends on:** A10
**Touches:** `api`, `contracts`, `api-client`, `web`

## A8: Admin recovery script
**Outcome:** someone with access to the server can get back into an admin account.
**Specs:** `02-web-functional.md` 6, Passwords; `05-architecture.md` 8
**Acceptance criteria**
- [ ] With `docker exec -it`, the script can reset an admin's password or promote a user to admin, while the app is running
- [ ] The new password is typed at a hidden prompt, never passed as an argument, and meets the usual rule
- [ ] It is temporary: it must be changed at next sign-in and expires after 7 days
- [ ] The user is made active and their sessions end
- [ ] An unknown username changes nothing and says so
- [ ] Nothing secret is printed or logged
- [ ] The README documents it, including that a restart clears the sign-in limits
- [ ] It works on SQLite and PostgreSQL

**Out of scope:** any web interface
**Depends on:** A9, F7
**Touches:** `api`, `docker`, `README.md`

# M2: Library
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| L1 ◆ | API | Tables and contracts for pieces, editions, files, tags, status, instruments, difficulty and saved searches | F3, F4 | Seeded lists; retired instruments and levels; pieces without files are allowed for books; key list and time signature format; per-user last opened; composer, arranger and style suggestions come only from pieces the user can see |
| L2 | API | Store, check and stream files | L1, F5 | Content checks, size and page limits, no paths from user input, access on every request, range requests |
| L3 | API | Create, read, edit and delete pieces and editions | L1, A2 | Deleting removes files from disk; a failed upload leaves nothing behind; a retired item can be kept but not newly chosen; deleting a user now removes their files too |
| L4 | API | Read title, composer and instruments from MusicXML and Guitar Pro | L2 | Zip bombs and hostile XML are refused; retired instruments aren't filled in |
| L5 | API | Job queue and thumbnails for every format | L2, F7 | A bad file can't stall the API or break its upload |
| L6 | Web | Library grid and list, sorting, "Carry on practising" banner | L3, F6 | Banner hidden until there is practice to show |
| L7 | Web | Upload and review | L3, L4, F6 | All three multi-file choices; leaving part-way |
| L8 | Web | Piece details, edit, arrange pages, delete | L3, F6 | Status and tags stay personal |
| L9 | API, Web | Filter and saved searches | L6 | Same results on both databases; retired items are still found; instruments match any, tags match all |
| L10 | API, Web | Admin: instruments and difficulty levels, including retiring and bringing back | L1, A6 | The rules in `01-domain-model.md`; the warning's counts are right and show no titles or owners; an item that comes into use while the warning is open is retired, not deleted |
| L11 | API, Web | Usage counts for admins | L3, A6 | No titles anywhere in the response |

# M3: Viewer
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| V1 | Viewer | PDF and image viewer: one or two pages, tap, keys and pedals | L2, L8 | Phone, portrait and landscape defaults |
| V2 | Viewer | MusicXML player screen with visible controls | F8, L8 | Music is never under the controls; keeps its place when the tablet is turned |
| V3 | Viewer | Metronome, count-in, volume and levelling | V2 | Quiet pieces are as easy to hear as loud ones |
| V4 | Viewer | Tab player and Instruments panel | V2 | Mute, solo, tab-only switch; panel never covers the bar being played |
| V5 | Viewer | Print every format on A4 | V1, V2 | No cut-off systems or blank pages |
| V6 | Viewer | Edition switcher, details panel, full screen | V1, V2 | Screen stays awake while playing |

# M4: Practice
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| P1 ◆ | API | Tables, contracts and API for sessions, entries and books | L1, L3 | History survives deleting a piece or book; books count as using an instrument or level |
| P2 | Web | Save practice and "What did you practise?" | P1, F6 | Logging an earlier day; times that cross midnight |
| P3 | Web | Books, a book, add a book | P1, F6 | Uploading a score for a book piece keeps its history |
| P4 | Web | Practice timer, from the viewer and on its own | P2, V2 | Keeps counting if the screen locks or the page reloads |
| P5 | API, Web | History, calendar with earlier months, statistics, neglected repertoire | P1, P2 | Totals add up; weeks and months follow the user's time zone |
| P6 | API, Web | Share practice history | P5 | Notes and ratings only when allowed; revoking works at once |

# M5: Sharing
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| S1 ◆ | API | Shares and the household flag | L3 | Every route that returns a piece or file respects shares; revoking works at once |
| S2 | Web | Share dialog, household library, shared markers, new-share notice | S1, L6, L8 | Recipients can't edit or re-share |
| S3 | API, Web | Optional email notices and email confirmation | S2, A7 | App works fully with no mail server; emails fail quietly and are retried; their wording is in a messages file |

# M6: Release
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| O1 | API, Web | Backups: run, schedule, keep, download, delete | A6, L5 | A backup taken while in use restores correctly |
| O2 | Ops | Restore command and guide | O1 | Followed by the tester from the guide alone |
| O3 | API, Web | Admin settings: change the upload size and page limit, and see the sign-in and mail settings | A6, L2 | Nothing secret is shown; the limits apply to the next upload |
| O4 | Ops | Security and privacy pass over the whole app | M1 to M5 | Every route tried as another user, an admin and signed out |
| O5 | Ops | README and install guide, including Traefik, OIDC and backing up music files | O1, F7 | A fresh install by someone following it |
| O6 | Ops | Versioned image published to GitHub's registry | O4, O5 | Upgrading from an earlier version keeps all data |
