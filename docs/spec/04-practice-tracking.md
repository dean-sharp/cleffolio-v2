# Practice Tracking

Status: Agreed (Round 4 closed 2026-12-28; books and month navigation agreed 2026-12-29)
Last updated: 2026-12-29

## Stages
These M numbers are stages of practice tracking only. They are not the project milestones M0 to M6 in `docs/plan/task-breakdown.md`, where all of this is milestone M4.

| Stage | Scope | Release |
|---|---|---|
| M1 | Log a session by hand: date, duration, pieces, notes | v1 |
| M1b | Books: log practice against printed music, straight after M1 | v1 |
| M2 | Practice timer started from the viewer | v1 |
| M3 | History and statistics | v1 |
| M4 | Goals and streaks | Later |
| M5 | Audio recordings attached to a session | Later |

## Entities

### PracticeSession
Owned by one user: start date/time, total duration, notes.

### PracticeEntry
One or more per session.
- pieceId (nullable) and editionId (nullable)
- pieceTitle, pieceComposer: copied when the entry is saved, so history survives deletion
- bookId (nullable), pages (optional text, such as "14" or "22–25"), and bookTitle, copied when the entry is saved
- activity: used when no piece or book is attached (scales, sight-reading, technique, other)
- duration, notes
- selfRating (optional): 1 to 5, shown and entered as stars
- section (optional), such as "bars 1–16"

### PieceStatus
Personal, one per user and piece: `want-to-learn` | `learning` | `polishing` | `repertoire`, or none.
- Can be set on any piece the user can see, including shared and household pieces, and on pieces in the user's books.
- Never visible to the piece's owner through the piece itself.
- Available as a filter in search and saved searches.

### PracticeShare
(ownerUserId, viewerUserId, includeNotes, includeRatings). Opt-in, read-only, and revocable by the owner. The owner chooses whether notes and ratings are included.

## Books
**Need:** track practice on music that isn't stored in Cleffolio, such as printed books, workbooks and a teacher's lesson sheets, by book and page number.

### Book
- title
- author, publisher or teacher (one free-text field, optional)
- instrument and level (optional, from the managed lists)
- notes
- personal to the user who added it; never shared, and not visible to admins

### Pieces in a book
A piece in a book is an ordinary Piece with a bookId and pages, and no editions. See `01-domain-model.md` for the rules.

Why reuse Piece instead of adding a separate type:
- status, tags, time per piece and neglected repertoire all work without extra code
- if the user later uploads a score, it's added as an edition and the practice history stays with it

### Where they appear
- In their book, in practice history and in statistics.
- Not in My Library or its search. The library is for uploaded music.

### Logging
"What did you practise?" offers three choices:
- **Library:** a stored piece
- **Book:** pick a book, enter pages, and optionally a section and a piece or exercise name. Naming the piece is optional, so a page can be logged on its own.
- **Other:** scales, sight-reading, technique

A new piece name typed here is added to the book.

### Deleting
Deleting a book also deletes its pieces that have no uploaded score. Pieces with one stay in the library and lose the book link. Practice history is kept, using the copied titles. The confirmation says all of this.

## Statistics (stage M3)
- Time per day and per week
- Time per piece, and per book
- Calendar by month, with weekly totals. The user can step back and forward a month, or pick any month and year from a list showing each month's total. Months in the future are disabled.
- Neglected pieces: `repertoire` pieces not practised for 30 days by default. Each user can change the number of days.

## Rules
- Practice data is private by default. Only the owner, and users they share it with, can see it. Admins can't.
- If a piece is deleted, or access to it is lost, its practice entries stay with the copied title and composer. Totals don't change.
- Deleting a user deletes their practice data and books.
- A viewer of shared practice history sees piece and book titles, but gains no access to the pieces or books themselves.
