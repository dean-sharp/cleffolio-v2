# Domain Model

Status: Agreed (Round 1 closed 2026-11-12; books and retiring list items added 2026-12-29)
Last updated: 2026-12-30

## Entities

### User
- Local credentials and/or linked OIDC identities
- username (unique ignoring case), email (optional, unique ignoring case)
- Role: `admin` | `user`
- Status: `active` | `pending` | `disabled`

### Piece
A musical work, such as a score or a song. Owned by exactly one user.
- title, description
- composer (free text, with autocomplete from values already used)
- style/genre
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
- kind: `score` | `part` | `tab` | `lead-sheet`
- arranger (free text with autocomplete)
- instruments (many-to-many with Instrument)
- key, time signature
- difficulty (reference to DifficultyLevel)

### File
A physical file belonging to an edition.
- `images` editions: one or more files, ordered by page number
- every other format: exactly one file
- stores path, MIME type, size, hash (for integrity only, not deduplication), page order

### Thumbnail
Derived from the primary edition's first page. Cached, and regenerated when missing. See `03-viewer-playback.md`.

### Book
Printed music or training material that isn't stored in Cleffolio. Personal to one user and never shared. Defined in `04-practice-tracking.md`.

### Tag
Personal to each user; never visible to other users.
- PieceTag(userId, pieceId, tagId)
- A user can tag any piece they can see: their own, pieces shared with them, and household pieces. The owner never sees those tags.

### Instrument
Global managed list, maintained by admins. Seeded with common instruments: piano, guitar and the common orchestral instruments.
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
- Deletion is immediate and permanent in v1. It physically removes the piece's editions, files and thumbnails, and removes its shares, piece statuses and other users' tags on it. Practice entries are kept with a copied title and composer. The UI must state clearly that files will be removed and the action is irreversible, and require confirmation.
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

## Storage layout
App-managed storage is keyed by immutable IDs, so renaming a piece or composer never moves files:

```
/data/library/<pieceId>/<editionId>/<fileId>.<ext>
/data/cache/        thumbnails and other derived files
/data/backups/      database backups
/data/db/           SQLite database
```

## Deferred
- Import-folder scanning and bulk import (removed from v1)
- Trash with a retention period
- A catalogue of offline music
