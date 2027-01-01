# BLOB

Public sticker library (Next.js). Phase 1: home shell, Zitadel-only auth (roles via Management API + claim mirror), profile edit, admin users/uploads, Glass profile uploads.

## Stack

- Next.js (App Router) + Tailwind v4
- Zitadel OIDC/PKCE (website) + JWKS-verified access tokens (APIs); service-account PAT for roles/profile
- PostgreSQL + Prisma
- Meilisearch (keyword + hybrid + multimodal search; Prisma `contains` fallback if unset)
- Object storage: [glass-ts](https://www.npmjs.com/package/glass-ts)
- Avatars: [blobatar](https://blobatar.dev/) from `username`
- Optional: Ollama (text embed, vision captions, agentic search), remote encode/enrich workers, self-hosted CLIP REST for Meili image search

See [docs/blob-requirements.md](docs/blob-requirements.md), [docs/style-guide.md](docs/style-guide.md), [docs/docker.md](docs/docker.md).

## Quick start

```bash
cp .env.example .env   # fill Zitadel (incl. API client id), DB, MEILI_MASTER_KEY
docker compose up -d --build   # data (db/meili/backups) + app via include
```

Split hosts (shared DB/Meili, app replicas behind a LB): see [docs/docker.md](docs/docker.md). Health: `GET /api/health`.

Or local app + Docker DB (+ Meili if you want search):

```bash
docker compose -f docker-compose.data.yml up -d
# or: docker compose up -d db meilisearch
npm install
npx prisma migrate deploy
npm run dev
```



## Scripts


| Command                   | What                                              |
| ------------------------- | ------------------------------------------------- |
| `npm run dev`             | Next + worker WSS (`tsx server.ts`)               |
| `npm run build` / `start` | Production                                        |
| `npm run worker`          | Remote-style worker process (needs `.env.worker`) |
| `npm test`                | Vitest                                            |
| `npm run db:migrate`      | `prisma migrate deploy`                           |
| `npm run db:restore`      | Restore from `storage/backups/postgres`           |




## Zitadel console

Register **two** apps in the same project:

1. **Web** (PKCE) — website login (`ZITADEL_CLIENT_ID`)
   - Redirect URI: `{AUTH_URL}/api/auth/callback/zitadel`
   - Post-logout URI: `{AUTH_URL}/api/auth/logout/callback`
   - Auth method: Authorization Code + PKCE (Web)
2. **API** — resource server audience (`ZITADEL_API_CLIENT_ID`)
   - BLOB verifies access tokens via Zitadel JWKS (`iss` + `aud` = API client id)

Website stores thin httpOnly cookies (access / refresh / id-for-logout only). External clients (Flutter, etc.) register their own PKCE app in the same project, set **Token Settings > Auth Token Type** to **JWT** (BLOB answers 401 to opaque bearer tokens), request the project audience scope, call BLOB APIs with `Authorization: Bearer <access_token>`, and refresh against Zitadel themselves.

- Project roles: `user`, `member`, `admin`, `superadmin` (BLOB creates them via PAT if missing)
- Service account with PAT + org/project manager rights for Management API (`ZITADEL_SERVICE_PAT`, `ZITADEL_ORG_ID`, `ZITADEL_PROJECT_ID`)



## Glass

Set `GLASS_API_URL` and `GLASS_API_KEY`. The app creates its public PRISM on first approve and stores it in `public_prism` (not env). Members upload to a per-user private prism; admins moderate at `/profile/pending` (approve / request edit / reject). Manage users lives at `/profile/users`.

## Deep links (Android App Links + iOS Universal Links)

BLOB serves association files from CMS config (not env). Incomplete config returns **404** so a half-filled form does not claim the domain.

1. **CMS** — superadmin → `/profile/app-version` → **Deep links** section. Save:
   - **Android:** package name (e.g. `com.example.blob`) + one or more **SHA-256 cert fingerprints** (Play App signing cert and/or upload key; hex with or without colons, one per line).
   - **iOS:** Apple **Team ID** + **bundle ID** (forms `TEAMID.bundle.id` in AASA).
   - **Path prefixes** (optional): one per line; default `*` (all paths). Narrow if you only want specific routes (e.g. `/stickers/*`).
2. **Public HTTPS origin** must match what the apps declare (`AUTH_URL` / the live site host). Apple and Google fetch:
   - `https://<host>/.well-known/assetlinks.json`
   - `https://<host>/.well-known/apple-app-site-association` (`Content-Type: application/json`, no redirect if you can avoid it)
3. **Native apps** (Flutter / store builds — not configured in this repo):
   - **Android:** `intent-filters` with `android:autoVerify="true"` for `https` + your host; same package name; signing cert must match a fingerprint in CMS.
   - **iOS:** Associated Domains entitlement `applinks:<host>`; same team + bundle as CMS.
4. **Verify:** open the two `/.well-known/…` URLs in a browser after save; use Google’s [Statement List Generator / Debugger](https://developers.google.com/digital-asset-links/tools/generator) and Apple’s AASA validator / device Settings → Developer → Universal Links diagnostics when available.

App version cohorts, APK/IPA uploads, and gate copy live on the same `/profile/app-version` page. See [docs/blob-requirements.md](docs/blob-requirements.md) §19b.

## Search (Meilisearch + optional Ollama / workers)

Site search is Meilisearch-first (`/search`, landing bar, library pages). If `MEILI_HOST` / `MEILI_MASTER_KEY` are missing or Meili errors, APIs fall back to Prisma `contains`.

### Setup matrix


| Layer                 | Env                                                                                      | What you get                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Prisma only**       | Leave `MEILI_HOST` empty | Plain text search over every type. No facets, hybrid, or image search. |
| **Meili keyword**     | `MEILI_HOST`, `MEILI_MASTER_KEY` (compose starts `meilisearch`) | Full-text, facets and ranking. Items are searchable as soon as their content is approved. |
| **+ Ollama text**     | `OLLAMA_BASE_URL`, `OLLAMA_EMBED_MODEL=nomic-embed-text`                                 | Hybrid / semantic text search (Meili `ollama` embedder).                                                                  |
| **+ Ollama auth**     | `OLLAMA_API_KEY` + `docker-compose.proxy.yml` on Ollama host                             | Bearer proxy on `:11435` → local Ollama `:11434` (optional; see below).                                                   |
| **+ AI captions**     | `OLLAMA_MODEL=qwen3.5:4b` (+ worker or local) | Captions for stickers, posters, clips and posts → admin review → richer search. |
| **+ CLIP multimodal** | `MEILI_MULTIMODAL_URL`, `MEILI_MULTIMODAL_MODEL` + `docker-compose.clip.yml` on GPU host | Meili native text→image / image→image (`media` search).                                                                   |
| **+ Agent**           | Same `OLLAMA_MODEL` | `/search` Agent mode: searches with tools, answers briefly, can suggest saving results, and shows a helpline note when someone seems to be struggling. |
| **+ Speech**          | `WHISPER_BASE_URL`, `WHISPER_API_KEY` | Clip speech becomes searchable after review. It is never shown publicly. |
| **InstantSearch UI**  | `NEXT_PUBLIC_MEILI_HOST`, `NEXT_PUBLIC_MEILI_SEARCH_KEY` | Browser typeahead; otherwise `/api/search?suggest=1`. The key must allow `search` on all six indexes. |


Compose always runs Meili when you `docker compose up`. Generate a master key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# → MEILI_MASTER_KEY=...
```



### End-to-end search setup (blob app + Ollama host + CLIP)

**1. Blob app host** (this repo’s main compose — Next, Postgres, Meili):

```bash
cp .env.example .env
# fill Zitadel (Web + API client ids), DB, GLASS, AUTH_URL
# MEILI_MASTER_KEY=<generated>
# MEILI_HOST=http://meilisearch:7700   # inside compose; use http://localhost:7700 for host-run app
docker compose up -d --build
```

**2. AI host.** The quick way sets up Ollama and Whisper together, behind one key:

- Apple Silicon Mac: `./ai-host/mac-setup.sh`
- Linux with NVIDIA: `docker-compose.ai.yml` (also runs CLIP)

See [docs/docker.md](docs/docker.md#ai-host). Or set up each service by hand (same machine for Ollama + CLIP — e.g. `ollama.example.com`):

```bash
# Ollama 0.31.2 or newer, already running; pull models used by Blob
ollama pull nomic-embed-text
ollama pull qwen3.5:4b

# CLIP server from this repo (copy clip-server + compose file, or clone the repo)
# Needs NVIDIA Container Toolkit + driver (compose uses runtime: nvidia, not gpus: all —
# avoids "failed to discover GPU vendor from CDI" on older toolkit setups).
# Install: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
nvidia-smi   # host driver ok?

cp .env.clip.example .env.clip
docker compose -f docker-compose.clip.yml up -d --build
curl -s http://127.0.0.1:8081/health
# optional smoke embed:
curl -s http://127.0.0.1:8081/v1/embeddings \
  -H 'Content-Type: application/json' \
  -d '{"model":"openclip-vit-b-32","input":[{"text":"angry cat sticker"}]}'
```

If CLIP still fails with `unknown runtime nvidia` or CDI/GPU vendor errors, re-run the `nvidia-ctk` + Docker restart above. CPU-only fallback (slow): set `CLIP_DEVICE=cpu` in `.env.clip`, then `docker compose -f docker-compose.clip.yml -f docker-compose.clip.cpu.yml up -d --build`.

Put HTTPS in front of services on that host, e.g. `https://ollama.example.com` → `127.0.0.1:11434`, `https://clip.example.com` → `127.0.0.1:8081`.

**Optional — Ollama auth proxy** if the host is reachable beyond localhost. Ollama has no API keys of its own: leave Ollama on its default `:11434` (prefer loopback), run `[ollama-auth-proxy](ollama-auth-proxy/)` via `[docker-compose.proxy.yml](docker-compose.proxy.yml)` on `:11435`, and point public TLS at **11435**.


| Port              | Role                                                                    |
| ----------------- | ----------------------------------------------------------------------- |
| `127.0.0.1:11434` | Ollama (unchanged default; keep off the public interface)               |
| `0.0.0.0:11435`   | Auth proxy → forwards to `127.0.0.1:11434` only with a valid Bearer key |


```bash
# Ollama on 11434, loopback only
OLLAMA_HOST=127.0.0.1:11434 ollama serve
# systemd: Environment=OLLAMA_HOST=127.0.0.1:11434

cp ollama-auth-proxy/.env.proxy.example .env.proxy
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# → OLLAMA_PROXY_API_KEYS=<hex>[,more,keys]
docker compose -f docker-compose.proxy.yml up -d --build

# smoke against the proxy port (401 without key)
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:11435/api/tags
curl -s -H "Authorization: Bearer <key>" http://127.0.0.1:11435/api/tags | head
```

TLS: `https://ollama.example.com` → `127.0.0.1:11435`. Put the same hex in Blob `OLLAMA_API_KEY`.

**3. Wire Blob → Ollama + CLIP** (blob `.env`):

```bash
OLLAMA_BASE_URL=https://ollama.example.com   # → :11434 direct, or → :11435 if using the proxy
# OLLAMA_API_KEY=<key>                       # required when proxy is in front
OLLAMA_EMBED_MODEL=nomic-embed-text
OLLAMA_MODEL=qwen3.5:4b
# Remove old OLLAMA_VISION_MODEL / OLLAMA_AGENT_MODEL lines: they override OLLAMA_MODEL

WHISPER_BASE_URL=http://ai-host:11436        # optional, clip speech
# WHISPER_API_KEY=<key>

MEILI_MULTIMODAL_URL=https://clip.example.com
MEILI_MULTIMODAL_MODEL=openclip-vit-b-32
# MEILI_MULTIMODAL_API_KEY=   # if CLIP_API_KEY set in .env.clip
```

Restart app (and ensure Meili can egress to those URLs). Meili also fetches sticker `previewUrl`s on `AUTH_URL` when building image embeddings.

**4. Optional workers** on GPU or elsewhere — `.env.worker` with the `*_enrich` types in `WORKER_CAPABILITIES` and the same `OLLAMA_*` / `WHISPER_*` / Glass keys. See Flow C below.

**5. Smoke the product path**

1. Upload a sticker, poster, clip or post → admin **content approve** (searchable now) → caption job → **Search meta review** → approve (AI text searchable).
2. `/search?q=…` Hybrid — keyword + Ollama text vectors.
3. `/search` Image mode — upload a picture (needs CLIP).
4. Sticker detail — related + popularity.

On a **GTX 1060 6GB**, CLIP idle-unloads after 5 minutes by default so Ollama can reclaim VRAM. Avoid running vision caption and CLIP embed at the same instant.

More CLIP ops detail: [docs/docker.md](docs/docker.md#self-hosted-clip-docker-composeclipyml).

### Popularity

For each sticker:

`popularityScore = likesCount + collectionMembershipCount + printMembershipCount`

Updated on favourite toggle, collection membership, and sheet/pack membership. Synced to Meili as a sortable attribute (no re-embed).

### How AI text gets into search

1. An admin approves content. It is searchable straight away by title, description and tags.
2. The app queues a caption job for its type. A capable worker takes it, or the app runs it itself.
3. The draft waits in **Search meta review** (`/profile/pending`). Search never uses drafts.
4. On approval the item is reindexed, along with collections, sheets and packs that contain it.

| Type    | Job             | What the model sees                                  |
| ------- | --------------- | ---------------------------------------------------- |
| Sticker | `search_enrich` | The image, or 6 frames                               |
| Poster  | `poster_enrich` | Display image at 1024 px                             |
| Clip    | `clip_enrich`   | 9 frames, plus speech from Whisper when it has audio |
| Post    | `post_enrich`   | Every slide, merged into one caption                 |

A failed or repeated caption never removes approved text. Without Ollama, step 2 fails and items stay searchable by their human-written text.

**Workers:** mint a key at `/profile/workers`, copy `.env.worker.example` to `.env.worker`, then `docker compose -f docker-compose.worker.yml up -d --build`. Leave the `*_enrich` types out of `WORKER_CAPABILITIES` on machines that should only encode. Workers take encodes before captions.

### Upgrading to one model for every type

1. Set up the AI host and confirm Ollama, Whisper and CLIP are green in `/profile/workers`.
2. In `.env`, set `OLLAMA_MODEL` and remove `OLLAMA_VISION_MODEL` and `OLLAMA_AGENT_MODEL`. Add the new job types to `WORKER_CAPABILITIES` if you set it.
3. Record a baseline: `node scripts/search-quality.mjs cases.json --save before.json`.
4. Deploy the app and workers together, then run a catalog reindex from `/profile/logs`.
5. Compare search with `--compare before.json`, and read `npx tsx scripts/compare-captions.ts > captions.md`.
6. If both look good, press **Redo all captions** in `/profile/logs` at a quiet time. Every draft still needs approval.

To go back, set `OLLAMA_VISION_MODEL` and `OLLAMA_AGENT_MODEL` to the old models.

### User-facing search modes (`/search`)


| Mode              | Needs                        |
| ----------------- | ---------------------------- |
| Keywords          | Meili (or Prisma fallback)   |
| Hybrid / Semantic | Meili + Ollama embed         |
| Image             | Meili + CLIP multimodal REST |
| Agent             | Meili + Ollama (`OLLAMA_MODEL`) |


Landing search submits to `/search`. Sticker detail shows related hits (Meili semantic when available) and popularity breakdown.