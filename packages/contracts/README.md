# API contracts

The shape of every API request and response. Each route is defined once here, with [Zod](https://zod.dev), and that definition gives:
- **validation** of requests, and of responses before they are sent
- the **TypeScript types**, in the API and in the apps
- the **OpenAPI** document

`src/example.ts` is the pattern to copy. `src/example.test.ts` runs it in a real Fastify server.

## Conventions
| Thing | Use | On the wire |
|---|---|---|
| ID | `id` | Lower-case UUID, from `crypto.randomUUID()` |
| Moment in time | `timestamp` | UTC, as `toISOString()` writes it: `2026-12-29T10:00:00.000Z` |
| Day | `calendarDate` | `2026-12-29` |
| List request | `listQuery(sortFields, defaults)` | `?limit=50&offset=0&sort=title&order=asc`. `limit` is 1 to 100 |
| List response | `page(item)` | `{ "items": [], "total": 0 }` |
| Error | `errorResponse(code)` | `{ "code": "email_taken", "message": "…" }` |

- `total` and `items` only ever count and contain what this user may see.
- Break ties in every sort by ID. Otherwise an item can appear on two pages, or on none.
- A client should ignore fields it doesn't know, and treat an unknown error code by its HTTP status. That lets fields and codes be added within `/api/v1`.

## Fields people fill in
`src/fields.ts` has one schema for each kind of field, with the limits agreed in "Field limits" in `docs/spec/01-domain-model.md`. **Always use these. Never write your own limit**, in a route or in a form. If a field fits none of them, its limit has to be agreed and added to the spec first.

| Schema | For |
|---|---|
| `field.username` | Usernames. Gives back lower case |
| `field.displayName` | Display names, which are what other people see |
| `field.email` | Email addresses |
| `field.title` | The title of a piece or book |
| `field.credit` | Composer, arranger, source, and a book's author, publisher or teacher |
| `field.editionName` | Edition names |
| `field.label` | Style, activity, section |
| `field.listItemName` | Names of tags, instruments and difficulty levels |
| `field.savedSearchName` | Saved search names |
| `field.pages` | Pages, such as "22–25" |
| `field.notes` | Descriptions and notes. The only one that takes line breaks |
| `field.practiceSeconds` | Practice duration, in whole seconds |
| `field.rating` | Star ratings |
| `field.search` | Search text. Wrap it in `optionalQueryText`. Its limit also keeps the database query small enough for SQLite |

```ts
// In a request
const newPiece = z.object({ title: field.title, composer: optionalField(field.credit) });
// In a response
const piece = z.object({ title: field.title, composer: field.credit.nullable() });
```

- Every schema refuses empty text. In a **request**, wrap it in `optionalField` when the field may be left empty: empty text becomes `null`, meaning not set, and a missing field stays `undefined`. An update can then tell "clear this" from "leave it alone".
- In a **response**, use `.nullable()` instead, and always send the field. `optionalField` only works in requests: a response that uses it fails with a 500.
- In a **query string**, use `optionalQueryText`. Empty text is the same as none, and there is no `null`, which the client would send as a word.
- Text counts as empty when nothing in it can be seen: only spaces, line breaks or zero-width characters.
- The schemas remove spaces at each end, so use the parsed value, not the one that was sent.
- In a form, check with the same schema. `fieldProblemOf(issue)` says which rule was broken, as a reason and its limit. Show the app's own message for that reason, never the schema's, which is for developers. A new rule needs a reason in `src/fields.ts` and a message in `apps/web/src/messages/en-GB.json`. For a hint or a counter, take the number from `fieldLimits`. Count characters with `[...text].length`, because `text.length` counts some symbols, such as 𝄞, as two.
- Don't set `maxlength` on an input. The browser would cut off pasted text without saying so.

### Passwords
The rule in `docs/spec/02-web-functional.md` 6 is in `src/password.ts`. Use `password` wherever one is set. Use `existingPassword` where one is checked, such as at sign-in.

In a form, `passwordRequirements` has the list to show, and `checkPassword(text)` says which of them are met. The app has its own wording for the `id` of each. Send the text exactly as typed: spaces count, and are never trimmed.

## Errors
| Status | Schema | When |
|---|---|---|
| 400 | `invalidRequest` | The request can't be read, such as malformed JSON, or doesn't match the schema. `issues` says what is wrong |
| 401 | `unauthenticated` | Nobody is signed in |
| 403 | `accountNotReady` | Signed in, but still waiting for approval or using a temporary password. For routes that only read |
| 403 | `changeRefused` | The same, or the request failed CSRF protection. For routes that change something |
| 404 | `notFound` | It doesn't exist, **or this user isn't allowed** |
| 413 | `bodyTooLarge` | The body is bigger than the server accepts. For routes with a body |
| 415 | `unsupportedMediaType` | The body isn't in a format the route accepts. For routes with a body |
| 500 | `internalError` | A fault in the server. The cause is logged, never sent |

A route that changes something can always send 400, 413, 415 and 500, even if it takes no body. Spread `changeErrors` to list them.

For a failure the caller can act on, add a code to the route, such as `409: errorResponse('email_taken')`. For several with one status, use `z.discriminatedUnion('code', [errorResponse('…'), errorResponse('…')])`.

A wrong current password is a 409, not a 401, because a 401 tells the app that the session has ended.

For a response with nothing in it, use `204: z.null()` and `reply.code(204).send(null)`.

### Codes that come with more
Some errors have what the app needs to explain them, because it has no other way to know:
- `file_too_large` has `maxBytes`, and `too_many_pages` has `maxPages`. An admin can change both limits.
- `item_retired` and `item_not_found` have `itemIds`, the instruments or levels that can't be chosen.

### Not found and not allowed
They must look identical, or the difference tells the caller that something exists.
- Send `reply.code(404).send(notFoundBody)` for both. Any other wording fails to compile, and fails to send.
- There is no "forbidden" error. This includes someone who can see a piece but not change it, and a user calling an admin route: both get the 404. A 403 is only ever about the caller's own account or the request itself, and is checked before anything else.
- Check access before any check that depends on what is stored, such as a 409.
- Don't put the reason in a header. Log it, with IDs only.

## Music
- `music.ts` has the shapes of pieces and editions. The routes are in `uploads.ts`, `pieces.ts`, `editions.ts` and `files.ts`.
- A saved file keeps the ID it had as an upload. So `arrangePages` takes one list of IDs, in which some are pages it has and some are uploads to add. `added` says which are uploads, because the server can't tell a page that was deleted from an upload that has gone. Check the pages first: `pages_changed` comes before `upload_not_found`. An ID in `added` that is already a page is also `pages_changed`, because it means that the same request was saved before.
- Send the instruments and levels in their own order, including retired ones. A form for something new leaves those out.
- The same schema is checked in a form for `timeSignature` and `musicalKey`, but `fieldProblemOf` doesn't know their rules. Each has only one thing to say: that it isn't a time signature, or a key.

### Files
- `uploadFile` takes a form with one part, `file`. The schema expects what a multipart parser makes of it, an object with a `filename`, and doesn't look at the content.
- For a route that sends a file, `content` in the response only describes it. Set the real `Content-Type` and send a stream, which isn't checked against a schema.
- In the generated client, `data` of such a route is always a `Blob`, also for an error, whatever its type says. Go by `status`, or read the JSON in the blob for the code.

## Adding a route
1. Add the route to a file here named after its subject, such as `src/pieces.ts`, copying `listExampleNotes`. Give it a unique `operationId`, which names the function in the generated client. List every response it can send.
2. Export the file from `src/index.ts`.
3. In `apps/api`, add the handler. The request and reply are typed from the schemas:
   ```ts
   server.route({
     ...listPieces,
     handler: async (request, reply) => { … },
   });
   ```
4. Run `pnpm generate` to update `packages/api-client`.
5. Test it with `server.inject()`, including that a different user gets exactly the same 404 as for an ID that doesn't exist.

Get types with `z.infer<typeof piece>`. Don't write them by hand.

## Setting up the server
`apps/api/src/server.ts` does this. It has what `buildExampleServer` in `src/example.test.ts` has:
- the Zod validator and serializer, and the OpenAPI transform
- `handleError`, as both the error handler and `frameworkErrors`. Without it, Fastify's own error bodies don't match these schemas, and a 400 is sent as a 500

It also has a not-found handler that sends `notFoundBody` for unknown `/api` paths.

### Logging errors
`handleError` logs every unexpected error, and only the error. Never log the request's body or query with it: they can hold titles and email addresses. Two things could still let them in, and `apps/api/src/logger.ts` deals with both:
- Fastify's own request log includes the URL with its query string. Ours has the route and any IDs in the path instead.
- An error's message can quote the data it failed on, as some database errors do. Ours has the error's type, code and stack instead, and the message only for a `DatabaseError`, which never quotes values.

It also replaces all text in logged fields, except IDs. The log message itself can't be checked, so it has to be fixed text, which lint enforces: `request.log.info({ pieceId }, 'Piece added')`.
