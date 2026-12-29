# Viewer, Playback, Printing and Thumbnails

Status: Agreed (spike reviewed by the maintainer 2026-12-28; page layout defaults agreed 2026-12-29)
Last updated: 2026-12-29

## 1. Viewer (all formats)
- Opens the piece's primary edition, with a switcher for its other editions.
- Shows the piece and edition metadata in a panel that can be hidden.
- Can fill the browser window or go fullscreen.
- Actions: print, download, and (owner only) edit.
- Can start the practice timer (see `04-practice-tracking.md`, M2).

## 2. PDF and image viewing
- **Layouts:** single page, and two pages side by side for wider screens.
- **Turning pages:** tap or click the right half of the screen for next and the left half for previous.
- **Keyboard:** arrow keys, Page Up/Page Down, Home/End. Bluetooth page-turn pedals that send these keys should work without extra support.
- **Default layout:** chosen from the screen width. The user can override it.
- In two-page layout, a turn moves by two pages.
- Continuous scroll is not in v1.

## 3. MusicXML and Guitar Pro viewing and playback
- Play, pause, stop
- Tempo control, shown as both BPM and a percentage of the original
- A cursor that follows playback, with the score scrolling to keep it visible
- Mute and solo per instrument/track
- Metronome click during playback, which can be turned on or off
- Optional one-bar count-in, which can be turned off
- Start playback from a chosen bar by clicking it
- Volume control, with levelling between pieces
- Guitar files: the user can switch between tab only, and tab with standard notation

### Cursor accuracy
The cursor must stay with the sound from the first note, including just after pressing play. In the spike, the maintainer saw the progress line move ahead of the music when playback first starts. The cause hasn't been investigated. The cursor work must find it, fix it, and add a test for the start of playback.

### Engine
See `docs/decisions/spike-01-rendering.md`.
- Verovio for MusicXML notation
- alphaTab for Guitar Pro and tabs
- alphaTab's synthesiser for all playback
- Both behind a single `ScoreViewer` interface

## 4. Printing
- PDF: prints the original file.
- Images: one page image per sheet, scaled to fit.
- MusicXML and Guitar Pro: rendered to pages and printed through the browser.
- Paper size: A4 in v1.

## 5. Thumbnails
Generated on the server from the first page of the primary edition, cached in `/data/cache`, and regenerated when missing or when the primary edition changes.

| Format | Method |
|---|---|
| Images | `sharp` |
| PDF | Poppler `pdftoppm` |
| MusicXML | Verovio to SVG, then `sharp` |
| Guitar Pro | alphaTab to SVG in Node, then `sharp` |

- Base image: Debian slim, to avoid compiling native packages.
- The image must include Poppler and the Bravura music font.
- A placeholder is shown when no thumbnail is available.
- Uploaded files are untrusted: rendering needs time and size limits, and a failure must not break the upload.

## Deferred
- Annotations drawn on scores
- Continuous scroll
- Letter paper size
