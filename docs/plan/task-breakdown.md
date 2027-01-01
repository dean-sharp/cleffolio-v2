# Task Breakdown

Status: Agreed 2026-12-29
Last updated: 2027-01-01

Covers v1 of the web app: 7 milestones and 63 issues. Mobile comes later.

- **Foundations**, **Accounts** and **Library** issues are written out in full and can be created as they are.
- **Later milestones** list each issue's outcome, dependencies and key checks. Write them out in the `CONTRIBUTING.md` template when the milestone before is nearly finished, so they reflect what was actually built.

## Milestones
| | Milestone | At the end you can | Issues |
|---|---|---|---|
| M0 | Foundations | Run an empty Cleffolio in Docker, and see a cursor follow the Moonlight Sonata | 10 |
| M1 | Accounts | Set up, sign in, and manage users | 11 |
| M2 | Library | Upload, browse, search and edit music | 21 |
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
**Outcome:** a user can change their display name and theme, and those with a password can change it and their email.
**Specs:** `02-web-functional.md` 6 and 8; `06-ui-design.md`; design images `settings`, `change-email`, `change-password`
**Acceptance criteria**
- [ ] Theme (match device, light or dark) is saved to the account and applies on every device signed in to it
- [ ] Changing the display name shows straight away wherever it is used, and refuses empty or too long names
- [ ] Changing email needs the current password; an address in use is refused; of two simultaneous changes to the same address only one succeeds
- [ ] Changing password needs the current one and signs out the user's other sessions
- [ ] Wrong current passwords count towards the sign-in limits
- [ ] A provider account sees which provider it uses, with no email or password change, and the API refuses both
- [ ] A provider account's email is updated at sign-in when the provider reports a new verified one that no other account uses
- [ ] There is no linking or unlinking: the unlink route, the "sign in again" step and their wording are gone
- [ ] A provider sign-in with an address another account uses is refused, and says to sign in with that account's username and password
- [ ] Sign out is available from settings and the More page
- [ ] Every route refuses a signed-out caller and can only act on the caller's own account
- [ ] All three layouts work in light and dark, by keyboard

**Out of scope:** switching a provider account to a password (A11), email confirmation links (S3), library view and sort (L6), tags and saved searches, practice settings, deleting your own account
**Depends on:** A10
**Touches:** `api`, `contracts`, `api-client`, `web`, `db`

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

## A11: Switch a provider account to a password
**Outcome:** someone can still get in when the provider is broken or has been replaced, without an account ever having two ways to sign in.
**Specs:** `02-web-functional.md` 6, OIDC, and 7
**Acceptance criteria**
- [ ] Resetting the password of a provider account removes its provider identity, sets a temporary password and ends its sessions
- [ ] Before that, the admin is told it replaces the provider sign-in, and sees the username to pass on
- [ ] The recovery script's `reset-password` does the same for an admin, and says so
- [ ] The switch happens completely or not at all, on both databases
- [ ] No route or repository call can leave an account with both a password and a provider identity
- [ ] A pending account can't be switched
- [ ] Afterwards the old provider sign-in doesn't open the account
- [ ] The README says when to use it

**Out of scope:** switching a password account to the provider
**Depends on:** A7
**Touches:** `api`, `web`, `db`, `README.md`

# M2: Library

| Order | Issues |
|---|---|
| 1 | L1, L14 |
| 2 | L12, L15 |
| 3 | L13 |
| 4 | L2 |
| 5 | L3 |
| 6 | L5 |
| 7 | L17 |
| 8 | L4, L6 |
| 9 | L16, L7 |
| 10 | L9, L8 |
| 11 | L10, L18 |
| 12 | L19 |
| 13 | L20 |
| 14 | L21 |
| 15 | L11 |

Issues in the same row can run at the same time. A7 and A11 change the database package too, so don't run them alongside L1, L12 or L13.

## L1 ◆: Tables for pieces, editions, files and the managed lists
**Outcome:** music and its details can be stored in both databases.
**Specs:** `01-domain-model.md`; `05-architecture.md` 5; `packages/db/README.md`
**Acceptance criteria**
- [ ] Migrations for both databases add instruments, difficulty levels, pieces, editions, edition instruments, files and uploads waiting to be saved
- [ ] A new database, and an upgraded one, has the 28 instruments and ABRSM grades (Initial, Grades 1 to 8) from the domain model; a second start adds nothing
- [ ] Instrument and difficulty level names are unique ignoring case, including accented letters, and each can be retired
- [ ] A piece can have no editions, so that book pieces can be added later
- [ ] Deleting a user removes their pieces, editions, file rows and waiting uploads; deleting a piece removes its editions and file rows
- [ ] Pieces store what is needed to search and sort as in `02-web-functional.md` 1, and repositories give the same order on both databases, including accented names and pieces with no composer
- [ ] Repositories never return another user's piece, edition, file or upload, and the same tests pass on both databases

**Out of scope:** API routes, contracts, tags, status, saved searches, books (P1), sharing (S1)
**Depends on:** F3, F4
**Touches:** `db`

## L12 ◆: Contracts for uploads, pieces, editions and files
**Outcome:** the library API and screens build on agreed request and response shapes.
**Specs:** `01-domain-model.md`, Entities and Field limits; `02-web-functional.md` 1 to 4; `packages/contracts/README.md`
**Acceptance criteria**
- [ ] Route definitions cover: uploading and discarding a file; creating, listing, reading, changing and deleting a piece; adding, changing, replacing and deleting an edition; reordering, adding and removing pages; downloading a file or edition; reading the instrument and level lists; and composer, arranger and style suggestions
- [ ] Each lists every response and error code it can send, including too large, too many pages, unsupported type, password-protected and retired item
- [ ] Keys are a fixed list of 15 major and 15 minor keys
- [ ] A time signature accepts a top of 1 to 32 and a bottom of 1, 2, 4, 8, 16 or 32, and nothing else
- [ ] The piece list takes search text and a sort by title, composer, date added or last opened, in either direction
- [ ] A piece response has room for the user's own status and tags, and no response includes a path on the server
- [ ] The generated client can upload a file

**Out of scope:** route handlers, filters, saved searches, tags and status changes, admin routes (L13)
**Depends on:** L1
**Touches:** `contracts`, `api-client`

## L13 ◆: Tags, status, saved searches and list admin: tables and contracts
**Outcome:** personal details and list management have agreed storage and API shapes.
**Specs:** `01-domain-model.md`, Tag, SavedSearch, LastOpened and deleting list items; `02-web-functional.md` 1, 7 and 8; `04-practice-tracking.md`, PieceStatus
**Acceptance criteria**
- [ ] Migrations for both databases add tags, piece tags, piece status, last opened, saved searches, and each user's library view and default sort
- [ ] An existing user gets the grid view and date added, newest first
- [ ] Tag names are unique for each user ignoring case, and two users can use the same name
- [ ] Deleting a piece or user removes the matching rows, including other users' tags and status on the piece
- [ ] Repositories cover what later issues need for these, and the same tests pass on both databases
- [ ] Contracts cover: listing, renaming, merging and deleting tags; setting a piece's tags and status; recording that it was opened; saved searches; the filters on the piece list; and admin management of instruments and levels, including usage counts
- [ ] A saved search holds search text and filters, not a sort order, in a form that can gain filters later

**Out of scope:** route handlers, screens
**Depends on:** L12
**Touches:** `db`, `contracts`, `api-client`

## L14: Security headers
**Outcome:** the browser refuses what the app never needs, such as scripts from elsewhere or being put in a frame.
**Specs:** `05-architecture.md` 4, Security headers
**Acceptance criteria**
- [ ] Every response has `X-Content-Type-Options: nosniff` and a `Referrer-Policy` that sends nothing to other sites
- [ ] The app's pages have a content security policy that allows scripts, styles, fonts and connections only from the app itself, with no inline scripts, and refuses framing
- [ ] Any exception the policy needs is as narrow as possible, and explained in a comment
- [ ] Swagger UI at `/api/docs` still works, and its exceptions apply only there
- [ ] The end-to-end tests fail on a policy violation, and pass, including signing in through a provider
- [ ] It works over plain HTTP with `ALLOW_HTTP` on; the app doesn't send `Strict-Transport-Security`, which is left to the proxy

**Out of scope:** headers for uploaded files (L2), anything the score viewer will need (V2 and V4)
**Depends on:** A3, A4
**Touches:** `api`

## L15: Security events in the log
**Outcome:** whoever runs the app can see who signed in, what failed and what admins did.
**Specs:** `05-architecture.md` 10
**Acceptance criteria**
- [ ] Successful and failed sign-ins, both ways, lockouts and password changes are logged
- [ ] Every admin change to a user is logged with the admin's ID and the user's ID
- [ ] Each entry has a fixed event name, the caller's address and, where an account is known, its ID
- [ ] A test shows that no entry holds a username, email address, password or token, including for a username that doesn't exist

**Out of scope:** a screen for the log, keeping or rotating logs, the recovery script
**Depends on:** A4, A5, A9
**Touches:** `api`

## L2: Store, check and stream files
**Outcome:** a file can be uploaded, checked and later fetched safely.
**Specs:** `02-web-functional.md` 2; `01-domain-model.md`, Storage layout; `05-architecture.md` 4, Files, and 10
**Acceptance criteria**
- [ ] One request uploads one file, which is held under `/data/uploads` until it is saved or discarded
- [ ] The type is decided by content. PDF, PNG, JPEG, WebP, MusicXML, `.mxl` and Guitar Pro are accepted; `fixtures/broken/png-named.pdf` is treated as a PNG, and truncated files are refused
- [ ] Password-protected PDFs, zip bombs and XML that expands or loads outside entities are refused, within time and memory limits
- [ ] A file over the limit (100 MB unless a setting says otherwise) is refused without being kept
- [ ] No path is built from anything the user sent
- [ ] Waiting uploads more than 24 hours old are removed, checked at startup and every hour
- [ ] Saved files are streamed with range requests, and every request checks access; another user gets the standard 404
- [ ] No file is served in a way a browser can run as a page: the type is the checked one, sniffing is off, MusicXML and Guitar Pro are sent as attachments, and scripts are blocked
- [ ] Logs hold IDs, never file names

**Out of scope:** creating pieces (L3), reading details from files (L4), thumbnails (L5), changing the limit (O3)
**Depends on:** L12
**Touches:** `api`, `api-client`

## L3: Create, list and read pieces
**Outcome:** uploaded files become pieces that their owner can list, search and open.
**Specs:** `01-domain-model.md`; `02-web-functional.md` 1, 2 and 7
**Acceptance criteria**
- [ ] Waiting uploads can be saved as one piece each, as editions of one piece, or as the pages of one image edition; the last is refused unless all are images
- [ ] Saving is all or nothing: after a failure there is no piece and no stray file, and the uploads can still be saved
- [ ] Only a title is required. An edition's type defaults to tab for Guitar Pro and score otherwise, and the first edition is the primary one
- [ ] Pages over the limit (200 unless a setting says otherwise) are refused
- [ ] A file can be downloaded under a name made from the piece's title, and an image edition with several pages as one zip
- [ ] A retired instrument or level can't be chosen
- [ ] The list is paged, sorted and searched as in `02-web-functional.md` 1, with the same results on both databases
- [ ] Suggestions come only from pieces this user can see
- [ ] Deleting a user now removes their files and waiting uploads from disk
- [ ] Every route refuses another user with the standard 404
- [ ] `pnpm seed` adds sample pieces from `fixtures/music`, once

**Out of scope:** changing and deleting pieces (L16), filters (L9), tags and status changes (L17), sharing
**Depends on:** L2, L13
**Touches:** `api`, `api-client`, `db` (seed)

## L5: Job queue and thumbnails
**Outcome:** every piece gets a picture of its first page.
**Specs:** `03-viewer-playback.md` 5; `05-architecture.md` 7
**Acceptance criteria**
- [ ] Thumbnails are made for images, PDF, MusicXML and Guitar Pro from the primary edition, and cached under `/data/cache`
- [ ] Photos with a rotation tag come out the right way up
- [ ] Saving a piece doesn't wait for its thumbnail
- [ ] Rendering has time and memory limits; a file that fails or hangs leaves a placeholder, and the API keeps responding
- [ ] Queued jobs survive a restart, and a job that keeps failing stops being retried
- [ ] A missing thumbnail is made again
- [ ] Only someone who can see the piece can fetch it
- [ ] The container test makes one for each format

**Out of scope:** thumbnails before saving, screens
**Depends on:** L3, F7
**Touches:** `api`, `api-client`, `db`, `docker`

## L17: Tags, status and library preferences
**Outcome:** a user can tag pieces, set their status and keep their library settings.
**Specs:** `01-domain-model.md`, Tag and LastOpened; `02-web-functional.md` 1 and 8; `04-practice-tracking.md`, PieceStatus
**Acceptance criteria**
- [ ] A piece's tags can be set, creating new ones as needed, and its status set or cleared
- [ ] Tags can be listed with how many pieces have each, renamed, merged and deleted
- [ ] Merging leaves one tag on each piece that had either
- [ ] Recording that a piece was opened affects only that user's "last opened" order
- [ ] A user can change their library view and default sort
- [ ] Another user's piece or tag gets the standard 404, and admins see none of it

**Out of scope:** screens, shared and household pieces (S1)
**Depends on:** L3, L13
**Touches:** `api`, `api-client`

## L4: Read details from MusicXML and Guitar Pro
**Outcome:** uploading these files fills in what they already say.
**Specs:** `02-web-functional.md` 2; `01-domain-model.md`, Field limits
**Acceptance criteria**
- [ ] The upload response suggests title, composer, instruments, key and time signature for MusicXML, `.mxl` and Guitar Pro
- [ ] Key and time signature come from the first bar; a key whose major or minor isn't stated is left empty
- [ ] Instruments are matched to the list ignoring case; unknown and retired ones are left out
- [ ] Long text is shortened to fit, never refused
- [ ] Without a title in the file, and for PDF and images, the title is the file name without its ending
- [ ] Reading has time and memory limits, and a failure still accepts a file that passed its checks

**Out of scope:** reading PDF or image details, screens
**Depends on:** L2
**Touches:** `api`

## L16: Change and delete pieces and editions
**Outcome:** an owner can correct, extend and remove their music.
**Specs:** `01-domain-model.md`, Rules; `02-web-functional.md` 3 and 4
**Acceptance criteria**
- [ ] Piece and edition details can be changed, and the primary edition chosen
- [ ] An edition can be added from a waiting upload, have its file replaced by one of the same format, or be deleted
- [ ] Pages of an image edition can be reordered, added and removed, but not all removed
- [ ] The last edition can't be deleted; deleting the primary one makes another primary
- [ ] A retired instrument or level already on an edition can be kept, but not chosen again once changed
- [ ] Deleting removes rows, files and thumbnails from disk, and a failed change leaves the old files as they were
- [ ] A new primary edition or page order gets a new thumbnail
- [ ] Every route refuses another user with the standard 404

**Out of scope:** screens, trash, bulk editing
**Depends on:** L3, L5
**Touches:** `api`, `api-client`

## L9: Filters and saved searches API
**Outcome:** the library can be narrowed by any detail, and the search kept.
**Specs:** `02-web-functional.md` 1, Filtering and search; `01-domain-model.md`, SavedSearch and deleting list items
**Acceptance criteria**
- [ ] The list filters by status, instrument, format, tags, easiest and hardest level, composer and key, combined with search text
- [ ] Instrument, level, key and format must all be true of one edition
- [ ] Several instruments, statuses or formats match any; several tags match all
- [ ] A piece with no level is left out when easiest or hardest is set
- [ ] Retired instruments and levels are still found, and levels keep their place in the order
- [ ] Saved searches can be listed, created, renamed, changed and deleted, and only by their owner
- [ ] One that refers to a deleted tag or list item still loads, and says so in its response
- [ ] Results are the same on both databases

**Out of scope:** screens, "shared with me" and household filters (S2)
**Depends on:** L17
**Touches:** `api`, `api-client`

## L10: Manage instruments and levels API
**Outcome:** admins can keep the lists, without losing anything already in use.
**Specs:** `01-domain-model.md`, deleting an instrument or difficulty level; `02-web-functional.md` 7
**Acceptance criteria**
- [ ] Admins can add, rename, reorder levels, delete, retire and bring back
- [ ] An unused item is deleted; a used one is retired
- [ ] Usage counts editions across all users, and show no titles or owners
- [ ] If the counts have changed when the admin confirms, nothing changes and the new counts are returned, also when the change arrives at the same moment
- [ ] Adding a name that matches a retired item brings it back
- [ ] A retired item can be deleted once unused
- [ ] Anyone who isn't an admin gets the standard 404
- [ ] Each change is logged with the admin's ID and the item's ID

**Out of scope:** screens, counting books (P1)
**Depends on:** L3, L13, L15
**Touches:** `api`, `api-client`

## L6: Library grid and list
**Outcome:** a user can browse, search and sort their music.
**Specs:** `02-web-functional.md` 1 and 8; `06-ui-design.md`; design images `library`, `library-as-a-list`, `settings`
**Acceptance criteria**
- [ ] The grid and list show the user's pieces, with placeholders until thumbnails exist
- [ ] Instrument and level shown are the primary edition's; the composer is shown in full
- [ ] Sort and search work in both views; the direction can be changed
- [ ] The view and default sort are kept, and can be changed in Settings
- [ ] Large libraries load in pages
- [ ] Tapping a piece opens its details address
- [ ] The side menu shows the number of pieces
- [ ] Empty, no results, loading and error states are covered
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test searches and sorts

**Out of scope:** upload (L7), details screen (L8), filters (L19), "Carry on practising" (M4), shared pieces (S2)
**Depends on:** L3, L5, L17, A7
**Touches:** `web`

## L7: Upload and review
**Outcome:** a user can add music from their device.
**Specs:** `02-web-functional.md` 2; `06-ui-design.md`; design image `upload-and-review`
**Acceptance criteria**
- [ ] Files can be dropped or chosen, with progress shown for each
- [ ] With more than one, the user chooses separate pieces, editions of one piece, or pages of one score (images only)
- [ ] Pages start in file name order, with numbers in number order, and can be reordered
- [ ] Review shows a format icon, the suggested details, a Type field and "My tags"
- [ ] Only a title is required; a missing composer shows a hint that doesn't block saving
- [ ] A refused file says why, and the others can still be saved
- [ ] Leaving part-way asks first, then discards the waiting uploads
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test covers all three choices

**Out of scope:** thumbnails before saving, bulk editing, adding to an existing piece (L18)
**Depends on:** L3, L4, L6, L17
**Touches:** `web`

## L8: Piece details and delete
**Outcome:** a user can see everything about a piece, and remove it.
**Specs:** `02-web-functional.md` 3 and 4; `06-ui-design.md`; design images `piece-details`, `delete-a-piece`
**Acceptance criteria**
- [ ] Details, editions and thumbnail are shown, and another edition can be made the one that opens first
- [ ] Status and tags can be changed, and are only the user's own
- [ ] The current edition can be downloaded
- [ ] Deleting says that the files are removed and it can't be undone
- [ ] A piece that doesn't exist or isn't the user's shows "not found"
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test sets a tag and deletes a piece

**Out of scope:** opening and printing the score (M3), practice time (M4), sharing (M5), editing (L18)
**Depends on:** L6, L16, L17
**Touches:** `web`

## L18: Edit a piece and arrange its pages
**Outcome:** an owner can edit details and manage editions and pages in the browser.
**Specs:** `02-web-functional.md` 3; `06-ui-design.md`; design images `edit-piece`, `arrange-pages`
**Acceptance criteria**
- [ ] Piece and edition details, including Type, can be changed, with suggestions for composer, arranger and style
- [ ] Editions can be added, have their file replaced, and be deleted after a confirmation
- [ ] Pages can be reordered by dragging or with buttons, added and removed
- [ ] A retired instrument or level stays selected until changed
- [ ] Leaving with unsaved changes asks first
- [ ] All three layouts work in light and dark, by keyboard, with 44 px targets; an end-to-end test edits and reorders

**Out of scope:** bulk editing, sharing
**Depends on:** L8, L16
**Touches:** `web`

## L19: Filter screen and saved searches
**Outcome:** a user can filter their library, save the search and return to it.
**Specs:** `02-web-functional.md` 1; `06-ui-design.md`; design image `filter-and-save-a-search`
**Acceptance criteria**
- [ ] The filters in L9 can be chosen and cleared, with the number of matches shown
- [ ] A retired item is offered only while something the user can see uses it
- [ ] A search can be saved, and appears in the side menu and in More
- [ ] A saved search can be renamed, updated and deleted
- [ ] The "Where" filter is not shown yet
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test saves and reopens a search

**Out of scope:** sharing and household filters (S2)
**Depends on:** L6, L9
**Touches:** `web`

## L20: My tags in Settings
**Outcome:** a user can tidy their tags.
**Specs:** `02-web-functional.md` 8; design image `settings`
**Acceptance criteria**
- [ ] Tags are listed with their number of pieces
- [ ] A tag can be renamed, and deleted after a confirmation
- [ ] Renaming to another tag's name offers to merge them
- [ ] All three layouts work in light and dark, by keyboard

**Out of scope:** adding tags here
**Depends on:** L17, A7
**Touches:** `web`

## L21: Instrument and level admin screens
**Outcome:** an admin can manage both lists in the browser.
**Specs:** `01-domain-model.md`, deleting an instrument or difficulty level; `06-ui-design.md`; design images `admin-instruments`, `admin-difficulty-levels`, `delete-an-instrument-that-is-in-use`, `delete-a-difficulty-level-that-is-in-use`
**Acceptance criteria**
- [ ] Both tabs add and rename; levels can be reordered
- [ ] Deleting an unused item asks for a simple confirmation
- [ ] Deleting a used one shows the counts and what people will see, and the button says "Retire"
- [ ] If the counts change, the warning is shown again
- [ ] Retired items are listed separately and can be brought back
- [ ] All three layouts work in light and dark, by keyboard; an end-to-end test retires and brings back

**Out of scope:** other admin tabs
**Depends on:** L10, A6
**Touches:** `web`

## L11: Usage counts for admins
**Outcome:** an admin can see how much each person stores, without seeing what.
**Specs:** `01-domain-model.md`, Rules; `02-web-functional.md` 7; design images `admin-users`, `manage-a-user`
**Acceptance criteria**
- [ ] The users screen shows each user's number of pieces and total file size, and the totals for everyone
- [ ] Book pieces aren't counted; size covers saved files, not thumbnails or waiting uploads
- [ ] Given a user with pieces, the deletion warning in "Manage" shows how many pieces they have and their total size, before the username is typed
- [ ] No title or file name is anywhere in the response
- [ ] Anyone who isn't an admin gets the standard 404
- [ ] All three layouts work in light and dark

**Out of scope:** "Shared with them" (S1), storage quotas
**Depends on:** L3, A6
**Touches:** `contracts`, `api`, `api-client`, `web`

# M3: Viewer
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| V1 | Viewer | PDF and image viewer: one or two pages, tap, keys and pedals | L2, L8 | Phone, portrait and landscape defaults; tapping a piece opens the score and records it as last opened |
| V2 | Viewer | MusicXML player screen with visible controls | F8, L8 | Music is never under the controls; keeps its place when the tablet is turned; a crafted score can't run code; tapping a piece opens the score and records it as last opened |
| V3 | Viewer | Metronome, count-in, volume and levelling | V2 | Quiet pieces are as easy to hear as loud ones |
| V4 | Viewer | Tab player and Instruments panel | V2 | Mute, solo, tab-only switch; panel never covers the bar being played; a crafted score can't run code |
| V5 | Viewer | Print every format on A4 | V1, V2 | No cut-off systems or blank pages |
| V6 | Viewer | Edition switcher, details panel, full screen | V1, V2 | Screen stays awake while playing |

# M4: Practice
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| P1 ◆ | API | Tables, contracts and API for sessions, entries and books | L1, L3 | History survives deleting a piece or book; books count as using an instrument or level; book pieces stay out of the library and usage counts |
| P2 | Web | Save practice and "What did you practise?" | P1, F6 | Logging an earlier day; times that cross midnight |
| P3 | Web | Books, a book, add a book | P1, F6 | Uploading a score for a book piece keeps its history |
| P4 | Web | Practice timer, from the viewer and on its own | P2, V2 | Keeps counting if the screen locks or the page reloads |
| P5 | API, Web | History, calendar with earlier months, statistics, neglected repertoire | P1, P2 | Totals add up; weeks and months follow the user's time zone; adds the "Carry on practising" banner to the library, hidden until there is practice |
| P6 | API, Web | Share practice history | P5 | Notes and ratings only when allowed; revoking works at once |

# M5: Sharing
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| S1 ◆ | API | Shares and the household flag | L3 | Every route that returns a piece or file respects shares; revoking works at once; usage counts gain "Shared with them" |
| S2 | Web | Share dialog, household library, shared markers, new-share notice | S1, L6, L8 | Recipients can't edit or re-share; adds the "Where" filter; the delete warning says who loses access |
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
