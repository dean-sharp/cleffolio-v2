# Cleffolio

A self-hosted sheet music and guitar tab library for a household. Store, read, play, print and practise your music from a tablet on the piano, a desktop or a phone.

**Status:** in development. There is nothing to install yet.

![The library on a tablet](docs/design/tablet-landscape/light/library.png)

## Planned for version 1
- PDF, image, MusicXML and Guitar Pro files, with thumbnails, tags and saved searches
- Playback with a following cursor, tempo control, metronome, and mute or solo for each instrument
- Practice log, timer and statistics, including practice from printed books
- Sharing within the household
- Runs in one Docker container, with SQLite or PostgreSQL

## Development
The quickest way to start is the dev container, which has everything installed. [Setting up for development](docs/development.md) explains it, and what to install without it.

Without it, you need [pnpm](https://pnpm.io/installation) 12. It switches to the exact pnpm version this repository pins and downloads the pinned Node.js, so your own Node.js version doesn't matter.

```
pnpm install
pnpm check
```

| Command | Does |
|---|---|
| `pnpm dev` | Runs the web app at http://localhost:5173, and the API behind it at `/api`. Every shared component is at http://localhost:5173/gallery/ |
| `pnpm check` | Formatting, lint, types, and tests with coverage |
| `pnpm fix` | Fixes formatting and lint problems |
| `pnpm generate` | Updates `packages/api-client` after a change to the API's routes. `pnpm check` fails if you forget |
| `pnpm seed` | Adds sample users to the database that the API uses: an admin and two others. It refuses if the database has any other users |
| `pnpm build`, then `pnpm start` | Runs the app as it is installed: the API at http://127.0.0.1:3000, serving the built web app |
| `pnpm test:e2e` | End-to-end tests. Stop `pnpm dev` and the score demo first. Outside the dev container, needs `pnpm exec playwright install chromium` once |

The API's documentation is at `/api/docs`. Its settings are environment variables, listed in [.env.example](.env.example). `pnpm dev` always uses port 3000, and stops if another program has it.

The API keeps its SQLite database in `data/`, or in the folder that `DATA_DIR` names. Set `DATABASE_URL` to a PostgreSQL connection string to use that instead. To run the tests on PostgreSQL as well, see [packages/db](packages/db/README.md#testing-on-postgresql).

Music to test with, and broken files, are in [fixtures](fixtures/README.md).

## Documents
- [Overview](docs/spec/00-overview.md) and the other specs in `docs/spec/`
- [Decisions](docs/decisions/decision-log.md)
- [Plan](docs/plan/task-breakdown.md)
- [Contributing](CONTRIBUTING.md)

Cleffolio is also a project for learning how to build software with a team of AI agents. The rules they follow are in [CLAUDE.md](CLAUDE.md).

## Licence
[Apache-2.0](LICENSE)
