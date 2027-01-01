# Cleffolio — Overview

Status: Agreed (updated as the project changes)
Last updated: 2027-01-01

## Purpose
A self-hosted, open-source sheet music and guitar tab library for a household. It stores, organises, views, plays back and prints music, and tracks practice. It is built web-first, with React Native mobile apps (Android tablet primary) to follow.

The project is also a proof of concept for agentic software development. Work is split between a human maintainer and AI agents in defined roles (developer, tester, reviewer).

## Deployment context
- Runs in a single Linux Docker container (x86). The reference host is an Ubuntu server running Docker.
- Household scale: a handful of users.
- LAN only, behind Traefik for TLS. Not internet-exposed in v1. The design should not prevent internet exposure later.
- Served on a single port: web frontend at `/`, API at `/api/v{n}`.
- Persistent data in a mounted volume at `/data`.

## Stack (decided)
| Layer | Choice |
|---|---|
| Language | TypeScript end to end |
| Backend | Node.js, Fastify, Drizzle |
| Web frontend | React, Vite |
| Notation, tabs, playback | Verovio for notation; alphaTab for tabs and all playback |
| Mobile | React Native (later phase) |
| Database | SQLite (default, and the initial priority) or PostgreSQL |
| Repo | GitHub, monorepo, open source |
| Licence | Apache-2.0 |

## Supported content formats
| Format | Sheet music | Guitar tab |
|---|---|---|
| PDF | ✓ | ✓ |
| Images (one per page) | ✓ | ✓ |
| MusicXML (.musicxml/.mxl/.xml) | ✓ | ✓ |
| Guitar Pro (.gp3/.gp4/.gp5/.gpx/.gp) | — | ✓ (no paid libraries) |

## Feature areas (v1 web)
1. Library browsing with thumbnails, in grid or list view
2. Pieces with multiple editions/formats and metadata
3. Personal tags and saved searches over any metadata
4. Manual upload (web, later mobile)
5. Sharing: per-piece sharing with users, and a household library. Shared pieces are read-only.
6. Viewer for every format, with fullscreen
7. Playback for MusicXML/Guitar Pro: tempo control, follow cursor, metronome, instrument isolation (mute/solo)
8. Printing for every format
9. Practice tracking: session log, timer, history and statistics, including practice from printed books
10. Users and auth: local username/password and generic OIDC; admin and user roles
11. Admin: user management, instrument and difficulty lists, upload size limit, and usage stats (counts and sizes only; no visibility of other users' content)
12. Operations: health checks, migrations at startup, scheduled SQLite backups with retention and download, Swagger/OpenAPI docs, admin recovery script

## Out of scope (v1)
- Transposition and section looping
- OMR (PDF to MusicXML conversion)
- Folders (replaced by tags and saved searches)
- File deduplication
- Languages other than UK English (the app is built so they can be added)
- Everything under "Potential future features" in `docs/plan/future-features.md`

## Spec documents
- `docs/spec/01-domain-model.md`
- `docs/spec/02-web-functional.md`
- `docs/spec/03-viewer-playback.md`
- `docs/spec/04-practice-tracking.md`
- `docs/spec/05-architecture.md`
- `docs/spec/06-ui-design.md`
- `docs/decisions/decision-log.md`
- `docs/decisions/spike-01-rendering.md`
- `docs/plan/task-breakdown.md`
- `docs/plan/future-features.md` (future features)
