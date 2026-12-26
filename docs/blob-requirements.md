# BLOB Library — Locked v1 Requirements

**Status:** Locked (revision: Posters, clips, and posts)  
**Scope:** Product and engineering requirements for BLOB v1  
**Companion schema:** `[docs/blob-schema.dbml](blob-schema.dbml)`  
**Storage contracts:** GLASS `[upload_download_api.md](/home/server/dev-drive/glass/doc/upload_download_api.md)`, `[prisms_api.md](/home/server/dev-drive/glass/doc/prisms_api.md)`

This document freezes v1. Implement against this file and the DBML. Do not reopen decisions listed under **Locked decisions** without an explicit requirements revision.

**Revision note:** BLOB is no longer sticker-only. Members pick **Sticker / Poster / Clip / Post** at create; the type stays with the item. Stickers remain 1:1 composition objects. Posters, clips, and posts are first-class library types with the same moderation, visibility, attribution, tags, category, claims, reject-purge, and blobber credit. Search is paginated (page size 24) with tabs All / Stickers / Posters / Clips / Collections / Prints / Blobbers. Homepage CMS adds featured posters and clips/posts. Sticker mute or no audio stream encodes as GIF (≤20s / 12 MiB); GIF-source stickers stay 10s / 3 MiB.

Create-time `fit_mode` / pad-only upload stays superseded by the composition editor for stickers. Original binaries remain immutable. Composition core stays extractable as npm + Flutter packages.

---

## 1. Product summary

BLOB is a **public library and creation/browsing website** with three major areas:

1. **Library** — browse, search, filter, view, download/share stickers, posters, clips, and posts; members create stickers/remix via the composition editor and upload posters/clips/posts without an editor; admins moderate.
2. **Prints** — **sticker sheets** (PrintLayout → single printable page) and **sticker packs** (bundles of ≥2 sheets); PDF/PNG download + print. See §14. No poster/clip prints.
3. **Keyboard** — stickers only.

**Stack (v1):**

- App: **Next.js** (App Router) — React Server Components for browse/detail; Client Components for composition editor, favourites, admin actions
- Composition core: language-agnostic **BLOB Composition JSON**; portable module boundary for **npm** + **Flutter/Dart** packages (web Konva is viewport only)
- Styling: Tailwind CSS (Bloby / Zune; mobile-first editor chrome)
- Metadata DB: PostgreSQL (access via Prisma or equivalent typed client)
- Object storage: GLASS (via a gitsubmodule or custom npm package)
- Jobs: **Postgres** `jobs` **table** as SoT + outbound WSS workers; control-plane apps wake workers via **LISTEN/NOTIFY** (multi-instance safe). Remote claim uses `FOR UPDATE SKIP LOCKED`. Local single-flight encode only when no capable worker has a fresh heartbeat (owner = `jobs.owner_app_instance_id` + lease). `catalog_reindex` stays app-local (Prisma + Meili): one shared job `catalog_reindex:0`; claiming app sets owner + lease; others skip; expired lease reclaims for another app. No Redis/BullMQ required.
- Search HA: **one Meilisearch** shared by all app replicas (no Meili replica fan-out). If Meili is down, APIs fall back to Prisma `contains` on titles/tags/meta.
- Auth: **Zitadel only** (OIDC + PKCE for the website; APIs verify access tokens via JWKS); no other IdPs or auth methods
- Avatars: [blobatar](https://blobatar.dev/) from `username` only (never Zitadel `picture`)
- Search: PostgreSQL full-text search + `pg_trgm` (v1); **Meilisearch planned post-v1**

Search must find what the user typed (title, aliases, tags, categories, keywords)—not unrelated results.

---

## 2. Locked decisions

| Decision                | Lock                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authorization           | `role` + `account_status`, not `is_admin` / `is_member` booleans                                                                                                                                                                                                                                                                       |
| Identity                | **Zitadel only** (OIDC + PKCE website; JWKS access tokens for APIs). No Credentials provider, no Google/GitHub/etc., no magic link, no local password or register form                                                                                                                                                                 |
| Sticker media           | `stickers` → composition + many `media_assets` (derivatives) + shared `assets` (originals); never `image_path` / `gif_path` / `video_path` columns                                                                                                                                                                                     |
| Media mutation          | **Original binaries** are immutable after upload. **Composition document** is the editable source of truth (new revision on save). **Derivatives** (`image` / `chat` / `thumbnail` / …) are regenerable cache from the current revision — not the SoT. Metadata remains editable.                                                      |
| Composition SoT         | Own versioned **BLOB Composition JSON** (canonical 1024×1024). Never persist Konva / Fabric / Polotno / tldraw canvas JSON as the document.                                                                                                                                                                                            |
| Editor required         | Every create and remix goes through the composition editor. No quick `fit_mode`-only upload path. Framing = document crop/transform + canvas background (`transparent` or `#RRGGBB`).                                                                                                                                                  |
| Preview ≡ export        | One composition engine / draw contract; browser preview, Flutter preview, and server derivatives share the same document semantics.                                                                                                                                                                                                    |
| Preview sizes           | Live previews and stored derivatives: **chat** 128×128, **thumbnail** 256×256, **full** (`image`) 1024×1024.                                                                                                                                                                                                                           |
| Remix                   | Edit from a deep-copy of the parent composition; on save the server copies each parent original and mask into **new** `assets` rows owned by the remixer. The document stays editable, and GIFs and videos stay animated. Dual provenance: `stickers.remixed_from_sticker_id` (immediate parent, UI) **and** `composition_parents`. Parent binaries and later edits stay untouched.                                 |
| Portable packages       | Consume published `blob-editor` (npm) / Flutter package — do not vend or fork. Schema + core ops + React `BlobEditor`; Node worker uses `blob-editor/encode` only (never in client bundles). Host docs: `[docs/diff.md](diff.md)`, `[docs/print-layout-host.md](print-layout-host.md)`. Until `blob-editor` 0.6.0 is published (npm 401), the host pins local `file:../blob-editor-ts`.                                                |
| Moderation previews     | Open queues (pending / needs_edit) may show still diffs (previous vs current revision). **No** JSON document-diff UI. On **approve**, discard `media_assets` (and GLASS objects) for non-current revisions. Admin history is action + note only — no retained preview images.                                                          |
| Prints UI               | Sheets-first: `PrintLayout` create flow, packs of sheets, PDF/PNG downloads, favourites + collections membership.                                                                                                                                                                                                                      |
| Mobile-first editor     | Phone / narrow viewports first-class: touch gestures, ~44px targets, no hover-only controls, bottom sheets / compact bars; three previews usable on small screens.                                                                                                                                                                     |
| Primary category        | One `category_id` per sticker + many tags                                                                                                                                                                                                                                                                                              |
| Tags                    | First-class `tags` table + pivot; not a comma string on the sticker row                                                                                                                                                                                                                                                                |
| Storage                 | Postgres = metadata + GLASS UUIDs; binaries only in GLASS                                                                                                                                                                                                                                                                              |
| Search v1               | PostgreSQL FTS + `pg_trgm` (Meilisearch planned post-v1)                                                                                                                                                                                                                                                                               |
| Prints                  | Sheets-first: sheets store PrintDocument + GLASS outputs; packs reference sheets (min 2); always public; async encode; presets from package                                                                                                                                                                                            |
| Video audio             | Optional: preserve when present; not required; do not strip by default. Sticker mute or no audio stream → GIF matrix ≤20s / 12 MiB. Clip with no audio stream is silent; no unmute.                                                                                                                                                     |
| Email verification      | Deferred (column reserved; no v1 flow required)                                                                                                                                                                                                                                                                                        |
| Favorites / collections | Tables + UI **Must** this pass. Collections always public; favourites private (profile). Tag aliases still deferred.                                                                                                                                                                                                                   |
| Sticker Sheet vs Pack   | **Sheet** = single printable page (PrintDocument + PNG/PDF). **Pack** = bundle of ≥2 sheets (sheet FKs). Layout presets = package only.                                                                                                                                                                                                |
| Tag display names       | Stored **ALL CAPS** on save (`ANGRY CAT`); slug remains lowercase                                                                                                                                                                                                                                                                      |
| Moderation history      | Shared polymorphic `moderation_events` (stickers + attribution claims now; collections later). Sheets/packs are always public — no moderation queue.                                                                                                                                                                                   |
| Attribution on upload   | Required Yes/No; Yes requires `author_name` (label) + `source_url` (http/https)                                                                                                                                                                                                                                                        |
| Attribution claims      | Signed-in only; admin approve auto-applies proposed label+URL; approve/reject require admin note                                                                                                                                                                                                                                       |
| Domain enums            | Closed vocabularies (`role`, `account_status`, `visibility`, `moderation_status`, `processing_status`, media kinds/statuses, claim reason/status, favourite/moderation subject types, moderation actions) live as shared `as const` enums in `lib/`. Call sites must import them — raw string literals for those fields are forbidden. |

---

## 3. Out of scope (v1 won’t build)

- Elasticsearch / OpenSearch (Meilisearch is the planned post-v1 search engine)
- Recommendation / AI search
- Comments, following users, chat
- Real-time notifications
- Per-event analytics (who viewed what at which millisecond)
- **Replacing the original binary** after upload (delete/reject and re-upload / remix as a new sticker if needed). Composition revisions and derivative regeneration are in scope.
- Commercial / third-party editors as document SoT (Polotno, IMG.LY CE.SDK, tldraw, Excalidraw, etc.)
- Live parent composition layers (remix must snapshot the document, not bind to upstream composition revisions)
- Composition semantics trapped only in Next.js route handlers or React components (must remain package-extractable)
- SVG print output (PDF + PNG only)
- Hardcoding every pack×layout file permanently upfront
- Any auth besides Zitadel (Credentials, social IdPs, magic links, app-minted API keys for end-user login, local password/register). External apps may use Zitadel-issued access tokens (Bearer) — not BLOB-minted API keys

---

## 4. Actors and authorization

### 4.1 User role

| Value        | Meaning                                                   |
| ------------ | --------------------------------------------------------- |
| `user`       | Registered spectator (default after register)             |
| `member`     | Approved contributor; may upload                          |
| `admin`      | Moderate content and manage member-level users            |
| `superadmin` | Full management; sole role that may promote/demote admins |

**Bootstrap (locked):** the first local user created on signup is assigned `superadmin` (Zitadel grant + local mirror). If an existing deployment has admins but no `superadmin`, the lowest-`id` `admin` is promoted once on sign-in.

**Role-change guards (locked):** nobody may change their own role or their own `account_status`. Only `superadmin` may change `account_status` (for others). Only `superadmin` may assign or revoke `admin` in-app. `superadmin` itself is never assignable via BLOB (UI or API) — only via Zitadel (or first-signup / one-shot bootstrap). Demoting the last `superadmin` is forbidden. Admins may only set `user` / `member` on targets that are already `user` / `member`.

### 4.2 Account status

| Value       | Meaning                                     |
| ----------- | ------------------------------------------- |
| `pending`   | Awaiting activation / member approval gate  |
| `active`    | May use role capabilities                   |
| `suspended` | Temporarily blocked from privileged actions |
| `banned`    | Permanently blocked                         |

**Upload and management require** `account_status = active` **and** an appropriate `role`. Suspended/banned users must not upload or manage content even if role remains `member`/`admin`/`superadmin` until status is restored.

### 4.3 Capability matrix

| Capability                                       | Anonymous | Registered (`user`) | Member | Admin | Super Admin |
| ------------------------------------------------ | --------- | ------------------- | ------ | ----- | ----------- |
| Browse public                                    | Yes       | Yes                 | Yes    | Yes   | Yes         |
| Keyword search                                   | Yes       | Yes                 | Yes    | Yes   | Yes         |
| Semantic search                                  | No        | Yes                 | Yes    | Yes   | Yes         |
| Hybrid / image / agent search                    | No        | No                  | Yes    | Yes   | Yes         |
| Favourite / like tally                           | No        | Yes*                | Yes*   | Yes*  | Yes*        |
| Download                                         | Yes†      | Yes†                | Yes†   | Yes†  | Yes†        |
| Create sticker (composition editor)              | No        | No                  | Yes    | Yes   | Yes         |
| Remix sticker (snapshot composition)             | No        | No                  | Yes    | Yes   | Yes         |
| Edit own / credited composition (new revision)   | No        | No                  | Yes‡   | Yes   | Yes         |
| Edit own / credited sticker metadata             | No        | No                  | Yes‡   | Yes   | Yes         |
| Manage own uploads (metadata, soft-hide request) | No        | No                  | Yes    | Yes   | Yes         |
| Approve members (`user` ↔ `member`)              | No        | No                  | No     | Yes   | Yes         |
| Promote / demote admins (`admin` only)           | No        | No                  | No     | No    | Yes         |
| Assign `superadmin`                              | No††      | No††                | No††   | No††  | No††        |
| Moderate any sticker                             | No        | No                  | No     | Yes   | Yes         |
| Manage packs / sheets                            | No        | No                  | Yes    | Yes   | Yes         |
| Curate landing (featured / categories / sheets)  | No        | No                  | No     | No    | Yes         |
| App version / cohort CMS                         | No        | No                  | No     | No    | Yes         |
| Upload public APK/IPA + deep-link CMS            | No        | No                  | No     | No    | Yes         |
| Flutter version check API                        | Yes       | Yes                 | Yes    | Yes   | Yes         |
| Home store + direct APK/IPA (+ optional GitHub)  | Yes       | Yes                 | Yes    | Yes   | Yes         |

 Requires `account_status = active`.  
† Subject to sticker visibility and download policy; unlisted requires knowing the link; private only for authorized users.  
†† `superadmin` is assigned only in Zitadel (or first-signup / one-shot bootstrap), never via BLOB UI/API.  
‡ Includes stickers credited to the member’s linked Blobber (`stickers.blobber_id` → `blobbers.user_id`), not only `created_by` / `uploaded_by`. Composition still requires `canUpload` (member+).

**Registration defaults (locked):** `role = user` (Zitadel grant + local mirror), `account_status = active` — except the first signup, which is `superadmin`. Every local user is assigned `app_groups.key = public` (exactly one cohort; movable later via CMS). New accounts are registered spectators (browse, keyword + semantic search, favourite, download). Hybrid / image / agent search and upload require an admin or superadmin to grant Zitadel `member` (or higher) via BLOB admin UI. Only a superadmin may grant `admin` in-app; additional `superadmin` grants require Zitadel. `account_status` of `suspended` or `banned` blocks favourites, uploads, and management regardless of role (search falls back to keywords only). Use `pending` only when an admin deliberately gates an account before activation.

---

## 5. Authentication and profiles

### Must have

- Login / logout via **Zitadel only** (OIDC + PKCE for the website). No Credentials, Google, GitHub, Apple, magic-link, or other providers
- No local password hash, no email/password register or login UI, no multi-account linking
- Website stores **thin httpOnly cookies** (access token, refresh token, id token for logout hint only) — not an Auth.js session JWT stuffed with tokens
- **APIs** (and page identity helpers) authenticate by JWKS-verifying a Zitadel access token (`iss` = `ZITADEL_DOMAIN`, `aud` = `ZITADEL_API_CLIENT_ID`): from `Authorization: Bearer` (external clients) or the access-token cookie (website)
- First login upserts local `users` by `zitadel_id` (OIDC `sub`); defaults `role=user`, `account_status=active` — except the first local user, who is assigned `superadmin`. If no `superadmin` exists yet, the lowest-`id` `admin` is promoted once on sign-in (Zitadel grant + local mirror)
- **Roles:** Zitadel project roles (`user` · `member` · `admin` · `superadmin`) are source of truth. BLOB mirrors into `users.role` from OIDC claims on login. Fine-grained capabilities stay in app code (capability matrix)
- **Role / profile writes:** BLOB drives Zitadel via Management API using a service-account PAT (`ZITADEL_SERVICE_PAT` + org/project ids). Admins assign `user`/`member` in-app; only a superadmin may assign/revoke `admin` in-app. `superadmin` is never assignable via BLOB — only Zitadel (or bootstrap). Nobody may change their own role; demoting the last superadmin is forbidden. Users edit display name / email in-app. No parallel role store for writes
- Profile fields synced from Zitadel claims on login: display name, email, `email_verified_at` (never sync or display Zitadel `picture`). Users may also edit display name / email / local `username` from the BLOB profile UI
- Local `username` set on first create (URL-safe handle); editable in BLOB only (blobatar)
- Admin / superadmin: change `role` (via Zitadel user grant, subject to role-change guards). Only superadmin may change `account_status` (app DB only), and never their own
- Protect routes with Next.js middleware / server-side access-token checks; load local `role` + `account_status` for capability gates

### Deferred

- Email verification UI/flow (keep `email_verified_at` nullable; populated from Zitadel claim)

### Avatar

User faces are **[blobatar](https://blobatar.dev/)** generated from `username` only. Do **not** store or display Zitadel `picture` / profile images (no `avatar_url` column). Sticker/media binaries still go application server → GLASS.

After the Zitadel OIDC callback, BLOB sets thin token cookies and JWKS-verifies the access token for identity. Zitadel is the identity and role source; `users.role` is a local mirror for gates and queries. External API clients use Zitadel-issued Bearer access tokens (same `aud`) without BLOB cookies.

---

## 6. Sticker model

A **sticker** is the primary library content object. Behind it is a **BLOB Composition** (editable recipe). Required metadata fields:

- Title, description, slug
- `created_by`, `uploaded_by` (may differ; remix sets `created_by` to remixer, retains attribution rules as product policy)
- `remixed_from_sticker_id` (nullable): set when remixed; null = original create. Complements `composition_parents`.
- Primary `category_id` (nullable until set; admins/members should set before approve)
- Tags (many)
- Alternate names / keywords (for search)
- Attribution (required on create):
  - Upload asks **Has attribution?** Yes / No
  - Yes → required `author_name` (credit label) + `source_url` (http/https)
  - No → both null
  - Optional later: `attribution` freeform, `license`, `copyright_status`
- `visibility`: `public` | `unlisted` | `private`
- `moderation_status`: `draft` | `pending_review` | `needs_edit` | `approved` | `rejected` | `hidden` | `deleted`
- `moderation_note`: current open edit-request reason (cleared on resubmit)
- `processing_status`: `processing` | `ready` | `failed`
- Aggregate counters: views, downloads, likes, shares, search_appearances

**Removed:** `fit_mode` and `pad_background` columns. Framing and empty-space fill live in the composition document (`canvas.background` + object crop/transform).

Published face of a sticker = derivatives of the composition’s **current revision**.

### Content representations

```
Sticker
  ├── remixed_from_sticker_id (optional UI provenance)
  ├── Composition → current revision (document_json) → parents (remix provenance)
  ├── assets (immutable originals referenced by document; each remix has its own copies)
  └── media_assets (derivatives / cache; only current revision kept after approve)
        ├── image      (full 1024×1024)
        ├── chat       (128×128)
        ├── thumbnail  (256×256)
        ├── mask       (cutout alpha when applicable)
        ├── gif        (when animation warrants)
        └── video      (≤20s square mp4 when applicable)
```

Schema kinds via `media_assets.kind`: `image` | `chat` | `thumbnail` | `mask` | `gif` | `video` | `og` | `storyboard`. Immutable originals live in `assets` (not duplicated as SoT in `media_assets`). Format of chat/thumbnail/image depends on source: **image → stills**; **gif → GIF in all three sizes**; **video → GIF thumbnail + MP4 chat/full**. Dedicated `gif`/`video` kinds alias motion deliverables for type detection; `og` is WhatsApp-only (hidden).

---

## 7. BLOB Composition

A sticker is one published/rendered composition. The **document** stores intent (transforms, crop, text, masks, timing) — never embedded pixels or library canvas blobs.

### 7.1 Canonical document

- Coordinate system: **1024 × 1024** (1:1 square). Display viewport may be any CSS/device size; all object positions/scales/rotations are in document coordinates.
- `version` field on every document (start at `1`). Breaking changes bump version; packages validate.
- Normative sketch (fields may grow; keep backward-compatible when possible):

```json
{
  "version": 1,
  "canvas": {
    "width": 1024,
    "height": 1024,
    "background": "transparent"
  },
  "objects": [
    {
      "id": "obj_01",
      "type": "media",
      "asset_id": "…",
      "transform": { "x": 512, "y": 512, "scale_x": 0.82, "scale_y": 0.82, "rotation": 0 },
      "crop": { "x": 0, "y": 0, "width": 1920, "height": 1080 },
      "mask_asset_id": null,
      "timing": null
    },
    {
      "id": "obj_02",
      "type": "text",
      "text": "WHAT",
      "font": "Impact",
      "font_size": 110,
      "transform": { "x": 512, "y": 150, "scale_x": 1, "scale_y": 1, "rotation": 0 },
      "style": { "fill": "#ffffff", "stroke": "#000000", "stroke_width": 12 }
    }
  ]
}
```

- `canvas.background`: `transparent` or `#RRGGBB` (user choice for empty space).
- Asset references: `asset_id` (+ checksum/mime resolved from `assets` table) — **not** base64 in the document.
- Crop is non-destructive viewport on the original asset.
- Optional `timing` / `animation` on objects reserved for GIF/video (**Should** for timeline UI; fields allowed in schema from day one).

### 7.2 Revisions and undo

- Client maintains a **local undo stack** while editing (command or document snapshots in memory).
- **Save** persists a new `composition_revisions` row (`revision` increments) with full `document_json`; sets `compositions.current_revision_id`.
- Prefer treating published revisions as immutable; do not mutate an existing revision row in place.
- Do not persist every mouse move forever as separate DB rows.

### 7.3 Remix (snapshot)

1. Load parent composition’s **current** `document_json`.
2. Deep-copy the document (`remixDeepCopy` from `blob-editor/core`) for editing in the composition editor.
3. On save: upload the composed full export as a **new** immutable `assets` row and set revision 1 to `createFromSource` of that asset (remix owns its original; parent assets unchanged).
4. Dual provenance: set `remixed_from_sticker_id` on the new sticker (immediate parent) **and** insert `composition_parents`. Provenance only — **not** live layer binding.
5. Enqueue derivative render for the new sticker.
6. Later parent saves must not change child documents.

Do **not** store objects as `type: "reference"` to a parent composition for rendering.

### 7.4 Smart cutout

First-class editor operation (image stickers only; see `[docs/diff.md](diff.md)`):

- **Brush add/remove** + **polygon keep-region** in the editor; no ML / auto remove-BG in package or host for this pass.
- Mask stored as asset / `mask_asset_id` on the media object; optional outline stroke (e.g. white border).
- Original file is never destructive-cropped; cutout is composition intent + mask asset.

### 7.5 Composition engine and previews

```
Document
   │
   ▼
Composition engine (shared draw contract)
   ├── Web preview (editor)
   ├── Flutter preview
   └── Server/worker export → media_assets
```

Editor must show three live previews of the **same** composer output:

| Label     | Size      | Typical use             |
| --------- | --------- | ----------------------- |
| Chat      | 128×128   | Messaging / compact     |
| Thumbnail | 256×256   | Browse cards            |
| Full      | 1024×1024 | Detail / download still |

Do not maintain a separate “pretty preview” path that diverges from export.

### 7.6 Portable packages (extractability)

Cross-platform contract = Composition JSON **v2** + `version`. Host consumes published packages — do not vend or fork. Current pin: `file:../blob-editor-ts` (local 0.6.0) because npm publish of 0.6.0 failed; restore `^0.6.0` after the registry package lands.

| Package               | Entry                | Role                                                                |
| --------------------- | -------------------- | ------------------------------------------------------------------- |
| **npm** `blob-editor` | `blob-editor/core`   | Validate, ops, `remixDeepCopy`, `renderFrame` / `renderExports`     |
|                       | `blob-editor/react`  | Drop-in `BlobEditor` (+ CSS); theme via primary/secondary           |
|                       | `blob-editor/encode` | **Node worker only** — `encodeComposition` (gif/mp4); never browser |
|                       | `blob-editor/print`  | PrintDocument helpers + host `PrintLayout`                          |
| **Flutter/Dart**      | `blob_editor`        | Same document version; painter/render parity                        |

- UI chrome may differ per platform; **document + rendered pixels** must match for the same inputs.
- Host integration notes: `[docs/diff.md](diff.md)` (composition), `[docs/print-layout-host.md](print-layout-host.md)` (prints — later).

### 7.7 Mobile-first editor UX

- Touch-first: drag, pinch-to-scale, two-finger rotate; undo / redo / save reachable with thumbs.
- No hover-only affordances; minimum touch targets ~44px.
- Narrow layout: tools in bottom sheet / compact bar; object list secondary; canvas dominates the viewport.
- Three previews stacked or tabbed on small screens (not desktop-only side chrome).
- Smart cutout brushes usable with a finger; brush size prominent.
- Mobile web and Flutter meet the same UX bar; desktop may add denser panels without breaking mobile.

### 7.8 GIF / video (media layers)

Treat canvas contents as **media layers** with optional `timing` (`start` / `end`). Static images: unbounded duration. GIF/video: finite duration; timeline UI when duration is finite (**Should** for full timeline; architecture reserved in Must). Keyframe animation is **Should**.

---

## 8. Create / composition lifecycle

### 8.1 Flow

```
Member opens composition editor (create or remix)
        ↓
Upload original file(s) → validate MIME, magic bytes, size, dimensions, duration, frames
        ↓
Store immutable asset(s) in GLASS + `assets` rows (private prism while pending)
        ↓
Edit document in editor (crop/transform/text/cutout/background); live chat/thumbnail/full previews
        ↓
Save → sticker + composition + composition_revision (document_json)
        + metadata (attribution, tags, …)
        moderation_status=pending_review, processing_status=processing
        ↓
Enqueue render job (composition engine → derivatives)
        ↓
Worker: render full/chat/thumbnail (+ gif/video/mask as required), strip EXIF on public outputs
        ↓
Upload derived media_assets; processing_status = ready | failed
        ↓
Admin reviews → approved | needs_edit | reject (purge) | …
        ↓
On approve + public: link public-facing assets to app-owned public PRISM
```

Create/save **must not** block the HTTP request on FFmpeg / heavy segmentation / full export. Show “Processing…” while `processing_status = processing`.

### 8.2 Square standardization

All stickers are **1:1 square**. Canonical document is **1024×1024**. The user chooses how content fills the square (transform/crop) and whether empty space is **transparent** or a **solid color**. Do not apply a silent center-crop outside the editor.

### 8.3 Edit rules (locked)

| What                                                                  | When editable                                                                                                              |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Original `assets` binaries                                            | **Create/upload only** — immutable afterward                                                                               |
| Composition document                                                  | New **revision** on save (create and post-create); owner **or linked Blobber user** for credited stickers; admin as needed |
| Derived `media_assets`                                                | Regenerated from current revision (cache); not hand-edited                                                                 |
| Title, description, tags, category, visibility, attribution, keywords | After create: owner or linked Blobber user (member) for credited stickers; admin for any — subject to moderation rules     |
| Replacing original binary                                             | **Out of scope** — reject/delete and create/remix anew if needed                                                           |

Metadata edits: client → Next.js Route Handler / Server Action → PostgreSQL.  
New binaries: client → Route Handler → GLASS → `assets` UUID in Postgres.  
Composition save: client → API → `composition_revisions` + enqueue render. Web (npm) and Flutter clients call the **same HTTP API**. User faces use blobatar(`username`), not GLASS or Zitadel pictures.

---

## 9. Media rules

### 9.1 Video

- Max duration: **20 seconds** for unmuted video with an audio stream (host `maxDurationMs`). Mute or no audio stream uses the mute-GIF matrix below. GIF-source stickers stay at 10 s.
- Max prepared / derivative size: **12 MiB** (mp4)
- Audio: optional; **preserve when present**
- Square output; standardized codec/container (**mp4**)
- **Format matrix:** `thumbnail` (256) = silent `image/gif`; `chat` (128) and `image`/full (1024) = `video/mp4`
- **Cards** use the GIF thumbnail (silent). **Detail** plays the MP4; default **muted**, unmute control when `has_audio`
- Dedicated `MEDIA_KIND.video` / `gif` aliases remain for type detection / storyboard; user downloads expose the three size slots only
- WhatsApp `og` JPEG is unchanged (hidden derivative from first-frame still)
- Client `prepareSourceMedia` compresses before upload; worker `encodeComposition` re-enforces budgets

### 9.1b Mute / no-audio sticker → GIF

- If the composition is muted (`audio.mute_source`) or the source video has no audio stream, encode the GIF matrix: `chat` / `thumbnail` / `image` as `image/gif`.
- Duration ≤ **20 s**; GIF budget **12 MiB**.
- After a successful GIF encode, delete leftover `video` media so the sticker is not classified as VIDEO.
- Unmuted video with an audio stream stays the square MP4 matrix.
- GIF-source stickers stay ≤10 s / 3 MiB.
- Host consumes local `blob-editor` 0.6.0 (`file:../blob-editor-ts`) until the published package is available. Leftover `video` is dropped only after GIF is ready.

### 9.2 GIF

- Max prepared / derivative size: **3 MiB**; duration ≤ **10 s**
- **Format matrix:** `chat` / `thumbnail` / `image` (full) are all `image/gif` at 128 / 256 / ≤1024 (budget may shrink full edge)
- Cards use thumbnail GIF; detail uses GIF; downloads are the three size slots
- Do not load dozens of full-size animated GIFs on a browse page without thumbnails

### 9.2b Still images

- Max prepared / derivative size: **2 MiB** (full / chat / thumbnail encodings)
- **Format matrix:** all three slots are stills (PNG→WebP/JPEG ladder)

### 9.3 Trust and safety for files

- Validate declared MIME **and** file signatures
- Enforce size / resolution / duration / frame / timeout / worker memory / queue concurrency limits
- Strip unnecessary EXIF/metadata from **generated public** assets
- Process in isolated queue workers, not the Next.js Node process that serves HTTP
- Upload path: browser `prepareSourceMedia` → capped original in `assets` → worker encode under the same budgets

### 9.4 Original retention and reprocess

Keep **originals** in `assets` → GLASS whenever legally/technically appropriate. Admins may **reprocess** derivatives from the sticker’s **current composition revision** + referenced originals when a rendering bug is fixed (`POST /api/stickers/{id}/reprocess`). Reprocess must not invent framing outside the stored document.

---

## 10. Moderation

Creates are **not** immediately public library content.

```
Member saves composition → pending_review → Admin → approved | needs_edit | reject (purge)
needs_edit → owner or admin edits metadata and/or composition (new revision) → pending_review
```

Admins can: approve, **request edit** (required note/reason), reject (hard purge), hide, soft-delete (`moderation_status = deleted`), change tags/category, change ownership (`created_by` / `uploaded_by`). **Metadata and composition edits** (owner, **linked user of the credited Blobber**, or admin) require `moderation_status` of `approved` or `needs_edit` — no role bypasses this gate (including admins). Pending / draft / rejected stickers cannot be edited until unlocked. Credited Blobber edit rights do **not** change `created_by` / `uploaded_by`.

**Reject (locked):** delete sticker-linked media objects from GLASS as required, then delete the local sticker row (cascades composition, media, tag pivots). Shared `assets` retained if still referenced by other compositions; otherwise eligible for GC. Record a `rejected` row in `moderation_events` before purge so history survives. Soft `rejected` status is not retained for this action.

**Edit request:** set `moderation_status = needs_edit` and `moderation_note`. Owner or admin may then edit metadata and/or composition (new revision). On save from `needs_edit`, status returns to `pending_review` and note clears (`resubmitted` event).

**Still previews in open queues:** pending / needs_edit / approval UIs show current stills; when a newer revision exists, may show previous vs current side-by-side (stills only — no JSON diff). **On approve:** delete derivative `media_assets` (and GLASS objects) whose `composition_revision_id` is not the current revision so prior-edit previews are not retained.

**Shared history:** all moderation actions write to polymorphic `moderation_events` (`subject_type` + `subject_id`, no subject FK). History UI is **action + note + actor + time** (and subject title/link when the subject still exists) — **no** embedded preview images. Stickers and attribution claims use it now; collections, sticker packs, and print layouts reuse the same table when those domains gain moderation.

### 10.1 Attribution claims

Signed-in users may **claim attribution** on any sticker they can view:

- Reason: `missing` | `mislabeled`
- Required: contact name/email, proposed credit label (`proposed_author_name`), proposed source URL, short message that this is theirs
- One **pending** claim per user per sticker
- Admin queue at profile **Claims** (facets: reason, status)
- Approve / reject both require an admin note
- **Approve auto-applies** `proposed_author_name` → `author_name` and `proposed_source_url` → `source_url` on the sticker
- Events: `claim_submitted` / `claim_approved` / `claim_rejected` with `subject_type = attribution_claim`

Cards and detail show credit label (linked to `source_url` when set) plus an info popover. Remix lineage (“Remixed from”) is complementary provenance, not a substitute for attribution.

Public browse/search includes only stickers that are:

- `moderation_status = approved`
- `processing_status = ready`
- `visibility = public`

Unlisted: reachable by direct link when approved+ready; excluded from search/browse listings.  
Private: only owner or linked credited Blobber user after approve; admins may view only while pending review or needs edit (not after approve).

---

## 11. Search

First-class feature. Index / query against:

- Title, description
- Tags (+ aliases when implemented)
- Category name
- Author (username / display_name / author_name)
- Alternate names, keywords

### v1 engine

- PostgreSQL full-text search (`tsvector` / `search_vector` on stickers, maintained by app or trigger)
- `pg_trgm` for fuzzy / partial match
- Ranking: relevance, then popularity (`likes_count` / `downloads_count`), then recency (`published_at` / `created_at`)

Tag alias expansion in query planning is **Should-have** (table exists in schema).

### Search UI

- Tabs: **All / Stickers / Posters / Clips / Collections / Prints / Blobbers**.
- Paginated lists, page size **24**. Replace 5-hit rows.
- Clips tab includes videos **and** posts.
- Query: `GET /api/search?q=&mode=&scope=&limit=&offset=`. `scope` omitted or `all` is federated.

### Planned: Meilisearch (post-v1)

Meilisearch is the intended next search engine (replaces or augments PG FTS). Same field contract: title, aliases, tags, categories, keywords, author. Tag **display** names stay ALL CAPS in Postgres; search indexes treat them case-insensitively. Indexes: `stickers`, `posters`, `clips` (clips + posts), `collections`, `prints`, `blobbers`.

---

## 12. Tags and categories

**Categories** — controlled hierarchy (admin-managed): e.g. Memes, Reactions, Animals, People, Gaming, Anime, Movies, Internet, Miscellaneous.

**Tags** — free-form descriptive labels; own table; sticker↔tag pivot. On save, normalize display `name` to **ALL CAPS** (e.g. `angry cat` → `ANGRY CAT`); `slug` stays lowercase (`angry-cat`).

Do not store tags as a comma string on the sticker row.

---

## 13. Favourites, likes tally, collections

| Feature     | Semantics                          | v1                                                                                                |
| ----------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| Favorite    | Private bookmark “find again”      | **Must** — polymorphic `favorites` + Favourites UI at `/profile/favourites`                       |
| Like tally  | Public count of sticker favourites | **Must** — denormalized `stickers.likes_count` (no separate `sticker_likes` table)                |
| Collections | Public named lists                 | **Must** — always public; unique name + slug; tags; **1–60** items; not deletable; `/collections` |

There is **no** separate like action. Favouriting a sticker increments `likes_count`; unfavouriting decrements (clamped at 0). Favourites remain polymorphic (`subject_type` + `subject_id`); only sticker favourites affect `likes_count`.

### Collections

- Always **public** (no visibility column).
- **Globally unique** `name` and `slug` across all users.
- Tags via `collection_tags` (reuse `tags` table; ALL CAPS names).
- Members: polymorphic `collection_items` — `sticker` | `poster` | `clip` | `post` | `post_slide` | `sticker_sheet` | `sticker_pack`, **1–60** items (cannot delete the collection; cannot remove the last item).
- WhatsApp collection export includes stickers **and** post slides, still **3–30**.
- Browse `/collections` with search + infinite-scroll cursor pagination.
- Card/detail: `PlayingCardsFan` adds a subject to a collection (modal: pick own / create). Owner can remove stickers down to one remaining item.
- Detail CTAs: make sheet from stickers (max 20), make/combine pack from sheets/packs.

### Favourites

- Private to the signed-in user; page at `/profile/favourites` (profile sub-nav only; not main header).
- `subject_type`: `sticker` | `poster` | `clip` | `post` | `collection` | `sticker_sheet` | `sticker_pack`.
- Likes apply to sticker, poster, clip, and the whole post.
- Searchable (by subject title) + infinite-scroll cursor pagination.
- Card/detail: `Heart` toggles favourite; sticker detail shows live **likes** count (`likes_count`).

---

## 14. Prints domain

Sheets-first product UI (this pass).

### Glossary (locked)

| Term              | Meaning                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| **Sticker Sheet** | A single printable page — one PDF page **or** one sheet image/PNG; first-class row with PrintDocument |
| **Sticker Pack**  | A bundle of ≥2 sheets; stores ordered sheet FKs; combined multi-page PDF + contact-sheet PNG          |
| **Print Layout**  | Geometry preset (A4/A5 from `blob-editor/print`) — not a DB entity                                    |

```
Stickers (1–20) → PrintLayout → Sticker Sheet (pending → encodePrint → ready)
Sheets (≥2) → Sticker Pack (pending → combinePdfs/combinePngsGrid → ready)
```

### Sheet

Name, slug, description?, creator, `print_document_json`, `sheet_stickers`, status, GLASS png+pdf. Always public. Not deletable. Including private/unlisted stickers publishes their pixels on the sheet (T&C + submit ack).

### Pack

Name, slug, description?, creator, `pack_sheets` (min 2), status, combined GLASS png+pdf. Always public. Not deletable.

### Generation

- Formats: **PDF** and **PNG**
- Async: create `pending`, encode in-process (same pattern as composition), set `ready` / `failed`
- Upload outputs to app public PRISM
- Detail pages: download PDF/PNG (glass direct when ready) + Print; infinite-scroll grid of referenced stickers

---

## 15. Storage architecture (GLASS)

```
PostgreSQL                    GLASS
─────────────                 ─────────────────────────
users, stickers               objects (bytes)
assets        ──►             glass_object_id + glass_prism_id  (immutable originals)
media_assets  ──►             glass_object_id + glass_prism_id  (derivatives)
compositions / revisions      document_json in Postgres
packs/prints  ──►             same
public_prism  ──► (1 row)     app public PRISM UUID (created by BLOB)
users.glass_private_prism_id  per-user private PRISM
```

### MediaStorage abstraction

Application code shall depend on a **MediaStorage** interface (upload, download URL, delete/unlink), not raw GLASS HTTP scattered through controllers. GLASS is the production implementation; local/dev may use a filesystem stub behind the same interface.

### PRISM strategy (v1 lock)

| Content                                                        | PRISM                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approved **public** derived assets (and public downloads)      | **App-owned public PRISM** — BLOB creates one GLASS PRISM (`is_public: true`) via `glass-ts`, persists it in the disjoint `public_prism` table (singleton `key=default`), and caches the UUID in-process. **Do not** configure a public PRISM UUID via env. Anonymous `GET` / `HEAD` on that prism. |
| Originals, pending/rejected, **private** / **unlisted** assets | **Per-user private PRISM** — created on first upload for that user; UUID on `users.glass_private_prism_id`. Service key or signed object/PRISM JWT                                                                                                                                                  |
| Generated prints                                               | Private or public per product need; default **private** with signed download for the requester, or public if the pack is public — **lock:** use private PRISM + short-lived download JWT/path token for downloads unless pack is public, in which case the app public PRISM is allowed              |

**Public PRISM lifecycle (locked):**

1. First time BLOB needs a public prism (e.g. admin approve), call Glass `prisms.create({ label: "blob-public", is_public: true })`.
2. Insert into `public_prism` (`key` unique sentinel `"default"`, `glass_prism_id`, `label`).
3. Cache `glass_prism_id` in the app process; on restart, load from `public_prism` — never recreate if the row exists.
4. Concurrent first creates: unique on `key` wins; losers discard the race-created Glass prism or leave it unused (prefer the DB row).

Persist on every stored object reference: `glass_object_id`, `glass_prism_id`, and checksum when provided by GLASS.

Uploads use GLASS `PUT` (simple or multipart) with `prism_id` and SHA-256 checksum per GLASS contract. Never trust client-supplied object IDs without server-side upload.

---

## 16. Statistics

v1: **aggregate counters only** on `stickers` (and pack-level later if needed). No eternal per-view event log.

Increment on meaningful actions (view detail, download, favourite/like tally, share, search impression) with reasonable debouncing left to implementation—but do not build a full analytics warehouse.

---

## 17. API surface

Prefer **Server Components / Server Actions** for first-party UI reads and simple mutations. Expose the same domain through **Route Handlers** (`app/api/...`) as a JSON contract for uploads, composition save, favourites, print generation, and any non-Next client (**npm web** and **Flutter**). Keep domain logic in shared server modules — not duplicated in pages and handlers. Composition **document ops** belong in the portable core package, not only in route handlers.

Intended HTTP API (JSON) for v1:

```
GET    /api/stickers                   # mine=1&status= for own library (Flutter)
GET    /api/posters                    # ratio, q, cursor, mine=1
GET    /api/clips                      # mixed clips+posts; kind=all|videos|posts
GET    /api/posts
GET    /api/stickers/{id}
PATCH  /api/stickers/{id}          # metadata only — no media body / no original replace
GET    /api/search
GET    /api/tags
GET    /api/categories
GET    /api/me                         # Flutter session profile (+ app group)
PATCH  /api/me                         # local username
GET    /api/keyboard/stickers          # chat-128 tray feed (favourites-first when signed in)

GET    /api/app-version/check          # public; ?platform=&version= → ok|suggest_update|force_update (+ heading/message/icon/background/github)
GET    /api/app-version/download       # public; ?platform=android|ios → current public APK/IPA (404 if missing)
GET    /.well-known/assetlinks.json    # Android App Links (from deep_link_config)
GET    /.well-known/apple-app-site-association  # iOS Universal Links
GET    /api/legal/about                # Flutter about JSON
GET    /api/legal/terms                # Flutter terms JSON
GET    /api/legal/privacy              # Flutter privacy JSON

POST   /api/assets                 # upload original → assets row + GLASS
POST   /api/stickers               # create sticker + composition revision (document_json + metadata)
POST   /api/stickers/{id}/composition   # save new revision (document_json); enqueue render
POST   /api/stickers/{id}/remix         # snapshot remix from this sticker
POST   /api/stickers/{id}/cutout        # enqueue smart-cutout / mask job (or sync small path)
POST   /api/stickers/{id}/approve
POST   /api/stickers/{id}/reject          # purge as required then delete row
POST   /api/stickers/{id}/request-edit    # body: { note } required
POST   /api/stickers/{id}/reprocess       # admin; regenerate derivatives from current composition revision + assets
POST   /api/stickers/{id}/attribution-claims  # signed-in; body: reason, contact, proposed label+URL, message
POST   /api/attribution-claims/{id}/approve   # admin; body: { note } required; auto-applies credit
POST   /api/attribution-claims/{id}/reject    # admin; body: { note } required

GET    /api/moderation/events             # admin; cursor pagination; filters subjectType/action

GET    /api/collections
POST   /api/collections
GET    /api/collections/{slug}
PATCH  /api/collections/{slug}
POST   /api/collections/{slug}/stickers
DELETE /api/collections/{slug}/stickers/{stickerId}  # owner; refuse if would leave 0

GET    /api/favourites
PUT    /api/favourites   # favourite; sticker favourites bump likes_count
DELETE /api/favourites   # unfavourite; sticker favourites decrement likes_count

GET    /api/sheets
POST   /api/sheets
GET    /api/sheets/{id}
GET    /api/sheets/{id}/media/{format}   # png | pdf
GET    /api/sheets/{id}/stickers         # cursor pagination

GET    /api/packs
POST   /api/packs
GET    /api/packs/{id}
GET    /api/packs/{id}/media/{format}
GET    /api/packs/{id}/stickers

# Superadmin — Flutter app version cohorts (web CMS)
GET|POST    /api/admin/app-version/groups
PATCH|DELETE /api/admin/app-version/groups/{id}
POST        /api/admin/app-version/groups/{id}/media  # multipart kind=icon|background
POST        /api/admin/app-version/binaries           # multipart platform + version + file → public APK/IPA; sets latest_version
GET|PUT     /api/admin/app-version/deep-links         # site-wide Android/iOS association config
PATCH       /api/admin/app-version/members/{userId}   # exclusive group move
GET         /api/admin/app-version/users?q=
```

`PATCH` must reject original binary replacement. Large uploads and long-running work go through handlers that return quickly and enqueue workers.

Flutter client contract: [`docs/flutter/api-contract.md`](flutter/api-contract.md). App requirements: [`docs/flutter/requirements.md`](flutter/requirements.md). Portable version module: `modules/app-version/`.

---

## 18. Hard rules (pitfalls → requirements)

1. Retain originals in `assets` → GLASS; do not keep only processed derivatives.
2. Use `media_assets` for derivatives; never three hardcoded media path columns on `stickers`.
3. Composition **document** is the SoT for framing/edits; never store Konva/Fabric/Polotno canvas JSON as the document.
4. Remix = edit from deep-copy, copy original assets on save + provenance rows — never live parent composition layers; never mutate parent assets.
5. One composition draw contract: preview ≡ export (web / Flutter / worker).
6. Composition core must remain extractable as **npm** + **Flutter** packages; do not trap semantics in Next-only modules.
7. Editor UX is **mobile-first** (touch, large targets, no hover-only).
8. Tags are entities + pivots, not CSV strings.
9. Search must include aliases/keywords path; ship FTS+trgm first; alias table ready.
10. Never trust uploads: MIME + magic bytes + limits + worker isolation.
11. Strip EXIF from generated public assets.
12. Cap GIF/video CPU/RAM/time; set queue concurrency deliberately.
13. Ownership is explicit (`created_by` / `uploaded_by` + attribution fields). Credited Blobber public profiles use `/blobbers/{slug}` (from unique CI `display_name`); permanent share links use `/blobbers/id/{id}`.
14. Couple to GLASS only through `MediaStorage`.
15. Print sheets: on-demand + cache; no combinatorial pre-generation.
16. **Enums are mandatory for maintainability:** every closed domain set must have a single `lib/` `as const` enum source; forms and APIs consume it (`.map()` options, comparisons, writes). Do not scatter hardcoded string literals for domain fields.

---

## 19. v1 checklist

### Must have

- [x] Users with `role` + `account_status` (role mirrored from Zitadel)
- [x] Zitadel-only login/logout (thin token cookies + JWKS APIs), local profile (`username` / `display_name`), blobatar avatars; profile edit via Management API
- [x] Admin member promotion (Zitadel grant via PAT) / local status management
- [x] Public browse + search (cursor; contains / filters — FTS+pg_trgm hardening optional)
- [x] Stickers with tags + primary category
- [x] `assets` + composition + composition_revisions + composition_parents tables
- [x] Media assets derivatives: image (1024) / chat (128) / thumbnail (256) / mask / gif / video as needed
- [x] Editor-required create path; 1024² document; background transparent|color
- [x] Mobile-usable web composition editor (touch, three live previews)
- [x] Remix snapshot (edit deep-copy → copy originals + `remixed_from_sticker_id` + `composition_parents`)
- [x] Smart cutout (brush + polygon; no ML auto-BG)
- [x] Consume `blob-editor` npm (`react` client + `encode` worker)
- [x] Video ≤20s; audio preserved when present
- [x] Async render/processing + admin moderation (approve / request-edit / purge-reject)
- [x] Open-queue still diffs; discard non-current-revision derivatives on approve
- [x] Shared `moderation_events` history (paginated admin UI; no retained preview images)
- [x] Tag names ALL CAPS on save
- [x] Visibility public|unlisted|private
- [x] Ownership / attribution fields (required Yes/No on create; label + source URL)
- [x] Attribution claims (signed-in) + admin Claims queue + history
- [x] GLASS-backed storage via glass-ts
- [x] Favorites + collections tables; sticker `likes_count` = favourite tally (no `sticker_likes`)
- [x] Favourites UI (`/profile/favourites`; polymorphic; stickers + collections + sheets + packs)
- [x] Collections UI (`/collections`; public; unique name/slug; tags; 1–60 items; not deletable; search)
- [x] Sticker sheets + packs (`PrintLayout` / `encodePrint` / combine) with async status
- [x] Favourite sticker sheets / packs
- [x] Collections may contain sheets / packs
- [ ] Posters, clips, and posts as first-class library types
- [ ] Mute / no-audio stickers encode as GIF ≤20s / 12 MiB
- [ ] Search tabs with page size 24
- [ ] Landing CMS featured posters and clips/posts (empty = latest)

### Should have (after Must)

- [x] Flutter editor shell consuming published Dart package and APIs exposed for Flutter app with chat keyboard optimized APIs — see [`docs/flutter/`](flutter/) (member scope; on-device WhatsApp pack export; admin stays web)
- [x] Flutter-facing REST gaps: `GET /api/stickers/{id}`, `GET /api/categories`, `GET|PATCH /api/me`, `GET /api/keyboard/stickers`, `mine`+`status` library filters
- [x] App version / cohort gates (`app_groups`, public default, exclusive membership, `GET /api/app-version/check`, superadmin CMS `/profile/app-version`) — portable `modules/app-version`
- [x] Public APK/IPA upload (superadmin) + home store/direct download links + `GET /api/app-version/download`
- [x] Gate presentation: per-cohort `heading` / `message` / optional icon + background; optional `github_url` (self-build — no guarantees)
- [x] Deep links: `deep_link_config` + `/.well-known/assetlinks.json` + `/.well-known/apple-app-site-association` + CMS form
- [x] Server composer parity hardening / golden-image tests across platforms
- [x] Tag aliases table + expansion in search
- [x] **Meilisearch** search (replace/augment PG FTS)
- [x] Related stickers

---

## 19b. Flutter app version + cohorts (locked)

- Version format: `major.minor.bugfix+build` (all integers).
- Table `app_groups`: per-cohort `min_version` / `latest_version` (+ optional store URLs / `heading` / `message` / `github_url` / icon + background object ids). Immutable default key `public`.
- `users.app_group_id` NOT NULL — **exactly one group per user**. Signup assigns `public`. Moving a user overwrites membership (CMS warns; server enforces).
- `GET /api/app-version/check?platform=android|ios&version=…`: anonymous → public policy; signed-in → user’s group. Responses: `force_update` (below min), `suggest_update` (below latest), `ok`. Payload includes `heading`, `message`, `storeUrl`, `githubUrl`, `iconUrl`, `backgroundUrl` when set. Prefer `storeUrl` for in-app update CTA.
- **Public binaries:** superadmin uploads one current APK and one current IPA for `public` only (replace prior GLASS object). Upload requires a version string and sets public `latest_version` (leaves `min_version` alone). `GET /api/app-version/download?platform=android|ios` serves the current file. Home shows public store links **and** direct APK/IPA links when present; optional `github_url` with locked copy that self-built / older checkouts are **unsupported — no guarantees**.
- **Deep links (site-wide):** singleton `deep_link_config` → `/.well-known/assetlinks.json` (Android) and `/.well-known/apple-app-site-association` (iOS). Incomplete config must not claim the domain (empty body or 404). CMS section on `/profile/app-version`.
- Superadmin CMS: `/profile/app-version` (cohorts, binaries, gate art, GitHub URL, deep-link form). Gate/cohort logic lives in portable `modules/app-version`; binary + deep-link hosting is BLOB glue.
- WhatsApp **sticker-pack** export is Flutter **on-device only** (no server pack media kinds). Website WhatsApp remains OG link-preview.

Flutter product + HTTP docs: [`docs/flutter/requirements.md`](flutter/requirements.md), [`docs/flutter/api-contract.md`](flutter/api-contract.md).

---

## 20. Platform assumptions

- App: Next.js (App Router), Node.js runtime for Route Handlers that talk to GLASS / Postgres
- Composition: portable core (TS → npm; Dart → Flutter) + web viewport (e.g. react-konva) + worker render; Flutter client **Should**
- DB: PostgreSQL via `DATABASE_URL` (Prisma migrate or equivalent); enable `pg_trgm` extension
- Queue: Postgres jobs + WSS workers (+ LISTEN/NOTIFY across app replicas); claim with `FOR UPDATE SKIP LOCKED`; local/reindex ownership via `owner_app_instance_id` + lease. Workers must run in deployment (not serverless-only for FFmpeg/ImageMagick). Ops: `GET /api/health`, `/profile/workers` — control plane, fleet, Meili probe, catalog reindex owner, job queue counts (`app_instances` / worker heartbeats)
- Search: single shared Meilisearch (no HA replicas in compose); Prisma `contains` fallback when Meili is unset or unhealthy
- Auth env: Zitadel domain + Web client id/secret + API client id (`ZITADEL_API_CLIENT_ID` audience); service-account PAT + org id + project id for Management API; callback URL aligned with `AUTH_URL`
- Session store: thin httpOnly access/refresh/id cookies (no app `sessions` table; see DBML). Identity via JWKS-verified access token — not an Auth.js session JWT
- GLASS base URL + service API key via env (not committed secrets). **Public PRISM UUID is not env** — BLOB creates it and stores it in `public_prism`. Per-user private prism UUIDs live on `users`.
- App origin (`AUTH_URL` / public site URL) and CORS on GLASS (if browser hits GLASS directly) must allow the BLOB origin; prefer proxying or signed URLs through the app when uncertain
- Deployment: web (Next.js, optionally multi-instance behind LB sharing one Postgres + one Meili) + at least one media/print worker; do not rely on Next.js alone for CPU-heavy processing. Compose split: `docker-compose.data.yml` + `docker-compose.app.yml` (root compose includes both)

---

## 20b. Posters, clips, and posts

Members pick the type at `/upload`. Wrong type: admin request-edit or reject. No reclassify.

### Posters / wallpapers

- One library. PNG ≤40 MiB, long edge ≤3840, keep original. SVG ≤8 MiB, sanitize, keep original.
- Thumbnail + optional display raster. Download is the master.
- Ratio buckets: 9:16, 16:9, 3:4, 4:3, 1:1, 21:9, else Other (~2% relative match).
- No editor, remix, or WhatsApp.

### Clips

- Video ≤90s, ≤80 MiB, long edge ≤3840, native ratio.
- Keep audio when a stream exists. No stream → silent, no unmute.
- Playback MP4 + first-frame thumbnail. Download playback MP4.

### Posts

- 1–20 PNG/JPEG/WebP slides, mixed ratios, each ≤20 MiB / ≤3840.
- Cover = slide 1. Hold-to-cycle on detail. Download a slide returns that original.

### Shared rules

- Member create, attribution, tags, category, visibility, pending review, claims, reject-purge, blobber credit.
- Keyboard tray stays stickers only. No poster/clip prints.
- Nav: web header adds Posters and Clips. Floating search blob always; stacks above Add for members. Mobile web may drop Search from the bottom nav when the floating search blob exists.
- Landing CMS `/profile/landing`: `featuredPosterIds` (6) and `featuredClipIds` (6, `clip:{id}` / `post:{id}`). Empty = latest. Home sections have a heading, Browse all, and one line of feature copy.

## 21. Domain sketch

```
USER (role, account_status, glass_private_prism_id, app_group_id → APP_GROUPS)
  ├── ASSETS (immutable originals → GLASS)
  ├── STICKERS (created_by / uploaded_by)
  │      ├── COMPOSITION
  │      │      ├── COMPOSITION_REVISIONS (document_json)
  │      │      └── COMPOSITION_PARENTS → parent compositions (remix provenance)
  │      ├── MEDIA_ASSETS → GLASS (derivatives: image/chat/thumbnail/mask/gif/video)
  │      ├── TAGS (+ aliases)
  │      ├── CATEGORY
  │      ├── LIKES
  │      ├── FAVORITES (polymorphic: sticker | collection | sheet | pack)
  │      └── COLLECTIONS (public; tags; stickers ≤60)
  └── PACKS / SHEETS (prints domain)
         ├── sticker_sheets + sheet_stickers
         ├── sticker_packs + pack_sheets
         └── encodePrint / combine → GLASS png+pdf

APP_GROUPS (cohorts; public hosts latest APK/IPA + home download links)
DEEP_LINK_CONFIG (singleton) → /.well-known assetlinks + AASA
PUBLIC_PRISM (singleton) → GLASS public PRISM UUID
```

Schema detail: `[blob-schema.dbml](blob-schema.dbml)`.

---

*End of locked v1 requirements. Changes require an explicit revision of this document and, if needed, the DBML.*