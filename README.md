# RenderFlow

AI marketing studio and social scheduler. A business sets up a brand and a campaign
goal; AI produces captions, posters and short reels; the user approves, and a worker
publishes to social platforms on schedule. Usage is credit based — new accounts get
**50 free credits**, credits are reserved before work starts and refunded if
generation fails.

> **Status: 9 of 12 phases shipped** (0–5, 7, 8, 11), 3 partial (6, 9, 10). The
> credit engine, studio APIs, generation pipeline, scheduling, publishing, the
> browser frontend, the reliability layer and the festival marketing generator
> are built. The full browser journey passes locally (14/14, Chromium and a Pixel
> 7 viewport) and runs in CI against compose; chaos R1–R5 includes a real SIGKILL
> and passes without a broker.
>
> The remaining gaps are deliberately unverified rather than quietly counted as
> done: no real AI provider or social platform has been called, and no Grafana
> panel has rendered because this environment has no Docker daemon. See
> [`PHASES.md`](./PHASES.md) for the per-phase table and
> [`PROJECT.md`](./PROJECT.md) §12 for the plan and §13 for the test matrix.
> Production blockers such as alert delivery and unverified email are listed in
> [`SECURITY.md`](./SECURITY.md) and [`OPERATIONS.md`](./OPERATIONS.md).

## Production documentation

- [`FUNCTIONALITY.md`](./FUNCTIONALITY.md) — what the product and platform can do today.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — components, data flow, credit rules, jobs and scaling.
- [`SECURITY.md`](./SECURITY.md) — threat model, controls and launch blockers.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — build, migrate, deploy and smoke-test.
- [`OPERATIONS.md`](./OPERATIONS.md) — monitoring, alerts, incidents and runbooks.
- [`docs/README.md`](./docs/README.md) — index of runbooks and evidence.

---

## Architecture

**Modular monolith (NestJS) + separate worker processes, connected by Redis/BullMQ
and a transactional outbox.** Not microservices: credits need atomic DB transactions,
and one deployable is far easier to demo and reason about.

```mermaid
flowchart TB
  subgraph clients
    WEB["apps/web<br/>Next.js dashboard"]
    MOB["apps/mobile<br/>(future)"]
  end

  subgraph sdk
    SDK["packages/api-client<br/>typed SDK from OpenAPI"]
  end

  subgraph api["apps/api — NestJS modular monolith"]
    AUTH["auth / users"]
    DOM["brands / campaigns / posts"]
    CR["credits"]
    JOB["jobs / outbox"]
    SCH["schedule / social-accounts"]
    ANA["analytics / notifications / admin"]
  end

  DB[("PostgreSQL<br/>source of truth + outbox")]
  REDIS[("Redis<br/>BullMQ + pub/sub")]
  S3[("S3 / MinIO<br/>assets, videos")]

  subgraph workers
    RELAY["outbox-relay"]
    CW["content-worker<br/>(LLM)"]
    MW["media-worker<br/>(image, TTS, FFmpeg)"]
    PW["publisher-worker"]
    AW["analytics-worker"]
    RP["reaper<br/>crash recovery"]
  end

  WEB -->|REST + SSE| SDK
  MOB -.->|same SDK| SDK
  SDK --> API
  API --> DB
  API --> S3
  RELAY -->|poll SKIP LOCKED| DB
  RELAY -->|push| REDIS
  REDIS --> CW & MW & PW & AW
  CW & MW & PW & AW --> DB
  CW & MW --> S3
  RP -->|sweeps stuck jobs| DB
  RP --> REDIS
```

### Why this shape

| Decision                            | Reason                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modular monolith, not microservices | Credits need multi-statement transactions and a single schema. Modules communicate via events, so any of them can be extracted later without a rewrite. |
| Separate worker _processes_         | Rendering and LLM calls are slow and bursty. Keeping them out of the API request path is what lets the API stay responsive and scale independently.     |
| Transactional outbox                | A DB write and its event commit together. `outbox-relay` pushes to BullMQ afterwards. If Redis is down, events wait in Postgres instead of being lost.  |
| Redis is never the source of truth  | Schedules and job state are persisted in Postgres, so Redis loss is recoverable.                                                                        |
| Shared typed SDK                    | `apps/web` and any future mobile app consume one generated client, so neither can drift from the API contract.                                          |

---

## Repository layout

```
apps/
  web/                  Next.js dashboard (App Router)
  api/                  NestJS modular monolith — all HTTP
  content-worker/       LLM tasks
  media-worker/         image, TTS, FFmpeg
  publisher-worker/     social publishing
  analytics-worker/     metrics sync
  outbox-relay/         outbox → BullMQ
  reaper/               stuck-job recovery + reconciliation
libs/
  common/               DTOs, enums, event contracts, zod schemas, queue names
  db/                   Drizzle schema, client, migrations
  queue/                BullMQ factories, retry presets
  storage/              S3 abstraction
  email/                shared transactional email transports
  observability/        pino logger, prometheus metrics, process lifecycle
packages/
  api-client/           typed SDK generated from the API OpenAPI document
tests/                  e2e, integration, chaos
docs/                   runbooks (backup/restore, index review, load testing)
infra/                  docker, grafana, prometheus, scripts
```

Dependencies flow one way: `apps/* → libs/*` and `packages/*`, never the reverse.
Apps never import each other; they share `libs/common` or talk over queues.

---

## Getting started

### Prerequisites

- Node **22+** (tested on 24)
- pnpm **12+** (via `corepack enable`)
- Docker with Compose v2

### Setup

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres redis minio minio-init mailhog
pnpm db:migrate
pnpm db:seed                # pricing_rules; without it generation returns 500
pnpm build
```

### Run

```bash
pnpm dev                    # all apps via turbo; loads .env automatically
pnpm db:migrate             # once, before the first compose boot
docker compose up --build   # full stack: api, web, and every worker
```

The compose stack reads JWT and token-encryption secrets from the root `.env`
through Compose interpolation; it also requires `GF_SECURITY_ADMIN_USER`,
`GF_SECURITY_ADMIN_PASSWORD` and `SLACK_WEBHOOK_URL` for every command, even when
the observability profile is off. `.env.example` has local-only placeholders;
use a real webhook and a generated Grafana password before exposing port 3001.
The API and web ports are the only ones published (4000 and 3000).
Infrastructure-only work still uses the narrower command in Setup.

`pnpm dev` watches the TypeScript sources directly. The API and workers run under
`ts-node`, because Nest's decorator-based DI needs `emitDecoratorMetadata`, which
Node's built-in type stripping does not emit. Each app starts through
`scripts/dev-server.mjs`, which passes `--no-experimental-strip-types` only on the
Node versions that accept it (22.6+), so a run on an older runtime starts instead
of dying with `node: bad option`. The root `.env` is loaded with
Node's `--env-file-if-exists`, so a value already exported in your shell still
wins.

The `.env` you copy is the HOST configuration: it points `DATABASE_URL` and
`REDIS_URL` at `localhost`, because `pnpm dev` runs outside Docker. The compose
services do not read those values - `docker-compose.yml` gives every container
its own `postgres:5432` / `redis:6379` URLs.

| Service        | URL                                                 |
| -------------- | --------------------------------------------------- |
| Public landing | http://localhost:3000                               |
| Web dashboard  | http://localhost:3000/dashboard                     |
| API            | http://localhost:4000/api/v1                        |
| Health         | http://localhost:4000/health/live · `/health/ready` |
| Metrics        | http://localhost:4000/metrics                       |
| MinIO console  | http://localhost:9001                               |
| MailHog        | http://localhost:8025                               |
| Grafana        | http://localhost:3001                               |

The landing page is server-rendered and needs no session; the application shell
starts at `/dashboard`. Explore the campaign at `/examples`, read the workflow
at `/how-it-works`, or visit `/faq`. Sign-in and registration share the same
account layout as password recovery and email verification.

The app follows the OS colour scheme until you choose Light or Dark in the
sidebar. That choice is stored in this browser and applied by a pre-paint script,
so reloads do not flash the wrong palette. The public marketing pages remain
deliberately light; the toggle applies to the product shell and its panels.

### Commands

```bash
pnpm lint          # eslint (type-aware, strict)
pnpm typecheck     # tsc --noEmit across the workspace
pnpm test          # unit
pnpm test:coverage # unit + coverage gates
pnpm test:int      # integration, against a real Postgres
pnpm test:int:coverage # integration + coverage gate (what CI runs)
pnpm test:e2e      # Playwright against a running web + API (pnpm dev or compose)
pnpm test:chaos    # tests/chaos/run.sh — R1-R5, real SIGKILL, no Redis
pnpm backup:check  # restore drill; needs DATABASE_URL and RESTORE_DATABASE_URL
# load test (k6 is not a package dependency): BASE_URL=... k6 run tests/load/api-read.js
```

---

## The credit system

Credits are the part of this project worth reading first.

1. **Signup grants 50 credits**, once per user, in the same transaction that creates
   the user. A unique constraint on `(user_id, 'SIGNUP_BONUS')` makes a duplicate
   grant impossible.
2. **Wallet = `available` + `reserved`**, both integers with a `CHECK (>= 0)`.
3. **Reserve before work.** Credits move `available → reserved` atomically with job
   creation and an outbox event, in one transaction. Insufficient balance means HTTP
   `402 INSUFFICIENT_CREDITS` and _nothing is created_.
4. **Capture on success** — `reserved` is released and the credits are spent.
5. **Refund on failure** — after retries are exhausted or on a permanent error,
   `reserved → available`, idempotent via `UNIQUE(reference_type, reference_id, entry_type)`.
   `POST /jobs/:id/cancel` uses the same guarded settlement with a `CANCELLED`
   terminal status, so a user can reclaim a reservation without waiting for the
   worker; a captured job is never refunded.
6. **Only `libs/credits` may write to `wallets` or `credit_ledger`.** No other module
   runs SQL against those tables.
7. **Every movement is an append-only ledger row.** Wallet columns are caches, and
   `reconcile()` compares them to the ledger **per bucket**, because a single
   `SUM(amount)` cannot express two buckets:

   ```
   available = SUM(SIGNUP_BONUS, PURCHASE, ADJUSTMENT, REFUND) + SUM(RESERVE, EXPIRY)
   reserved  = -SUM(RESERVE, REFUND) + SUM(CAPTURE)
   ```

   `available + reserved == SUM(ledger)` is **not** the invariant - reserving moves
   credits between buckets without changing the total, so a total-based check
   passes while the wallet is wrong. `PROJECT.md` §5.10 has the arithmetic. The
   endpoint exists; nothing schedules it hourly yet (`PROJECT.md` Phase 5 gaps).

Pricing lives in the `pricing_rules` table, never in code and never on the client.
The table below is what `pnpm db:seed` inserts; the live rows win, and the public
pricing page reads them from `GET /credits/pricing` rather than restating this:

| Action                                | Credits |
| ------------------------------------- | ------- |
| Content plan (7-day calendar)         | 2       |
| Caption + hashtags set                | 1       |
| Poster / photo                        | 5       |
| Carousel (up to 5 images)             | 15      |
| Reel ≤ 15 s                           | 30      |
| Reel 16–30 s                          | 50      |
| Festival poster + caption             | 6       |
| Festival poster + caption + 15 s reel | 36      |
| Regenerate one scene                  | 8       |
| Caption translation                   | 1       |

Publishing and scheduling are free. Only generation costs credits.

```
signup ──► available:50
reserve(30) ──► available:20, reserved:30
  success ──► reserved:0                  (CAPTURE)
  failure ──► available:50, reserved:0    (REFUND)
  cancel  ──► available:50, reserved:0    (REFUND, status CANCELLED)
```

### Festival marketing

The campaign screen has a **Festival campaign** flow: choose Diwali, Christmas,
New Year or another published occasion, pick a template, describe the offer and
CTA, choose English/Hindi/Both, and optionally add a 15-second reel. The server
quotes the price, reserves credits atomically with the post and outbox event, and
the existing workers run `PLAN → SCRIPT → IMAGE` (plus `RENDER` for a reel). The
finished caption, hashtags, poster and reel are attached to a new post in the
campaign, ready for approval and scheduling.

The implementation adds no workers or queues. `FESTIVAL_IMAGE` and
`FESTIVAL_REEL` are job kinds on the existing stage machine; the template and
brand are snapshotted into the job payload so an edit during generation cannot
change the output. The catalogue lives in `festival_occasions` and
`festival_templates`; `pnpm db:seed` inserts the demo set. Poster and reel
rendering uses ffmpeg and needs `fonts-dejavu-core` (installed in the worker
image). A missing font is a permanent failure, not a blank poster.

---

## Reliability mechanisms

The thesis of this system: **a crash at any point must never lose a job, double
charge, or double post.**

- **Transactional outbox** — DB write and event commit together; the relay publishes.
- **Heartbeat + lease** — a worker holds `locked_until = now() + 2m`, renewed every 30 s.
- **Reaper** (leader-locked, every 60 s) — recovers expired leases, re-enqueues
  orphaned `PENDING` jobs, reconciles `PUBLISHING` jobs against the platform.
- **Checkpointing** — each stage writes to S3 and `job_checkpoints`; a retry resumes at
  the first incomplete stage instead of redoing expensive work.
- **Idempotency at three levels** — `Idempotency-Key` on requests, unique keys on
  ledger rows, and an `external_post_id` check before any publish is retried.
- **DLQ + admin replay** — exhausted jobs are inspectable and replayable.
- **Graceful shutdown** — SIGTERM drains in-flight work before exit.
- **Backup/restore drill** — `docs/backup-restore.md` and
  `scripts/backup-restore-check.sh` dump a database, restore it into a scratch
  database, and hash every table. CI runs it after the integration suite.
- **Token safety** — social tokens encrypted at rest (AES-256-GCM), never logged.

---

## Chaos testing

`tests/chaos/run.sh` automates R1–R5 (`PROJECT.md` §13.3) against a disposable
Postgres database. R1–R4 reproduce the state a dead worker leaves behind. R5
spawns a real worker, SIGKILLs it inside SCRIPT, waits for the lease to expire,
and resumes the job in a second process. It needs no Redis: the queue message is
the outbox event the relay would publish. Forty assertions print PASS/FAIL.

```bash
pnpm test:chaos
```

---

## Testing

| Layer       | Tool                  | Scope                                          |
| ----------- | --------------------- | ---------------------------------------------- |
| Unit        | Jest                  | credit math, state machines, pricing, adapters |
| Integration | Jest + Testcontainers | real Postgres/Redis; credit and queue logic    |
| Concurrency | Jest + `Promise.all`  | races on credits and publishing                |
| Chaos       | Bash + real Postgres  | SIGKILL, lease expiry, reaper requeue, SIGTERM |
| E2E         | Playwright            | real user journeys against compose             |
| Load        | k6                    | public read throughput (manual; not in CI)     |

Coverage gates: unit ≥ 80 % overall and ≥ 90 % lines for the stage machine;
integration ≥ 70 % overall and ≥ 85 % lines for `libs/credits`. The full enforced
table is in `PROJECT.md` §13.6, and a test fails CI if the spec and Jest configs
ever disagree. Mocks are used for every external API — tests never call a real
provider.

Current: **1247 unit tests** (98 suites), **550 integration tests** (31 suites),
**40 chaos assertions** and 14/14 browser journeys passing. Unit coverage is
88.46 % lines / 81.32 % branches; integration coverage is 88.24 % lines / 72.20 %
branches.

---

## Configuration

Copy `.env.example` to `.env`. Notable values:

| Variable                   | Default             | Purpose                                   |
| -------------------------- | ------------------- | ----------------------------------------- |
| `AI_PROVIDER`              | `mock`              | `mock` \| `anthropic` \| `openai`         |
| `IMAGE_PROVIDER`           | `mock`              | `mock` \| `replicate` \| `fal`            |
| `TTS_PROVIDER`             | `mock`              | `mock` \| `elevenlabs` \| `openai`        |
| `SIGNUP_BONUS_CREDITS`     | `50`                | free credits at signup                    |
| `FAIL_STAGE` / `FAIL_RATE` | –                   | mock-provider failure injection for tests |
| `MOCK_LATENCY_MS`          | `0`                 | artificial mock latency; E2E uses 1500ms  |
| `S3_ENDPOINT`              | `http://minio:9000` | S3/MinIO                                  |

Local development and CI run entirely on mocks.

---

## Deployment

The web app deploys to Vercel from `apps/web`; the API is a long-running NestJS
process and does not fit a serverless function, so it needs a host that can run
the container in `infra/docker/node-app.Dockerfile` (plus Postgres, Redis and
S3-compatible storage for the workers).

Set these on the Vercel project:

| Variable               | Why                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_API_URL`  | Build-time browser base URL, including `/api/v1`. Without it the client uses the same-origin `/api/v1`, which needs `API_INTERNAL_URL` to point at a deployed API. |
| `API_INTERNAL_URL`     | Server-side rewrite target for `/api/v1`, used by the browser and by `/pricing`. Defaults to `http://localhost:4000/api/v1` only for local development.            |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin in the sitemap and `robots.txt`. Falls back to `http://localhost:3000`.                                                                           |

The API's CORS allow-list must contain the Vercel origin. Deploy the API on the
same registrable site as the web app (for example `app.example.com` and
`api.example.com`): the auth cookies are `SameSite=Lax`, so a cross-site API
would need a cookie-policy change before sign-in could work. The current
production deployment sets `NEXT_PUBLIC_SITE_URL` but has no API URL, so it
serves the marketing site only; no live AI, social or payment provider has been
connected.

Full procedures are in [`DEPLOYMENT.md`](./DEPLOYMENT.md) and
[`OPERATIONS.md`](./OPERATIONS.md). Security controls and launch blockers are in
[`SECURITY.md`](./SECURITY.md).

---

## License

Private project.
