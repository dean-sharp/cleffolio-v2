# Score viewer

Draws MusicXML with Verovio and Guitar Pro files with alphaTab, plays both with alphaTab's synthesiser, and moves a cursor with the sound.

```ts
const viewer = createScoreViewer(element, { soundFontUrl, musicFontUrl });
const error = await viewer.load({ format: 'musicxml', data });
if (!error) await viewer.play();
```

`ScoreViewer` in `src/viewer.ts` is the whole interface. Clicking a bar plays from it.

`load` returns an error rather than throwing. An app shows its own message for the error's `code`. The `message` that comes with it is for developers. If another `load` replaces it first, it returns nothing. With `notes_disagree`, `cannot_play` and `sounds_unavailable`, the score is still shown. If a loaded score later can't be drawn at a new width, it is taken away and `state.error` says so. Sounds that failed to download are fetched again on the next `load`.

An app that uses this package needs the `alphaTab` plugin from `@coderline/alphatab-vite` in its Vite config, as in `vite.config.ts` here. Without it, alphaTab's audio code is missing from the production build.

While it plays, the viewer scrolls the page to keep the row in view. If an app has a bar fixed to the top of the page, it must set `scroll-padding-top` on whatever scrolls, so that rows stop below it. The demo does this.

## Try it
`pnpm --filter @cleffolio/score-viewer demo`, then open http://localhost:5174. The first load takes several seconds. It can also open a file of your own.

## How the cursor works
1. alphaTab works out the order the bars are played in, with repeats written out.
2. Each engine's adapter says where it drew every bar and note, and when alphaTab plays it (`ScoreLayout`).
3. `Player` knows which moment of the music is being heard.
4. On every frame, the viewer puts the cursor at the place for that moment.

The engines play grace notes differently. Verovio only says where notes are drawn, and their times come from alphaTab, which makes the sound (`BarTimes`). If a full note is played at the same moment as a grace note, the cursor is on the full note.

The two engines are matched by bar number, so a score they count differently is refused (`bars_disagree`) rather than played with a wrong cursor. One with a note drawn where none is played stays on the page to be read, but can't be played (`notes_disagree`).

MusicXML files can leave out the `<tuplet>` markers on triplets. Verovio would then give those notes their full length, so the missing markers are added before it reads the file. This isn't done for compressed `.mxl` files, which can't be played if it matters.

## Why the cursor ran ahead in the spike
alphaTab's own cursor starts one animation for each beat and doesn't correct it until the next beat. If the first animation starts before the sound does, the cursor is ahead until then. Two things start it early:

- **The browser doesn't know the delay of the speakers yet.** alphaTab holds its position back by the delay the browser reports (`AudioContext.outputLatency`). Just after the audio device starts, Chromium can report 0. The first positions are then too early by the whole delay, which can be large with Bluetooth.
- **Play is pressed before the instrument sounds have loaded.** alphaTab starts its cursor while there is still nothing to hear.

Both were reproduced with alphaTab 1.10.0 by recording the sound in headless Chromium. With a delay of 150 ms that was reported 400 ms late, the cursor was about 70 ms ahead at the second note. With the sounds loading late, it was about 50 ms ahead. The spike's page isn't in this repository, so which of the two the maintainer saw isn't known.

What this package does instead:

- It can't play until the sounds are loaded.
- The first time, it starts the audio device and waits up to half a second for a real delay before it plays.
- The cursor stays still until the player reports that sound has been heard, and its place is worked out again on every frame.

### After a tempo change
alphaTab prepares up to half a second of sound in advance. After a tempo change it still plays that sound at the old tempo, but counts it at the new one, so its position stays wrong until the next seek. `Player.setSpeed` seeks to the current place, which throws the prepared sound away.

These workarounds depend on how alphaTab 1.10.0 behaves, so its version is pinned. Run the end-to-end tests when changing it.

## How the timing is tested
`e2e/score-viewer.spec.ts` records the samples on their way to the speakers, finds the start of each note in them, and compares that with where the cursor is on the page. It doesn't ask this package about either. It runs in Chromium without real speakers, so it trusts what the browser says about their delay.

## Long tempo markings
Verovio and alphaTab both let a long marking run off a narrow page. For Verovio, line breaks are added to the score, so it makes room for the extra lines. alphaTab can't do that, so the marking moves left and then shrinks if it must.

## Music and sounds
| File | Source | Licence |
|---|---|---|
| `demo/pieces/moonlight-opening.musicxml` | Beethoven, Op. 27 No. 2, bars 1 to 9. Transcribed for Cleffolio | Apache-2.0 |
| `demo/pieces/evening-walk.musicxml` | Written for Cleffolio | Apache-2.0 |
| `demo/pieces/ode-to-joy.gp` | Beethoven, Op. 125, melody. Arranged for Cleffolio | Apache-2.0 |
| `e2e/music/timing.musicxml`, `e2e/music/timing.gp`, `e2e/music/grace-notes.musicxml`, `e2e/music/unmarked-triplets.musicxml` | Written for Cleffolio | Apache-2.0 |

The demo uses the `sonivox.sf3` sounds that come with alphaTab, which are Apache-2.0. alphaTab 2.0 will drop them. Its newer `default.sf3` has its own licence, which isn't on the list in `CLAUDE.md`.

alphaTab puts its logo on the scores it draws, and its authors require it to stay visible.
