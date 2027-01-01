# Logo

An open book with a forte sign on each page: together they make the "ff" in the middle of the name. The icon has the same colours in the light and dark themes; only the name beside it changes.

| File | Use |
|---|---|
| `icon.svg` | The icon, at 40 px or larger |
| `icon-small.svg` | The icon from 24 to 39 px: larger, bolder letters |
| `icon-tiny.svg` | The icon below 24 px: the book without letters |
| `lockup-light.svg`, `lockup-dark.svg` | Icon and name, named after the theme they are shown on |
| `wordmark-light.svg`, `wordmark-dark.svg` | The name alone |
| `android/` | Foreground, background and single-colour layers for the Android app's adaptive icon, 1024 px |

The web app's favicon, home-screen icons and manifest are in `apps/web/public/`. Browsers ask for `favicon.ico` by themselves, so nothing links to it.

## Colours
| Part | Light theme | Dark theme |
|---|---|---|
| Icon background and its letters | `#2f4d73` | Same |
| Left page | `#f3f2ed` | Same |
| Right page | `#a9c1de` | Same |
| Name | `#22262c` | `#e9e7e0` |
| "ff" in the name | `#2f4d73` | `#a9c1de` |

## Fonts
The signs are redrawn from Bravura, with smoother curves, and the name is set in Newsreader Medium. Both have the SIL Open Font License. The letters are drawn as shapes, so neither font is needed to show the logo.
