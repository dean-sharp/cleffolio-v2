# Contributing to Cleffolio

Thanks for helping. This describes how work gets from an idea to `main`, for people and AI agents alike. Coding rules are in `CLAUDE.md` and apply to everyone.

By contributing you agree that your work is licensed under Apache-2.0.

## Who does what
| Role | Does | Doesn't |
|---|---|---|
| Maintainer | Owns the specs and decisions, writes or approves issues, answers questions, approves and merges | |
| Developer | Implements one issue on a branch and opens a pull request | Merge, or change specs |
| Reviewer | Checks the change against the issue, specs and `CLAUDE.md` | Change code |
| Tester | Runs the app and checks every acceptance criterion | Fix application code |

## Workflow
1. **Issue is ready** (see below).
2. **Developer** creates a branch, builds it, runs `pnpm check` and opens a pull request.
3. **Reviewer** comments. Any "must fix" sends it back to the developer.
4. **Tester** checks behaviour. Any failure sends it back to the developer.
5. **The maintainer** does a final check, approves and merges.

After a change is sent back and fixed, it goes through review and testing again. If the same point comes back three times, the issue is set to Blocked for the maintainer.

If the tester adds tests to the branch, the handover lists them so the maintainer can look at them, because the reviewer hasn't seen them.

## Ready: before work starts
An issue is ready when it has:
- one outcome, small enough to review in one sitting (as a guide, under 400 changed lines without generated files)
- links to the spec sections and mockups it covers
- acceptance criteria someone else could check
- what is out of scope
- the issues it depends on, all merged

### Issue template
```
## Outcome
What a user or developer can do afterwards.

## Specs and mockups
docs/spec/…, docs/design/…

## Acceptance criteria
- [ ] Given …, when …, then …

## Out of scope

## Depends on

## Touches
Packages this will change, so parallel work can avoid them.
```

## Done: before handover
**Developer**
- [ ] Every acceptance criterion is met
- [ ] `pnpm check` passes, and `pnpm test:e2e` if anything a user sees or does has changed
- [ ] New behaviour has tests, including a refused-access test for user data
- [ ] Screens checked in all three layouts, light and dark
- [ ] API docs, `.env.example` and README updated if affected
- [ ] The branch is up to date with `main`

**Reviewer**
- [ ] Each finding has a file, a line, and "must fix" or "suggestion"
- [ ] Access checks, logging and error handling looked at specifically
- [ ] Says what was not reviewed

**Tester**
- [ ] Each criterion marked pass or fail, with steps for any failure
- [ ] Awkward cases tried: empty input, bad and oversized files, another user's data
- [ ] Says what was not tested

"Must fix" means it breaks the issue, a spec, a rule in `CLAUDE.md`, or a user's data. Taste is a suggestion.

## Branches and pull requests
- Branch: `<issue-id>-short-description`.
- Pull request title: `<type>: <what changed> (<issue-id>)`, for example `feat: add tag filter to the library (DEV-42)`.
- One issue per pull request, squash-merged. The title becomes the commit message on `main`, so it follows [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

### Title types
| Type | Use for |
|---|---|
| `feat` | A new feature or behaviour |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `refactor` | A code change that neither fixes a bug nor adds a feature |
| `perf` | A performance improvement |
| `test` | Adding or correcting tests only |
| `build` | The build system or dependencies |
| `ci` | CI workflows and settings |
| `chore` | Maintenance that fits no other type |

- A scope is optional and goes in brackets after the type: `feat(viewer): add page turning by pedal (DEV-42)`.
- A breaking change has `!` before the colon: `feat!: …` or `feat(api)!: …`.

### Pull request template
```
## What changed

## How I checked it

## Decisions I made
Small choices the issue didn't cover.

## Not done, or worth knowing
```

Report what happened, not what was meant to happen. If a check wasn't run or failed, say so.

## Working in parallel
- Changes to `packages/contracts` and to the database schema go in their own issue and merge first. Everything else builds on them.
- Two open issues shouldn't touch the same package unless the issues say how they fit together.
- If two branches both add a migration, the second one updates from `main` and regenerates its migration.

## Changing a decision
Open an issue describing the problem and the options. If the maintainer agrees, the decision log and spec change in the same pull request, and the old decision is marked as superseded, not deleted.

## Security problems
Don't open a public issue. Use GitHub's private vulnerability reporting on this repository.
