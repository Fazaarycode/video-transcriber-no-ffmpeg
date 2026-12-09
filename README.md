# 🎬 Shorts Transcriber

Upload short videos (MP4/MOV, ≤ 90 s), get AI-generated transcripts, and search them **by meaning**.

- **Upload UI** with drag & drop, client-side checks and a progress bar
- **Video list** with live status: `Pending → Transcribing → Ready` (plus `Failed`, which can be retried)
- **Transcript view** with a video player, an AI summary, click-to-seek timestamps and a **semantic search box** that highlights matching segments and words
- **Search across all transcripts**, with deep links to the exact moment in a video
- **Speech-to-text:** Gemini (`gemini-3.8-flash`). **Embeddings:** `gemini-embedding-2` + cosine similarity
- **Storage:** Cloudflare R2 holds the video files and the transcript JSON documents. Postgres holds metadata and the search index
- **Demo auth** with an `HttpOnly; Secure; SameSite=Strict` session cookie. No tokens in browser storage
- **OpenAPI 3 contract** with Swagger UI, plus backend and frontend test suites

---

## Demo access

| Username   | Password     |
| ---------- | ------------ |
| `demo`     | `demo1234`   |
| `reviewer` | `review1234` |

These are the defaults from `AUTH_DEMO_USERS` in `.env.example`. Each account sees only its own videos.

## Screenshots

All screenshots are in [`docs/screenshots/`](docs/screenshots).

| | |
| --- | --- |
| **Login** (HttpOnly cookie session)<br><img src="docs/screenshots/01-login.png" width="420"> | **Upload**: videos wait in `Pending`<br><img src="docs/screenshots/02-upload-pending.png" width="420"> |
| **Live status**: `Pending` → `Transcribing` → `Ready`<br><img src="docs/screenshots/03-status-lifecycle.png" width="420"> | **Validation**: shorts over 90 s are rejected<br><img src="docs/screenshots/04-upload-rejected.png" width="420"> |
| **Search across all transcripts**: "espresso drinks" finds "cappuccino"<br><img src="docs/screenshots/05-global-search.png" width="420"> | **Transcript + semantic search**: "what should I pack" finds "water and good boots"<br><img src="docs/screenshots/06-transcript-semantic-search.png" width="420"> |
| **Semantic + keyword highlight** with match scores<br><img src="docs/screenshots/07-transcript-keyword-highlight.png" width="420"> | **OpenAPI / Swagger UI** at `/api/docs`<br><img src="docs/screenshots/08-swagger.png" width="420"> |

---

## Quick start

Requirements: Docker with Compose v2.

```bash
cp .env.example .env      # then fill in GEMINI_API_KEY, R2_*, AUTH_JWT_SECRET (see below)
docker compose up --build
```

| What             | URL                                    |
| ---------------- | -------------------------------------- |
| App              | http://localhost:8080                  |
| Swagger UI       | http://localhost:8080/api/docs         |
| OpenAPI JSON     | http://localhost:8080/api/openapi.json |
| Health           | http://localhost:8080/api/health       |

Log in with **`demo` / `demo1234`** (or `reviewer` / `review1234`). See [Demo access](#demo-access).

**Sample data:** [`samples/`](samples) contains four short videos with speech: `hiking-trail.mp4`, `product-pricing.mov`, `garlic-pasta-recipe.mp4` and `lisbon-travel-tips.mov` (17–20 s each). It also has `too-long-100s.mp4`, which the app rejects. Try queries like *"what should I pack for the climb"*, *"espresso drinks"* or *"can I try it for free"*. None of them share a word with the transcript, but they still find the right moments.

> **No Cloudflare account?** Set `STORAGE_DRIVER=local` and leave the `R2_*` values empty. Files then go to a Docker volume through the same storage interface.

### Configuration

All variables are validated at startup ([`backend/src/config/env.ts`](backend/src/config/env.ts)). If any are missing or invalid, the app fails fast with a clear message.

| Variable | Required | How to get it |
| --- | --- | --- |
| `GEMINI_API_KEY` | ✅ | [Google AI Studio → API keys](https://aistudio.google.com/apikey) |
| `R2_ACCOUNT_ID` | with `r2` | Cloudflare dashboard → **R2** → *Account details* panel → *Account ID* |
| `R2_BUCKET` | with `r2` | **R2 → Create bucket**. Keep it private; playback uses presigned URLs |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | with `r2` | **R2 → Manage API tokens → Create API token** with *Object Read & Write* on the bucket, then copy the S3 credentials (shown once). An existing Cloudflare API token with R2 permissions also works: the access key ID is the token's ID and the secret is `sha256(token value)` |
| `AUTH_JWT_SECRET` | ✅ | `openssl rand -hex 32` |
| `AUTH_DEMO_USERS` | – | `user:pass,user2:pass2` (default `demo:demo1234`) |
| `COOKIE_SECURE` | – | `true` by default. Chrome and Firefox accept Secure cookies on `http://localhost`; set `false` only if your browser refuses them over plain HTTP |
| `STORAGE_DRIVER` | – | `r2` (default) or `local` |

Optional tuning: `UPLOAD_MAX_MB`, `UPLOAD_MAX_DURATION_SECONDS`, `SEARCH_MIN_SCORE`, `SEARCH_KEYWORD_BOOST`, `WORKER_CONCURRENCY`, `WORKER_MAX_ATTEMPTS`, `GEMINI_TRANSCRIPTION_MODEL`, `GEMINI_EMBEDDING_MODEL`.

---

## Architecture

```
 Browser ──▶ web (nginx) ── static SPA
                │  /api/* reverse proxy (same origin → cookies + no CORS)
                ▼
            api (Express) ─────────────┐        worker (Node)
             │  upload, list, status,   │         │ claim job (FOR UPDATE SKIP LOCKED)
             │  transcript, search      │         │ download video ◀── R2
             ▼                          ▼         │ Gemini STT → segments
          Postgres ◀──────────────── shared ──────┤ Gemini embeddings
          (metadata, job queue,                   │ transcript JSON ──▶ R2
           search index)                          └ index segments, mark ready
                        Cloudflare R2: videos/<id>.mp4|mov, transcripts/<id>.json
```

Four containers. Measured idle memory is about 130 MB in total, and each container has a memory cap:

| Service  | Image                  | Role                                                       | Memory cap |
| -------- | ---------------------- | ---------------------------------------------------------- | ---------- |
| `web`    | `nginx:stable-alpine`  | Serves the React build, proxies `/api`, streams uploads    | 32 MB      |
| `api`    | `node:22-alpine`       | REST API (stateless)                                       | 192 MB     |
| `worker` | same image as `api`    | Background transcription and indexing                      | 192 MB     |
| `db`     | `postgres:17-alpine`   | Tuned small (`shared_buffers=32MB`, few connections)       | 128 MB     |

### Flows

**Upload.** `POST /api/videos` (multipart). Multer streams the file to a temp file and rejects other extensions early. The service then reads the real duration straight from the MP4/MOV container (`moov/mvhd` atom, [`media-inspector.ts`](backend/src/modules/videos/media-inspector.ts), no ffmpeg needed) and rejects anything over 90 s with `422` or anything that is not a real MP4/MOV with `415`. It uploads the file to R2 and inserts a `pending` row. If the DB insert fails, the R2 object is removed. The browser also checks extension, size and duration first, for instant feedback.

**Transcription.** The `videos` table doubles as a durable job queue. Workers claim jobs with `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED)`, so any number of workers can run safely. For each job the worker:
1. downloads the video from R2,
2. uploads it to the Gemini Files API and asks `gemini-3.8-flash` for a **structured JSON** transcript (sentence-level segments with start/end seconds, language, one-line summary),
3. validates and cleans that output with zod,
4. embeds every segment (`RETRIEVAL_DOCUMENT`, 768 dims),
5. writes `transcripts/<id>.json` to **R2**,
6. stores the segments and embeddings, and marks the video `ready`, in **one transaction**.

Failures are retried with linear back-off (3 attempts by default), then the video becomes `failed` with the error message, and the user can retry it. Jobs orphaned by a crashed worker are re-queued after 5 minutes. On `SIGTERM` the worker finishes in-flight jobs (`stop_grace_period: 2m`). If the user deletes a video mid-transcription, the result is discarded and nothing is orphaned in R2.

**Status polling.** The list polls `GET /api/videos` every 3 s while any video is pending or transcribing, and stops once all are settled. The video page polls the lightweight `GET /api/videos/{id}/status`.

**Semantic search.** The query is embedded once (`RETRIEVAL_QUERY`). Each segment gets a cosine similarity score, plus a small boost (`+0.15`) when it literally contains a query word. Segments below `SEARCH_MIN_SCORE` (0.6) are dropped unless they are keyword hits. Ranking is a pure function ([`ranking.ts`](backend/src/modules/search/ranking.ts)). The UI highlights matching segments with their score, marks matching words, and lets you click a hit to seek the player.

> **Why brute-force cosine in Node rather than a vector DB?** A 90-second short has about 5–30 segments, so scanning even thousands of them takes milliseconds. Vectors are stored as `REAL[]` in the same small Postgres, so there is no extra infrastructure, and the `SegmentIndex` interface lets you swap in pgvector or a hosted vector store later without touching the search service.

**Auth.** `POST /api/auth/login` checks credentials against the configured demo users (constant-time compare) and sets a signed JWT in an `HttpOnly; Secure; SameSite=Strict; Path=/api` cookie. JavaScript can never read the token, and it is never put in `localStorage` or `sessionStorage` (a frontend test asserts this). `SameSite=Strict` plus the same-origin nginx proxy protects against CSRF.

### API

The contract lives in [`backend/openapi/openapi.yaml`](backend/openapi/openapi.yaml) and is served at `/api/docs`. A test fails if the spec is invalid or if it and the implemented routes drift apart.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/login` · `/api/auth/logout` | Start / end the cookie session |
| `GET` | `/api/auth/me` | Current user |
| `POST` | `/api/videos` | Upload (multipart `file`) → `201` `pending` |
| `GET` | `/api/videos` | List the user's videos with status |
| `GET` | `/api/videos/{id}` · `/status` | Video details · lightweight status for polling |
| `GET` | `/api/videos/{id}/transcript` | Transcript (read from R2), `409` until ready |
| `GET` | `/api/videos/{id}/search?q=` | Semantic search within one transcript |
| `GET` | `/api/search?q=` | Semantic search across all of the user's transcripts |
| `GET` | `/api/videos/{id}/media` | `302` to a presigned R2 URL (supports range requests) |
| `POST` | `/api/videos/{id}/retry` | Re-queue a failed video |
| `DELETE` | `/api/videos/{id}` | Delete the row, the video and the transcript in R2 |

Errors always have the shape `{ "error": { "code", "message", "details?" } }`.

---

## Code organisation

### Backend (`backend/`): Node 22, TypeScript, Express 5

```
src/
  server.ts / worker.ts     entry points (API process, worker process)
  container.ts              composition root: the only place that picks concrete classes
  app.ts                    Express app factory (no I/O, so tests can build it)
  config/env.ts             zod-validated configuration
  db/                       pool, transactions, forward-only migrations
  modules/
    auth/                   AuthService, SessionTokenService, cookie middleware
    videos/                 model, repository port + Pg adapter, upload & video services, DTOs, routes
    transcription/          queue port + Pg adapter, transcript store (R2), processor, worker
    search/                 ranking (pure), SegmentIndex port + Pg adapter, SearchService, routes
  providers/
    storage/                ObjectStorage port → R2ObjectStorage | LocalObjectStorage
    ai/                     Transcriber / Embedder ports → GeminiTranscriber | GeminiEmbedder
  shared/                   AppError hierarchy, logger, error middleware
test/                       in-memory fakes, fixtures (synthetic MP4/MOV), API, contract & Postgres tests
```

How the SOLID principles show up:

- **Single responsibility.** Routes only parse input and map output. Services hold the use cases. Adapters do the I/O. Ranking and parsing are pure functions.
- **Open/closed.** New storage or AI vendors plug in as new adapters. Services don't change.
- **Liskov substitution.** The in-memory fakes and the Postgres/R2/Gemini adapters satisfy the same contracts, and the same service tests run against either.
- **Interface segregation.** `VideoRepository` (user CRUD), `TranscriptionJobQueue` (worker) and `SegmentIndex` (search reads) are separate ports, even though Postgres backs all three.
- **Dependency inversion.** Services depend on interfaces and receive implementations through constructors, wired up in `container.ts`.

### Frontend (`frontend/`): React 19, Vite, TanStack Query, Tailwind, following [bulletproof-react](https://github.com/alan2207/bulletproof-react)

```
src/
  app/                 providers, router, route components (composes features)
  features/
    auth/              login form
    videos/            upload, list, status badge, player, polling hooks, file validation
    transcripts/       transcript view + in-video semantic search
    search/            cross-video search
  components/          shared UI (button, card, input, highlighted text, layout)
  lib/                 api client (axios, withCredentials), react-query, auth hooks + ProtectedRoute
  config/ types/ utils/
  testing/             MSW mock API, test utilities
```

ESLint enforces the bulletproof dependency rule (`shared → features → app`). A feature can't import from another feature. Features are composed in `src/app/routes`.

---

## Testing

```bash
# Backend: unit, service, HTTP (supertest) and OpenAPI contract tests
cd backend && npm ci && npm test

# Backend: plus Postgres adapter integration tests (queue locking, retries, transactions)
docker run --rm -d --name pg-test -p 5433:5432 -e POSTGRES_PASSWORD=test postgres:17-alpine
TEST_DATABASE_URL=postgres://postgres:test@localhost:5433/postgres npm test
docker rm -f pg-test

# Frontend: components and user flows against an MSW mock of the API
cd frontend && npm ci && npm test && npm run lint && npm run typecheck
```

| Suite | What it covers |
| --- | --- |
| `ranking.test.ts` | cosine similarity, stopwords and stemming, thresholds, keyword boost |
| `media-inspector.test.ts` | MP4/MOV duration (mvhd v0/v1, `moov` after `mdat`), invalid and truncated files |
| `transcription-response.test.ts` | parsing and cleaning model output, `MM:SS` timestamps, malformed JSON |
| `gemini-embedder.test.ts` | one vector per text, query vs document task types |
| `video-upload.service.test.ts` | 90 s limit, formats, storage rollback when the DB fails |
| `transcription.processor/worker.test.ts` | full pipeline, transcript saved to storage, retries, failure, graceful stop |
| `api.test.ts` | auth cookie flags, protected routes, upload limits, per-user isolation, transcript, search, retry, delete |
| `openapi.test.ts` | spec is valid and documents exactly the implemented routes |
| `postgres.integration.test.ts` | no double-claiming under concurrency, transactions, back-off, stale-job recovery |
| frontend `*.test.tsx` | login and redirect, no web storage, upload validation, status list, retry/delete, semantic highlight, deep links |

---

## Local development without Docker

```bash
docker run -d --name shorts-dev-db -p 5432:5432 \
  -e POSTGRES_USER=shorts -e POSTGRES_PASSWORD=shorts -e POSTGRES_DB=shorts postgres:17-alpine

cd backend && npm ci
set -a && source ../.env && set +a
export DATABASE_URL=postgres://shorts:shorts@localhost:5432/shorts
npm run dev            # API on :4000 (terminal 1)
npm run dev:worker     # worker       (terminal 2, same env)

cd frontend && npm ci && npm run dev   # Vite on :5173, proxies /api → :4000
```

---

## Trade-offs and next steps

- **Upload path.** Files pass through the API, which validates the real container duration before anything reaches storage. At larger scale I'd switch to direct-to-R2 presigned uploads plus validation in the worker.
- **Vector search** is brute force over Postgres arrays. That's right for this data size; pgvector or a hosted vector store can replace it behind `SegmentIndex`.
- **Status updates** use polling (simple and robust behind proxies). Server-Sent Events would cut requests if there were many concurrent users.
- **Auth** is a demo: fixed users from configuration. `AuthService` is the single class to replace with a real identity provider.
- **Speech-to-text quality** depends on the model. In testing it occasionally misheard words (e.g. "next Monday" became "next month"). The model is configurable through `GEMINI_TRANSCRIPTION_MODEL`.
