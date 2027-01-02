# Domain Model

Status: Agreed (Round 1 closed 2026-11-12; books and retiring list items added 2026-12-29; field limits added 2026-12-30)
Last updated: 2027-01-02

## Entities

### User
- Either a password or an OIDC identity, never both. See `02-web-functional.md` 6
- displayName: the name other people see. Not unique. Starts as the name from the OIDC provider, or the username
- username (unique ignoring case), email (optional, unique ignoring case)
- Role: `admin` | `user`
- Status: `active` | `pending` | `disabled`

### Piece
A musical work, such as a score or a song. Owned by exactly one user.
- title, description
- composer (free text, with autocomplete from values already used on pieces this user can see, so it never reveals other people's uploads). Shown in full, sorted by surname: the part before the first comma, or else the last word
- style/genre (free text, with autocomplete in the same way)
- source/book (free text)
- bookId, pages (optional): set when the piece is in one of the user's printed books. See Book.
- primaryEditionId (used for the thumbnail and default view; empty when there are no editions)
- inHousehold (bool): when set by the owner, every user can see the piece read-only
- timestamps

A piece has at least one edition, or a book, or both. A piece with no editions is called a **book piece** below.

### Edition
A version of a piece in one format: an original PDF, an easy arrangement, a MusicXML transcription, a GP tab, and so on.
- name (e.g. "Original", "Easy piano arrangement")
- format: `pdf` | `images` | `musicxml` | `guitarpro`
- kind: `score` | `part` | `tab` | `lead-sheet`, shown as "Type". Starts as `tab` for Guitar Pro and `score` for other formats, and can be changed
- arranger (free text, with autocomplete in the same way)
- instruments (many-to-many with Instrument)
- key: one of a fixed list of 15 major and 15 minor keys. Modes are left empty
- time signature: two numbers, such as `7/8`, with common ones suggested. The top is 1 to 32; the bottom is 1, 2, 4, 8, 16 or 32
- difficulty (reference to DifficultyLevel)

### File
A physical file belonging to an edition.
- `images` editions: one or more files, ordered by page number
- every other format: exactly one file
- stores path, MIME type, size, hash (for integrity only, not deduplication), page order

### Upload
A file that has been uploaded and checked, but not yet saved as part of a piece. Belongs to one user. Removed when saved or discarded, and after 24 hours.

### Thumbnail
Derived from the primary edition's first page. Cached, and regenerated when missing. See `03-viewer-playback.md`.

### LastOpened
When a user last opened a piece's score. One per user and piece, visible only to that user.

### Book
Printed music or training material that isn't stored in Cleffolio. Personal to one user and never shared. Defined in `04-practice-tracking.md`.

### Tag
Personal to each user; never visible to other users.
- PieceTag(userId, pieceId, tagId)
- A user can tag any piece they can see: their own, pieces shared with them, and household pieces. The owner never sees those tags.

### Instrument
Global managed list, maintained by admins. Seeded with: piano, keyboard, organ, guitar, bass guitar, ukulele, voice, violin, viola, cello, double bass, harp, flute, piccolo, oboe, cor anglais, clarinet, bassoon, saxophone, recorder, French horn, trumpet, trombone, euphonium, tuba, timpani, percussion and drum kit.
- name (unique ignoring case), retiredAt (empty while in use)

### DifficultyLevel
Global ordered list, maintained by admins. Seeded with ABRSM grades (Initial, Grades 1–8).
- name (unique ignoring case), sort order, retiredAt (empty while in use)

### SavedSearch
Owned by a user. Holds a structured filter over any metadata (tags, composer, instruments, style, key, difficulty, format, ownership, shared/household, personal piece status and so on), stored as JSON.

### Share
(pieceId, recipientUserId). Read-only for the recipient. Shared pieces don't count towards the recipient's storage usage. Instead, the recipient's stats show how many pieces are shared with them.

### Practice
PracticeSession, PracticeEntry, PieceStatus and PracticeShare are defined in `04-practice-tracking.md`.

## Rules
- Access to a piece: the owner has full control. Share recipients and, for household pieces, all users have read-only access (view, play, print, download, personal tags).
- Only the owner can set or clear the household flag on a piece.
- The library is for uploaded music. Book pieces never appear in My Library, its search, saved searches or the Household Library, and can't be shared. They aren't counted in admin usage stats.
- Adding an edition to a book piece puts it in My Library. It keeps its book, status, tags and practice history.
- Deleting the last edition of a piece that is in a book returns it to being a book piece. If it isn't in a book, the user must delete the piece instead.
- Admins see per-user and global counts and sizes, never titles or content.
- Deletion is immediate and permanent in v1. It physically removes the piece's editions, files and thumbnails, and removes its shares, piece statuses, last-opened records and other users' tags on it. Practice entries are kept with a copied title and composer. The UI must state clearly that files will be removed and the action is irreversible, and require confirmation.
- No deduplication: identical files uploaded twice are two independent files.
- Files are added only by manual upload (web in v1, mobile later).

### Deleting an instrument or difficulty level
- **Not used anywhere:** it is deleted, after a simple confirmation.
- **Used by any edition or book:** it is **retired** instead.
  - Everything that uses it keeps showing its name exactly as before.
  - It can't be chosen for anything new, in any form.
  - Someone editing an edition or book that has it can keep it or change it. Once changed, it can't be chosen again.
  - Filters and saved searches still find it, and offer it while something the user can see uses it.
  - A retired difficulty level keeps its place in the order, so searches such as "Grade 5 and under" still work.
- Before retiring, the admin sees how many editions and books use it, across all users, and how it will look to people: now, for new music, and when editing. Counts only, never titles or owners.
- Usage is checked again when the admin confirms. If the counts have changed, the warning is shown again.
- Retired items are listed separately in the admin screen, and can be brought back.
- Adding an item with the same name as a retired one brings the old one back.
- When nothing uses a retired item any more, the admin can delete it for good.

## Field limits
Every text field has one limit, used by both the API and the forms. They are defined once in the code, in `packages/contracts`.

| Field | Limit |
|---|---|
| Username | 3 to 32 characters: letters a to z, numbers, `.`, `_`, `-`. Upper and lower case are treated as the same |
| Display name | 1 to 50 |
| Email | Valid address, up to 254 |
| Title of a piece or book | 1 to 200 |
| Composer, arranger, source, author or teacher | Up to 200 |
| Edition name | 1 to 100 |
| Style, activity, section | Up to 100 |
| Tag, instrument and difficulty level names | 1 to 50 |
| Saved search name | 1 to 100 |
| Search text | Up to 200 |
| Pages, such as "22–25" | Up to 50 |
| Description and notes | Up to 5,000 |
| Practice duration | 1 minute to 24 hours |
| Star rating | Whole number, 1 to 5 |

- Spaces at each end are removed before the length is checked, so a title of only spaces is refused.
- An optional field left empty is treated as not set.
- Single-line fields refuse line breaks and control characters. Descriptions and notes allow line breaks and tabs, but no other control characters.
- Accented letters, non-Latin scripts and musical symbols such as ♭ and ♯ are accepted everywhere except usernames.
- Text that is too long is refused with a message naming the limit, never cut off silently.
- Titles, composers and other details read from an uploaded file are the exception: they are shortened to fit, so a long one never blocks an upload.
- Password rules are in `02-web-functional.md`.

## Storage layout
App-managed storage is keyed by immutable IDs, so renaming a piece or composer never moves files:

```
/data/library/<pieceId>/<editionId>/<fileId>.<ext>
/data/uploads/   files waiting to be saved
/data/cache/        thumbnails and other derived files
/data/backups/      database backups
/data/db/           SQLite database
```

## Deferred
- Import-folder scanning and bulk import (removed from v1)
- Trash with a retention period
- A catalogue of offline music
