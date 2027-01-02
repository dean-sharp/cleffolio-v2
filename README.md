# Cleffolio

A self-hosted sheet music and guitar tab library for a household. Store, read, play, print and practise your music from a tablet on the piano, a desktop or a phone.

**Status:** in development. You can set it up and sign in, but the library is still empty.

![The library on a tablet](docs/design/tablet-landscape/light/library.png)

## Planned for version 1
- PDF, image, MusicXML and Guitar Pro files, with thumbnails, tags and saved searches
- Playback with a following cursor, tempo control, metronome, and mute or solo for each instrument
- Practice log, timer and statistics, including practice from printed books
- Sharing within the household
- Runs in one Docker container, with SQLite or PostgreSQL

## Running it with Docker
You need Docker with Compose 2.24 or later, on an x86 computer.

```
git clone https://github.com/dean-sharp/cleffolio-v2.git
cd cleffolio-v2
cp docker-compose.example.yml docker-compose.yml
cp .env.example .env
docker compose up -d
```

The first start builds the image, which takes a few minutes. Then the app is at port 3000 of that computer. Open it straight away and create the first account, which is the admin.

- **Settings** are in `.env`, including how to use PostgreSQL instead of SQLite. For Traefik, follow the comments in `docker-compose.yml` as well. Run `docker compose up -d` after a change.
- **HTTPS:** the example lets people sign in over plain HTTP, so that it works straight away. Once the app is behind HTTPS, such as with Traefik, remove `ALLOW_HTTP` from `docker-compose.yml`. The app doesn't send `Strict-Transport-Security`, so set it in the proxy if you want it.
- **Signing in with Google, Authentik or another OpenID Connect provider** is optional. The settings that start with `OIDC_`, and `APP_URL`, are explained in `.env`. If nobody has an account yet, the first person to sign in becomes the admin, whichever way they do it.
- **Your data** is in a Docker volume, `cleffolio_data`, and stays when the container is removed or replaced. `docker compose down --volumes` deletes it.
- **To update**, run `git pull`, then `docker compose up -d --build`.
- **Licences** of everything in the image are in it: npm packages in `/app/THIRD-PARTY-LICENCES.txt`, Debian packages in `/usr/share/doc`, Node.js in `/usr/local/share/doc/node`, and the Bravura font in `/usr/local/share/fonts/bravura`.

### If no admin can sign in
Someone with access to the server can get back in with a script inside the container, while the app is running. `docker ps` shows the container's name, which is `cleffolio-app-1` unless you changed it. Put the person's username in place of `anna`.

To give an admin a new password:

```
docker exec -it cleffolio-app-1 node apps/api/src/recover-admin.ts reset-password anna
```

It asks for the password twice and doesn't show it. The password needs at least 12 characters, with a capital letter, a small letter, a number and a symbol. It is temporary: it works for 7 days, and has to be changed after signing in.

If that admin signs in through a provider, the password replaces it, and the script says so before it asks. See [If the sign-in provider is broken or replaced](#if-the-sign-in-provider-is-broken-or-replaced).

To make another user an admin:

```
docker exec -it cleffolio-app-1 node apps/api/src/recover-admin.ts promote anna
```

They keep their password, or sign in through their provider as before. If they can't, run `reset-password` for them as well.

Both also make the account active if it was disabled, and `promote` does if it was waiting for approval. Both sign that person out everywhere.

If signing in is blocked after too many failed attempts, wait 15 minutes or run `docker compose restart app`. A restart clears the limits.

### If the sign-in provider is broken or replaced
An account has a password or uses the provider, never both. If the provider has stopped working for good, or you have moved to another one, switch the accounts that used it to a password:

1. If no admin can sign in, run `reset-password` for one of them, as above.
2. For everyone else, an admin opens Admin, then "Manage" and "Reset" next to the person's name, and sets a temporary password.
3. Give each person their username and temporary password. They choose their own password when they sign in, within 7 days.

They keep everything in their account, but are signed out everywhere, and the provider no longer opens it. **An account can't be switched back to a provider**, so if the provider is only down for a while, wait for it instead.

Someone waiting for approval can't be switched. Approve them first or, for an admin, run `promote`.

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
| `pnpm seed` | Adds sample users to the database that the API uses: an admin and two others. They all get the password in `SEED_PASSWORD`, or a new one that it prints. It refuses if the database has any other users |
| `pnpm build`, then `pnpm start` | Runs the app as it is installed: the API at http://127.0.0.1:3000, serving the built web app |
| `pnpm test:e2e` | End-to-end tests. Stop `pnpm dev` and the score demo first. They use databases of their own, not `data/`. Outside the dev container, needs `openssl`, and `pnpm exec playwright install chromium` once |
| `pnpm test:docker` | Builds the Docker image and tests it with the example files. Needs Docker and port 3000 |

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
