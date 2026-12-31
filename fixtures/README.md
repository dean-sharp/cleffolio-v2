# Test music

Music for tests, demos and trying the app by hand. All of it may be redistributed. A test checks that every file here is in one of these tables.

"Made for Cleffolio" means that the notes were entered or composed for this repository, not copied from someone else's edition or transcription.

## Music
| File | What it is | Source | Licence |
|---|---|---|---|
| `music/prelude-in-c.musicxml` | Piano, 35 bars. Beamed groups cross between the staves in almost every bar | J. S. Bach (1685–1750), BWV 846. Arrangement made for Cleffolio | Apache-2.0 |
| `music/canon-in-d.musicxml` | Violin, oboe and cello, 11 bars | Johann Pachelbel (1653–1706), opening. Arrangement made for Cleffolio | Apache-2.0 |
| `music/harbour-lights-tab.musicxml` | Guitar tab in MusicXML, 8 bars, with a hammer-on | Composed for Cleffolio | Apache-2.0 |
| `music/gravel-road.gp5` | Guitar Pro 5.1. Electric guitar and bass, 8 bars repeated, with palm muting, a bend, a slide and vibrato | Composed for Cleffolio | Apache-2.0 |
| `music/kitchen-table-blues.gp` | The format of Guitar Pro 7 and later. Steel guitar and bass, 12 bars | Composed for Cleffolio | Apache-2.0 |
| `music/prelude-in-c.pdf` | Two A4 pages, with text that can be selected | Engraved from `prelude-in-c.musicxml` | Apache-2.0 |
| `music/prelude-in-c-scan.pdf` | The same pages as a scanner would give them: grey, slightly crooked images with no text | Made from `prelude-in-c.pdf` | Apache-2.0 |
| `music/pages/prelude-in-c-1.png` | Page 1, as an image | Made from `prelude-in-c.pdf` | Apache-2.0 |
| `music/pages/prelude-in-c-2.jpg` | Page 2, as an image | Made from `prelude-in-c.pdf` | Apache-2.0 |
| `music/pages/canon-in-d.webp` | One page, as an image | Engraved from `canon-in-d.musicxml` | Apache-2.0 |

The words in the PDF are set in Newsreader and the music symbols in Leipzig. Parts of both fonts are embedded in it. Both have the SIL Open Font License, which allows that.

## Broken files
The app must handle each of these safely, and carry on working. The specs and the issues for uploading say which ones it refuses.

| File | What is wrong | Source | Licence |
|---|---|---|---|
| `broken/png-named.pdf` | Wrong extension: it is a PNG image | Copy of `prelude-in-c-1.png` | Apache-2.0 |
| `broken/truncated.musicxml` | The second half is missing | Cut from `prelude-in-c.musicxml` | Apache-2.0 |
| `broken/truncated.pdf` | The second half is missing | Cut from `prelude-in-c.pdf` | Apache-2.0 |
| `broken/truncated.gp` | The second half is missing | Cut from `kitchen-table-blues.gp` | Apache-2.0 |
| `broken/truncated.jpg` | The second half is missing | Cut from `prelude-in-c-2.jpg` | Apache-2.0 |
| `broken/zip-bomb.mxl` | **Don't unpack it.** 0.5 MB that becomes 512 MB: a real score, followed by spaces | Made from `canon-in-d.musicxml` | Apache-2.0 |

### Oversized
A file over the upload limit is too big to keep in Git, so make it when you need it. The size is in megabytes, and is 200 if you leave it out.

```
pnpm fixtures:oversized 200
```

This writes `broken/oversized.pdf`, which Git ignores. It is a PDF that opens normally, so its size is the only reason to refuse it. In a test, call `writeOversizedPdf` from `tools/fixtures/oversized.ts`.

## Adding a file
Add it to a table with its source and licence. The composer being out of copyright isn't enough, because a transcription has its own licence. `CLAUDE.md` lists the licences that are allowed. The test accepts only Apache-2.0 until something here needs another.
