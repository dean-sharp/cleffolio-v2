# Task Breakdown

Status: Agreed 2026-12-29
Last updated: 2026-12-29

Covers v1 of the web app: 7 milestones and 50 issues. Mobile comes later.

- **Foundations** issues are written out in full and can be created as they are.
- **Later milestones** list each issue's outcome, dependencies and key checks. Write them out in the `CONTRIBUTING.md` template when the milestone before is nearly finished, so they reflect what was actually built.

## Milestones
| | Milestone | At the end you can | Issues |
|---|---|---|---|
| M0 | Foundations | Run an empty Cleffolio in Docker, and see a cursor follow the Moonlight Sonata | 10 |
| M1 | Accounts | Set up, sign in, and manage users | 8 |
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
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| A1 ◆ | API | Contracts for sign-in, users and settings | F3, F4 | Password and email rules defined once and shared with the web app |
| A2 | API | First-run setup, sign in and out, sessions, roles | A1, F5 | CSRF, rate limiting; setup can't be run twice, even by two people at once |
| A3 | Web | Sign-in, setup and waiting screens | A1, F6 | Password requirements update while typing |
| A4 | API | OIDC sign-in, allowlist and approval, tested with a local provider | A2 | An address already in use is never joined automatically; unverified addresses never match the allowlist |
| A5 | API | Admin: add, approve, disable, reset, change role, delete users | A2 | The last admin is protected; disabling ends sessions at once |
| A6 | Web | Admin users screens | A3, A5 | Typed confirmation before deleting |
| A7 | API, Web | Settings: theme, email, password, linked accounts | A3, A4 | Changing to an address in use is refused; two simultaneous changes can't both win |
| A8 | Ops | Recovery script to reset an admin or promote a user | A2 | Works with `docker exec` while the app is running |

# M2: Library
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| L1 ◆ | API | Tables and contracts for pieces, editions, files, tags, status, instruments, difficulty and saved searches | F3, F4 | Seeded lists; retired instruments and levels; pieces without files are allowed for books |
| L2 | API | Store, check and stream files | L1, F5 | Content checks, size limit, no paths from user input, access on every request, range requests |
| L3 | API | Create, read, edit and delete pieces and editions | L1, A2 | Deleting removes files from disk; a failed upload leaves nothing behind; a retired item can be kept but not newly chosen |
| L4 | API | Read title, composer and instruments from MusicXML and Guitar Pro | L2 | Zip bombs and hostile XML are refused; retired instruments aren't filled in |
| L5 | API | Job queue and thumbnails for every format | L2, F7 | A bad file can't stall the API or break its upload |
| L6 | Web | Library grid and list, sorting, "Carry on practising" banner | L3, F6 | Banner hidden until there is practice to show |
| L7 | Web | Upload and review | L3, L4, F6 | All three multi-file choices; leaving part-way |
| L8 | Web | Piece details, edit, arrange pages, delete | L3, F6 | Status and tags stay personal |
| L9 | API, Web | Filter and saved searches | L6 | Same results on both databases; retired items are still found |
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
| S3 | API, Web | Optional email notices and email confirmation | S2, A7 | App works fully with no mail server; emails fail quietly and are retried |

# M6: Release
| ID | Area | Outcome | Depends on | Must be checked |
|---|---|---|---|---|
| O1 | API, Web | Backups: run, schedule, keep, download, delete | A6, L5 | A backup taken while in use restores correctly |
| O2 | Ops | Restore command and guide | O1 | Followed by the tester from the guide alone |
| O3 | Web | Admin settings screen | A6 | Nothing secret is shown |
| O4 | Ops | Security and privacy pass over the whole app | M1 to M5 | Every route tried as another user, an admin and signed out |
| O5 | Ops | README and install guide, including Traefik, OIDC and backing up music files | O1, F7 | A fresh install by someone following it |
| O6 | Ops | Versioned image published to GitHub's registry | O4, O5 | Upgrading from an earlier version keeps all data |
