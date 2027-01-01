# BLOB Flutter — API contract

Base URL = site origin (`AUTH_URL`). JSON unless noted multipart. IDs are **decimal strings**. Auth: `Authorization: Bearer <zitadel_access_token>` (optional where marked public). The first Bearer request from someone new creates their BLOB account (role `user`, or the role they already hold in Zitadel); there is no separate sign-up call.

Errors: `{ "error": string }` with HTTP 4xx/5xx. Cursor lists: `{ "items": [...], "nextCursor": string | null }`.

Composition / print host notes: [`docs/diff.md`](../diff.md), [`docs/print-layout-host.md`](../print-layout-host.md).

---

## App version

### `GET /api/app-version/check` (public)

Query:

| Param | Required | Notes |
|-------|----------|--------|
| `platform` | yes | `android` \| `ios` |
| `version` | yes | `MAJOR.MINOR.BUGFIX+BUILD` |

Bearer optional: signed-in → user’s app group; else → `public`.

Response:

```json
{
  "status": "ok" | "suggest_update" | "force_update",
  "clientVersion": "1.4.2+87",
  "minVersion": "1.0.0+1",
  "latestVersion": "1.4.2+90",
  "groupKey": "public",
  "groupName": "Public",
  "heading": null,
  "message": null,
  "storeUrl": "https://…",
  "githubUrl": null,
  "iconUrl": null,
  "backgroundUrl": null
}
```

`storeUrl` is platform-specific (`android_store_url` / `ios_store_url`) when set. Prefer `storeUrl` for the update CTA. `heading` / `message` / `iconUrl` / `backgroundUrl` drive the gate UI when present. `githubUrl` is optional source — clients need not surface it; self-builds are unsupported.

### `GET /api/app-version/download` (public)

Query: `platform=android|ios`. Redirects/streams the current **public** cohort APK or IPA. `404` when missing. Web home / sideload use this; in-app updates should prefer `storeUrl`.

Admin group CMS is web-only (`/profile/app-version`).

---

## Session / profile

### `GET /api/me` (auth)

```json
{
  "id": "1",
  "username": "ada",
  "displayName": "Ada",
  "email": "ada@example.com",
  "role": "member",
  "accountStatus": "active",
  "appGroup": { "key": "public", "name": "Public" }
}
```

### `PATCH /api/me` (auth)

Body: `{ "username": "ada" }` — local handle only (blobatar). Display name/email via Zitadel sync, not this route.

---

## Stickers

### `GET /api/stickers` (public; `mine=1` requires auth)

| Param | Notes |
|-------|--------|
| `q` | Search |
| `category` | Category slug |
| `cursor` | Opaque |
| `mine` | `1` = own stickers (any visibility) |
| `status` | With `mine=1`: moderation status filter (`pending_review`, `needs_edit`, `approved`, …) |

### `GET /api/stickers/{id}` (public w/ access rules)

Detail payload: metadata, tags, category, attribution, moderation/processing status, media kinds with status + proxy path `/api/stickers/{id}/media/{kind}`.

### `POST /api/stickers` (member) — multipart

Fields: `title`, `description?`, `visibility`, `categoryId?`, `tags?`, attribution fields, `document` (JSON string), optional `chat`/`thumbnail`/`full`/`mask` blobs, `remixedFromStickerId?`, `parentCompositionId?`.

Upload every file of the design first with `POST /api/assets` (main image, added images and masks) and put the returned ids in `document`. For a remix, leave the parent's ids as they are: the server copies those files to the member who saves. An id the member cannot read is refused with `403`.

### `PATCH /api/stickers/{id}` (owner/editor) — JSON metadata only

### `POST /api/stickers/{id}/composition` (owner) — save revision + enqueue encode. Same rules for ids in `document`.

### `POST /api/stickers/{id}/remix` (member) — draft copy; the files are copied too

### `GET /api/stickers/{id}/media/{kind}` (access-gated)

Kinds: `image` \| `chat` \| `thumbnail` \| `mask` \| `gif` \| `video` \| `og` \| `storyboard` \| …  
Flutter downloads: prefer `chat` for trays; `image`/`gif`/`video` for WhatsApp local export. `og` is website link-preview — ignore for packs.

### `GET /api/stickers/{id}/similar` (public)

### `POST /api/stickers/{id}/attribution-claims` (auth) — create only

### Admin-only sticker actions (web)

`approve` / `reject` / `request-edit` / `reprocess` / search-meta — **not used by Flutter member app**.

---

## Chat keyboard

### `GET /api/keyboard/stickers` (public; richer when auth)

Compact tray feed. Query: `cursor`, `q?`.

Item shape:

```json
{
  "id": "12",
  "title": "Wave",
  "slug": "wave",
  "mimeType": "image/png",
  "chatUrl": "/api/stickers/12/media/chat",
  "favourited": false
}
```

Signed-in: favourites-first then public ready stickers. Anonymous: public ready only. Only stickers with ready `chat` derivative.

---

## Categories / tags / search

### `GET /api/categories` (public)

`{ "items": [{ "id", "name", "slug", "sortOrder", "parentId" }] }`

### `GET /api/tags` (public)

### `GET /api/search` (public; modes gated by role)

Query: `q`, `mode`, `scope` (`all|stickers|posters|clips|collections|prints|blobbers`), `limit` (default 24), `offset`. Response is Meili-shaped: `{ engine, hits, nextOffset }` (not `{ items, nextCursor }`). Flutter paginates with `offset` / `nextOffset`. Clips scope includes clip and post docs whose ids are `clip-{id}` / `post-{id}`; clients strip the prefix before detail/favourite calls.

Filters that work on every type, all optional: `types` (comma-separated `sticker,poster,clip,post,collection,print,blobber`), `category` (slug), `tags` (comma-separated, matches any), `mediaKind` (`image|gif|video`), `hasAudio` (`true|false`), `blobberId`. Collections, prints and blobbers are left out when any filter other than `types` is set. The older raw `filter` still applies to stickers only.

`facetDistribution` counts cover stickers, posters, clips and posts. With `suggest=1`, suggestions cover every type: `{ engine, suggestions: [{ id, slug, title, type }] }`.

---

## Posters / clips / posts

Cursor lists: `{ "items": [...], "nextCursor": string | null }`. Detail `GET`s take id or slug. Create returns `{ ok, id, slug }`. There is no public `GET /api/landing`; home featured rows are web CMS only. Flutter falls back to the latest six from the public list APIs.

List cards use `thumbUrl`. Clip/post mix rows use `kind`: `clip` \| `post`. Poster cards include `ratioBucket`, `width`, `height`.

Detail JSON is sticker-like metadata plus:
- Poster: `width`, `height`, `ratioBucket`, `sourceFormat`, `media: { thumbnail, display, original }` (path strings, not an array).
- Clip: `width`, `height`, `durationMs`, `hasAudio`, `media: { thumbnail, playback }`.
- Post: `slides: [{ id, sortOrder, width, height, mimeType, thumbnail, original }]`. `sortOrder` is 0-based. Slide media uses **slide id**, not 1-based `n`.

| Method | Path | Notes |
|--------|------|--------|
| GET/POST | `/api/posters` | `q`, `ratio`, `cursor`, `mine=1`, `status`. Multipart create: `file` PNG/SVG + metadata |
| GET/PATCH | `/api/posters/{id}` | id or slug. PATCH is JSON metadata |
| GET | `/api/posters/{id}/media/{thumbnail\|display\|original}` | `?download=1` |
| GET/POST | `/api/clips` | Mixed clips+posts; `kind=all\|videos\|posts`. `mine=1` & `status`. Multipart `file` video |
| GET | `/api/posts` | Posts only; same `mine`/`status`/`cursor` |
| GET/PATCH | `/api/clips/{id}`, `/api/posts/{id}` | id or slug |
| GET | `/api/clips/{id}/media/{thumbnail\|playback\|original}` | Playback is the encoded MP4 |
| POST | `/api/posts` | Multipart repeated `slides` 1–20 |
| GET | `/api/posts/{id}/slides/{slideId}/media/{thumbnail\|original}` | `slideId` is the slide row id |
| POST | `/api/{posters\|clips\|posts}/{id}/attribution-claims` | Same body as stickers |
| GET | `/api/blobbers/{id}/posters`, `/api/blobbers/{id}/clips`, `/api/blobbers/{id}/posts` | Public ready lists |

Favourites: `subjectType` `poster` \| `clip` \| `post`. Collections also accept `post_slide` (item `id` is the slide id; `postId` is the parent post).

Admin approve/reject/request-edit/reprocess exist on the web for each type.

### `POST /api/search/agent` (member+) — optional; heavy

Body: `{ q?, media?: { mime, data } }`. Can take up to about 45 seconds. Response adds to the search shape:

- `message`: one or two sentences. Plain text from a model, so never render it as HTML or Markdown.
- `actions`: suggestions, empty unless the user asked to save something. **Nothing has been changed**; show a button and call the normal favourites or collections API when the user taps it.

```json
[
  { "type": "favourite", "items": [{ "subjectType": "clip", "subjectId": "5", "title": "…" }] },
  { "type": "add_to_collection", "collection": { "slug": "party", "name": "Party" }, "items": [] },
  { "type": "create_collection", "name": "Birthday", "items": [] }
]
```

Collections are public and can't be deleted, so say that before creating one.

---

## Assets

### `POST /api/assets` (member) — upload original → GLASS private prism

### `GET /api/assets/{id}` (member) — original bytes. Allowed for your own uploads, and for images and masks in the current design of a sticker you can open.

---

## Favourites

### `GET /api/favourites` (auth)

### `PUT /api/favourites` / `DELETE /api/favourites` (auth)

Body: `{ "subjectType": "sticker"|"poster"|"clip"|"post"|"collection"|"sticker_sheet"|"sticker_pack", "subjectId": "…" }`

---

## Collections

### `GET/POST /api/collections`

### `GET/PATCH /api/collections/{slug}`

### `POST /api/collections/{slug}/stickers`

### `DELETE /api/collections/{slug}/stickers/{stickerId}?subjectType=`

### `POST /api/collections/{slug}/pack` — when available

---

## Prints

### Sheets: `GET/POST /api/sheets`, `GET/PATCH/DELETE /api/sheets/{id}`, `…/media/{format}`, `…/stickers`

### Packs: `GET/POST /api/packs`, `GET …/packs/{id}`, media, stickers

`format`: `png` \| `pdf`. Async `status`: `pending` \| `ready` \| `failed` — poll.

---

## Blobbers

### `GET /api/blobbers`, `GET /api/blobbers/{id}`, nested stickers/posters/clips/posts/sheets/collections

### `GET/PATCH /api/blobbers/me`, `POST /api/blobbers/media` (auth)

### Association / edit-request create APIs as on web; **admin approve/reject = web only**

---

## Legal (app copy)

Public JSON for in-app screens (structured sections; not HTML). Website pages at `/about`, `/terms`, `/privacy` use the web variant of the same source.

### `GET /api/legal/about`

### `GET /api/legal/terms`

### `GET /api/legal/privacy`

Shared shape (about adds `tagline`, `lead`, `features`, copyright/why fields):

```json
{
  "slug": "terms",
  "title": "Terms of use",
  "description": "…",
  "updatedAt": "2026-11-01",
  "sections": [{ "heading": "…", "paragraphs": ["…"] }]
}
```

## Health

### `GET /api/health` — liveness / dependency probe (optional for app)

---

## WhatsApp packs

There is no pack API: a pack is a collection, and the app builds and installs it.

### `GET /api/stickers/{id}/whatsapp/{part}?start=&length=` (same access as `media`)

| `part` | Returns |
|---|---|
| `animation` | 512×512 animated WebP, at most 500 KB and 10 s. A still becomes two equal frames, for packs that mix both |
| `sound` | Mono Opus, at most 256 KB and 10 s. 404 when the sticker has no sound |
| `strip` | A row of 12 frames, for the trim control |

`start` and `length` are seconds. Without them the clip starts at 0 and lasts up to 10 s. Errors: 400 for a length outside 0.5–10 s, 503 when too many conversions are waiting (try again).

In the app:

1. Take the collection's stickers. Sheets and packs inside it are left out. WhatsApp needs 3 to 30.
2. All stills: convert `media/image` on the phone. Anything that moves: use `animation` for every sticker, and `sound` where there is one.
3. Check every file, then send the pack to WhatsApp, where the person confirms it.

---

## Intended admin app-version APIs (web CMS)

| Method | Path | Role |
|--------|------|------|
| `GET/POST` | `/api/admin/app-version/groups` | superadmin |
| `GET/PATCH/DELETE` | `/api/admin/app-version/groups/{id}` | superadmin |
| `POST` | `/api/admin/app-version/groups/{id}/media` | superadmin — multipart `kind=icon\|background` + `file` |
| `POST` | `/api/admin/app-version/binaries` | superadmin — multipart `platform` + `version` + `file` (public APK/IPA; sets `latest_version`) |
| `GET/PUT` | `/api/admin/app-version/deep-links` | superadmin — site-wide App Links / Universal Links config |
| `PATCH` | `/api/admin/app-version/members/{userId}` | superadmin — body `{ "groupId" }` exclusive move |
