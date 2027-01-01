# UI Design

Status: Agreed 2026-12-29
Last updated: 2027-01-01

The mockups are the images in `docs/design/`.

Every screen exists in light and dark: 226 images in all. PNG copies are in `docs/design/`, as `<device>/<light|dark>/<screen>.png`. People, times and other data in them are made up.

## Direction
Calm and paper-like, so the music stands out, with two parts taken from the media-library option: the "Carry on practising" banner and the full-screen score with floating controls.

## Devices, in priority order
| Device | Mockup size | Navigation |
|---|---|---|
| Tablet, landscape, on a piano stand (main use) | 1280 × 800 | Side menu |
| Tablet, portrait | 800 × 1280 | Bottom menu |
| Desktop | Follows landscape | Side menu |
| Phone (Pixel 8 Pro) | 448 × 998 | Bottom menu |

The bottom menu has Library, Household, Practice and More. More holds saved searches, books, settings, admin and sign out.

The side menu has no More item, with one exception: if the More page is open in landscape, usually because a tablet was turned, More shows in the side menu, selected, until the user leaves that page.

The phone is mainly for browsing the library, recording practice and viewing history. Its main button is "Start timer", with "Open score" second.

## Rules
- Light and dark themes. The theme follows the device by default; users can choose light or dark. Scores and thumbnails stay black on white in both.
- Player controls stay visible while playing. The score area ends above them, so they never cover the music. An open Instruments panel may cover part of the score, but not the bar being played.
- Tapping a piece in the library opens the score. Its menu opens details.
- Mute/solo and the tab/notation switch sit behind one "Instruments" button in the player, shown only when the piece needs it.
- Dialogs are centred on tablets and slide up from the bottom on the phone.
- Dialog buttons on the phone sit side by side when they fit. When they don't, they are listed one below the other at full width, so words aren't squeezed or split. In a window under 600 px wide, three or more are always listed. The button that changes nothing comes first (left or top), and the main or delete button last.
- Password forms show each requirement and whether it is met. The save button works only when all are.
- Deleting an instrument or difficulty level that is in use explains, before anything changes, how many items use it and what people will see now, for new music and when editing. Its button says "Retire", not "Delete", because nothing is erased.
- Touch targets are at least 44 px. The arrange-pages arrows are drawn 36 px wide and need widening where there is room.
- Colour is never the only signal: status, selection and errors also use words or weight.

## Reading size
The maintainer finds the landscape size comfortable. The number of bars depends on the music; for the Moonlight Sonata:

| Device | Bars on screen | Music size |
|---|---|---|
| Tablet landscape | 15 | Reference |
| Tablet portrait | 14 | About the same |
| Phone | 7 | About 15% smaller |

MusicXML and Guitar Pro scores are laid out again for each width, never just scaled down. PDF and image pages can only be scaled: an A4 page is about 456 px wide in landscape two-page view and 784 px in portrait, so PDFs read much larger in portrait.

## Screens
All are drawn for all three devices unless noted.

| Area | Screens |
|---|---|
| Library | Grid, list, filter and save a search, household library, More menu (portrait and phone only) |
| Scores | Player, player with tab and instruments, PDF and image viewer |
| Pieces | Details, edit, arrange pages, share, delete, upload and review |
| Practice | History, choose a month, timer, save practice, what did you practise, share history |
| Books | Books, a book, add a book |
| Getting in | Sign in, first-run setup, waiting for approval, settings, change email, change password |
| Admin | Users, manage a user, add a user, instruments, difficulty levels, deleting either when in use, backups, settings |

Details worth noticing in the drawings:
- A new share shows as a dismissible strip at the top of the library.
- In admin settings, only the upload size and the page limit can be changed. Sign-in and mail server settings are read-only. The page limit isn't drawn.
- Sign-in has a "Keep me signed in" box, ticked by default. It isn't drawn.
- Names of people are display names. The admin screens also show the username, and deleting a user means typing it. Changing your display name in settings isn't drawn.
- The backups screen says that music files aren't included and that a backup holds everyone's titles.
- Retired instruments are listed below the others, with "Bring back". Difficulty levels work the same way.

Differences from the drawings:
- Settings has no "Unlink". A provider account shows which provider it uses, with no email or password change.
- Upload and edit have a "Type" field, which isn't drawn.
- Upload review shows a format icon, not a thumbnail.
- A missing composer is a hint, not something that must be fixed.
- Composers are shown in full, though some drawings show only the surname.

Not drawn: adding a piece to a book (same form as "What did you practise?"), small confirmations, and error, empty and loading states. Each task that builds a screen must cover those states.

## Tokens
| Role | Light | Dark |
|---|---|---|
| Background | `#f3f2ed` | `#1c1f23` |
| Menu and quiet panels | `#eae8e1` | `#16181b` |
| Text | `#22262c` | `#e9e7e0` |
| Secondary text | `#5b6068` | `#a4a69f` |
| Lines | `#d0cdc2` | `#3b3f45` |
| Accent | `#2f4d73` | `#a9c1de` |
| Text on accent | `#ffffff` | `#16202c` |
| Selected | `#dcdfe2` | `#2e343b` |
| Banner | `#dfe4ea` | `#272d35` |
| Form field | `#fbfaf7` | `#23272c` |
| Player bars | `#f1efe8` | `#23272c` |
| Second chart colour | `#8ea3bb` | `#6d87a5` |
| Delete | `#9c2f24` | `#f0a297` |
| Needs attention, form errors | `#8a3b12` | `#f0b184` |
| Calendar, under 30 min | `#c3cedb` | `#33404f` |
| Calendar, 30 to 39 min | `#56728f` | `#7894b3` |
| Calendar, 40 min or more | `#2f4d73` | `#b9d0ea` |

On the score itself, in both themes: cursor `#2f4d73`, current bar the same colour at 14%.
Behind dialogs, in both themes: `rgba(18,20,24,.55)`.
Book covers, in both themes: `#2f4d73`, `#7a4a3a`, `#4c6650`, with white lettering.

Some landscape light mockups use `#d6d3c9` or `#c9c6bb` for lines. The table is correct.

Type: Newsreader for titles and large figures, Inter for everything else. Both are bundled with the app, not loaded from Google, so it works without internet access.

## For the viewer work
At narrow widths Verovio let a long tempo marking run off the right edge of the page instead of wrapping it ("Adagio sostenuto Si deve suonare tutto questo pezzo…"). The narrow player mockups leave out the second part of that marking. The viewer needs a fix, and a test with this piece at phone width.

## Wording
- Wording comes from the messages file, never typed into a screen (see `05-architecture.md` 11).
- Leave room for it to grow: other languages are often a third longer than English. Text wraps rather than being cut off, and buttons and menus don't have a fixed width that only fits the English.
- Don't put words in images or icons.
