# app-version (portable Next.js module)

Cohort-based mobile app version gates for any Next.js + Postgres host.

## Contract

- Version string: `major.minor.bugfix+build` (all integers).
- Default group key: `public` (immutable; every user belongs to exactly one group).
- Gate: `client < min` → `force_update`; `min ≤ client < latest` → `suggest_update`; else `ok`.

## Port to another site

1. Copy this folder (`modules/app-version`).
2. Add tables matching the repo interface (`app_groups` + `users.app_group_id` NOT NULL FK). Seed `public` with `0.0.0+0` / `0.0.0+0` (or your first release).
3. Implement `AppVersionRepo` against your ORM (see BLOB `lib/app-version/prisma-repo.ts`).
4. Wire routes:
   - `GET /api/app-version/check` → `handleAppVersionCheck`
   - Admin CRUD → `handleListGroups` / `handleCreateGroup` / `handleUpdateGroup` / `handleDeleteGroup` / `handleAssignMember`
5. On user signup: `ensureDefaultGroup` then set `app_group_id` to public.
6. Ship a small CMS that edits min/latest per group and moves users (warn: one group only).
7. Optional host extras (BLOB): public APK/IPA slots, gate icon/background uploads, `github_url`, site-wide `deep_link_config` + `/.well-known/*` — keep those outside this portable folder.

### Deep links (BLOB host)

Operator checklist lives in the repo root [README](../../README.md#deep-links-android-app-links--ios-universal-links). Short version: fill **Deep links** on `/profile/app-version` (Android package + SHA-256 fingerprints; iOS team ID + bundle ID; optional path prefixes). BLOB then serves `/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`. Apps still need matching App Links / Associated Domains on device. Incomplete CMS → 404 association docs.

No sticker/BLOB imports inside this module — only host glue may import Prisma/auth.
