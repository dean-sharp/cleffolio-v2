# Spike 01: Rendering, Playback and Thumbnails

Date: 2026-12-28
Status: Complete. The maintainer reviewed the test page and the recommendation was accepted (D-054)

## Tested
- alphaTab 1.10.0 (MPL-2.0), released the same day as this test
- Verovio 6.5.0 (LGPL-3.0)
- Node 22 on Ubuntu 24.04, and headless Chrome

| Test piece | Format | Source |
|---|---|---|
| Moonlight Sonata, 1st movement (69 bars, piano) | MusicXML | MuseTrainer library, which describes itself as public domain. Transcribed on MuseScore; no licence recorded in the file. |
| Canon in D, opening (14 bars, 3 violins and cello) | MusicXML | Written for this spike from Pachelbel's original |
| Ode to Joy (8 bars, guitar and bass) | Guitar Pro 7 | Written for this spike |

Check the Moonlight transcription's licence before committing it to the public repo as a fixture.

## Findings
1. **Piano notation: alphaTab is not good enough.** Beamed groups that cross between the hands are split at the staff. In the Moonlight this affects most bars from bar 5, breaking triplets into fragments. Verovio joins them correctly.
2. **Tabs: alphaTab works well.** The Guitar Pro file rendered with notation and tab, and switching to tab only works.
3. **Playback: alphaTab ran for all three files.** Play, cursor and start-from-bar worked in automated tests, and it produced sound. Tempo, metronome, count-in and mute/solo are wired up but need checking by ear.
4. **The two engines agree on timing.** Bar start positions matched for every bar in three scores (69, 14 and 102 bars). alphaTab's audio could therefore drive a cursor on a Verovio score. The combination itself hasn't been built.
5. **Thumbnails can be made on the server for every format.** alphaTab renders to SVG in plain Node with no browser, and `sharp` converts it to PNG (about 60–360 ms per score). The Bravura music font must be installed in the image, otherwise symbols come out as garbage. `pdftoppm` handled PDF pages in about 0.05 s.
6. **A4 printing works** from the browser. alphaTab's Moonlight took 8 pages at the test scale; Verovio laid it out in 4 at its own scale.
7. **Loudness varies widely.** The Moonlight opens at about -40 dBFS because it's marked *pp*. Playback needs a volume control and per-piece levelling.
8. **Asset size:** the default soundfont is 4.3 MB. It should be cached by the browser.

## Not tested
- Debian slim container (tested on Ubuntu)
- MusicXML guitar tab, older Guitar Pro files (`.gp5`), scanned PDFs
- Mobile and React Native

## Recommendation
- **Verovio** renders MusicXML notation, including its thumbnails and print pages.
- **alphaTab** renders Guitar Pro files and tabs.
- **alphaTab's synthesiser** plays everything, driving the cursor in both.
- Put both behind one `ScoreViewer` interface so the rest of the app doesn't know which engine is in use.

The cost is two engines to maintain, plus a custom cursor for Verovio. The main remaining risk is that cursor, so it should be the first viewer task.
