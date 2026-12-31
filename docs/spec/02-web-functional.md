# Web Functional Spec

Status: Agreed (Round 2 closed 2026-12-28; email and password rules added 2026-12-29)
Last updated: 2026-12-31

Viewers, playback, printing and thumbnails are in `03-viewer-playback.md`. Practice tracking is in `04-practice-tracking.md`. Screens are in `06-ui-design.md`.

## 1. Library

### Sections
- **My Library**: the user's own uploaded pieces together with pieces shared with them. Shared pieces carry a visible marker (icon/badge) and show the owner's display name.
- **Household Library**: a separate section listing every piece flagged as household, by any user.
- Pieces that exist only in a user's printed books don't appear in either (see `01-domain-model.md`).

### Views
- Thumbnail grid (default) or list.
- The choice is saved per user as a preference and can be changed in settings.

### Sorting
Title, composer, date added, last opened. Ascending or descending.

"Last opened" is when this user last opened the piece's score. It is personal and nobody else sees it. A piece never opened sorts as the oldest.

### Filtering and search
- Search covers metadata only in v1: title, description, composer, arranger, style, source, instruments, key, difficulty, format, tags, personal piece status.
- No search inside file contents in v1.
- Within a filter, choosing several instruments matches any of them, and choosing several tags matches only pieces with all of them. Different filters combine, so a piece must match each one.
- Any filter combination can be saved as a saved search. Saved searches appear in the navigation.

## 2. Upload
1. The user drops or selects one or more files.
2. If more than one file is selected, the app asks how to treat them:
   - each file is a separate piece, or
   - all files are pages of one image edition (images only; the user can reorder pages), or
   - the files are separate editions of one piece.
3. The app pre-fills metadata: title from the filename, and title, composer and instruments from MusicXML and Guitar Pro files where present.
4. The user reviews, edits and saves.

Rules:
- Accepted types: PDF, PNG/JPEG/WebP images, MusicXML (.musicxml, .mxl, .xml), Guitar Pro (.gp3, .gp4, .gp5, .gpx, .gp).
- A maximum size per file applies, 100 MB by default, set by the admin.
- A maximum number of pages in one image edition applies, 200 by default, set by the admin.
- Files are validated by content, not just extension.

## 3. Editing
The owner can:
- edit piece and edition metadata
- add, remove and replace editions
- reorder, add and remove pages in an image edition
- change the primary edition
- set or clear the household flag
- manage shares
- delete the piece

No bulk editing in v1.

## 4. Deleting a piece
Immediate and permanent. The confirmation dialog states that all files will be removed from disk and that the action can't be undone. It also states how many users the piece is shared with, where relevant. Practice history is kept (see `04-practice-tracking.md`).

## 5. Sharing
- The owner can share a piece with one or more users in a single action, and can revoke any share.
- Recipients can view, play, print, download and add personal tags. They can't edit or re-share.
- Recipients see a notice at the top of the library when a piece is shared with them, until they open or dismiss it.
- Email notification is optional and only available when SMTP is configured and the user has an email address.

## 6. Accounts and authentication

### First-run setup
When no users exist, the app shows a setup step. The first account, whether created with a local password or by OIDC login, becomes an admin.

### Creating accounts
- Admins create local accounts (username, optional email, and temporary password).
- First sign-in through OIDC creates an account:
  - if the email address or domain is on the configured allowlist, the account is active straight away
  - otherwise it is `pending`, with no access until an admin approves it
- Allowlist matching uses only the email address the provider reports as verified, never the address in a user's profile.
- No open self-registration with local passwords.
- A pending user can only see their own status and sign out. An admin approves them, or declines them, which deletes the pending account.
- A new OIDC account gets a username made from the provider's details, with a number added if it's taken. Its display name is the provider's name for the person, or the username if there is none or it doesn't fit the limit.

### Signing in
- With a username and password, or through a linked OIDC identity. An email address is never a sign-in name, and changing it doesn't affect signing in.
- A wrong password, an unknown username and a disabled account get the same answer.

### Sessions
- The sign-in screen has "Keep me signed in", ticked by default. It applies to both ways of signing in. Setup signs the first admin in with it on.
- Ticked: the session ends after 30 days without use.
- Unticked: the session ends when the browser closes, and at the latest 12 hours after sign-in.
- The session cookie is only sent over HTTPS. The `ALLOW_HTTP` setting, off by default, allows plain HTTP on a trusted network. The basic example Docker setup turns it on, so it works before HTTPS is set up.

### Failed sign-ins
- 5 failures for one username from one address within 15 minutes block that pair for 15 minutes.
- 20 failures from one address within 15 minutes block that address for 15 minutes.
- No account is ever locked for everyone. Unknown usernames are treated the same as real ones.
- Wrong current passwords, when changing email or password, count too.
- The counts are held in memory, so a restart clears them.
- Behind a reverse proxy, `TRUST_PROXY` must be set, or everyone shares the proxy's address.

### Email addresses
- Optional for local accounts. OIDC accounts start with the provider's address, if the provider reports it as verified.
- Unique across all accounts, ignoring upper and lower case. The database enforces this, not just the form.
- Users can change their own email in settings, to any address no other account uses. If it's taken, the form says so.
- Changing it needs the current password. A user with no password signs in through their provider again instead. They do the same to set a first password.
- When SMTP is configured, the new address takes effect only after the user follows a link sent to it, and the old address is told about the change.
- If someone signs in through OIDC for the first time with an address another account already uses, the accounts are **not** joined automatically, because that could hand over someone's account. The app asks them to sign in to the existing account and link the provider in settings.

### Passwords
- At least 12 characters, with at least one capital letter, one small letter, one number and one symbol.
- Up to 128 characters. Spaces are allowed and count as symbols.
- The same rule applies everywhere a password is set: setup, change password, temporary passwords and the recovery script.
- The form shows which requirements are met as the user types.
- Users can change their own password, which needs the current one and signs out their other sessions. The new password can't be the same as the current one.
- Without SMTP, an admin resets a user's password by setting a temporary one, which ends their sessions. The user must change it at next login.
- A temporary password expires after 7 days. This includes one set by the recovery script.
- Admin lock-out recovery: a command-line script inside the container resets an admin account's password, or promotes a user to admin. It is run with `docker exec` and documented in the README.

### OIDC
- Generic OpenID Connect: any compliant provider, such as Authentik, Keycloak or Google.
- Google is supported through the same generic mechanism, with documented setup steps.
- v1 supports one provider at a time.
- A user can have a local password, an OIDC identity, or both. The last way of signing in can't be removed.
- Linking or unlinking a provider needs the current password, so nobody can add their own to an account left signed in.

## 7. Administration
- **Users**: create, approve, disable, delete, change role, reset password.
- **Deleting a user** permanently removes all their pieces and files, their shares, tags, saved searches, books and practice data. A strong warning shows the number of pieces and the total size, and requires typed confirmation. The last remaining active admin can't be deleted, disabled or demoted. Admins can't delete their own account, and users can't delete theirs: an admin does it.
- **Usage stats**: per user and global — number of pieces, total file size, and number of pieces shared with each user. No titles or content.
- **Instruments**: manage the list. Items in use are retired, not deleted (see `01-domain-model.md`).
- **Difficulty levels**: manage and order the list. Items in use are retired in the same way.
- **Settings**: maximum upload size and maximum pages in an image edition can be changed. OIDC and mail server settings come from the server's configuration and are shown read-only. Backup settings are in the architecture spec.
- No storage quotas in v1.

## 8. User settings
- Display name
- Theme: match the device (default), light or dark
- Library view preference (grid or list)
- Default sort
- Change email and password; linked OIDC identities
- Email me when someone shares a piece (when SMTP is configured)
- Manage personal tags (rename, merge, delete)
- Manage saved searches
- Days before repertoire counts as neglected
- Manage who can see their practice history
