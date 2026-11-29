# RenderFlow Functionality

This document describes what RenderFlow can actually do today. It is a
capability map, not a roadmap: features are marked **shipped**, **partial**, or
**blocked** according to [`issues/ISSUE-FIRST.md`](./issues/ISSUE-FIRST.md),
which is the current status authority.

RenderFlow is an AI marketing studio and scheduler. A user creates a brand and a
campaign goal, generates captions/posters/reels with credits, approves the
result, and schedules it for publishing. The HTTP API is a NestJS modular
monolith; long work runs in separate workers connected by Postgres, a
transactional outbox, and Redis/BullMQ.

---

## 1. Capability summary

| Area                             | Current functionality                                                                                       | Status                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Public marketing site            | Server-rendered landing, pricing, about, contact, security, terms and privacy pages; live pricing from DB   | ✅ Shipped                           |
| Auth and account recovery        | Register, login, refresh, logout, logout-all, verify email, resend verification, forgot/reset password      | ✅ Shipped; live email blocked       |
| Workspaces and roles             | Personal workspace on signup, create more workspaces, members and capability-based roles                    | ✅ Shipped                           |
| Credits                          | 50-credit signup bonus, server-side pricing, atomic reserve/capture/refund, ledger and reconciliation       | ✅ Shipped                           |
| Brands, campaigns, posts, assets | CRUD with workspace isolation, presigned S3 uploads, MIME/size validation, download and confirm             | ✅ Shipped                           |
| AI generation                    | PLAN → SCRIPT → IMAGE → VOICE → RENDER with checkpoints, SSE progress, mock providers by default            | ✅ Shipped; real providers partial   |
| Festival marketing               | Occasion/template picker, server estimate, festival poster and optional reel, same worker pipeline          | ✅ Shipped with mock copy            |
| Approval                         | Four-eyes review; the author cannot approve their own post; editing an approved caption withdraws approval  | ✅ Shipped                           |
| Scheduling and publishing        | Schedule approved posts, encrypted social accounts, publish retries, no-double-post guard, notifications    | ✅ Shipped with mock adapter         |
| Analytics                        | Workspace/campaign views, metrics snapshots, “what to post next” suggestions                                | ✅ Shipped; live metrics partial     |
| Admin                            | DLQ/outbox views and replay, publish replay, audited credit adjustment, reconciliation report               | ✅ Shipped                           |
| Observability                    | Prometheus metrics, alert rules, Grafana provisioning, Bull Board, health probes                            | 🟡 Partial; not externally verified  |
| Reliability                      | Leases, heartbeats, reaper, checkpoint resume, DLQ, graceful shutdown, chaos recovery                       | ✅ Shipped                           |
| Security hardening               | Argon2, httpOnly/SameSite cookies, CSRF, RBAC, tenant scoping, encrypted tokens, upload checks, rate limits | ✅ Locally shipped                   |
| Deployment manifests             | Render/Railway parity, `/health/ready` gate, internal Redis, required secrets, CI Node pin                  | ✅ Config fixed; live origin blocked |
| Neon integration seams           | Status probe, JWT verification, AI Gateway model probe, Function probe, workspace-scoped live-query seal    | 🟡 Built; credentials not verified   |
| Billing / real platform delivery | No real payment provider or real social publish adapter                                                     | 🔴 Blocked                           |

---

## 2. What a user can do

### 2.1 Public and onboarding flows

- Browse a server-rendered marketing site without a session.
- Read prices from `GET /credits/pricing`; the page does not duplicate prices in
  the bundle.
- Register with an email and password. Registration creates the user, wallet,
  signup bonus ledger row, and personal OWNER workspace in one transaction.
- Sign in, refresh the session, log out one session or all sessions, and recover
  a password through one-shot tokens.
- Choose Light/Dark for the product shell; the choice is stored in the browser
  and applied before paint.

### 2.2 Studio workflow

1. Create a workspace, or use the personal one created at signup.
2. Add members with `OWNER`, `EDITOR`, `APPROVER`, or `VIEWER` roles. `write` and
   `approve` are separate capabilities below `OWNER`.
3. Create a brand with tone, colours, audience and language settings.
4. Create a campaign with a goal and date range.
5. Create posts and generate assets from the campaign screen.
6. Watch generation progress over SSE (`GET /jobs/:id/events`) while the worker
   writes durable checkpoints. If the stream drops, a short poll covers the gap
   and stops again when the stream reconnects. A server-side stream failure
   shows a generic retry alert without exposing internal error details.
7. Review and approve ready posts. A post cannot be approved by its author;
   another person with approval rights must do it.
8. Connect an account and schedule the approved post.
9. Follow results in the calendar, notifications centre and analytics pages.
   The dashboard refreshes upcoming posts and notifications every 30 seconds;
   analytics views refresh every five minutes.

### 2.3 Generation

Supported generation kinds use one stage machine:

```text
PLAN → SCRIPT → IMAGE → VOICE → RENDER
```

- Captions and hashtags, posters/photos, carousels, TTS voice tracks and short
  reels are all modelled as jobs.
- The browser can regenerate a scene and upload real assets into the asset
  library.
- Credits are reserved before work starts. Success captures the reservation;
  exhaustion of retries or a permanent failure refunds it. The browser refreshes
  both wallet queries when a generation starts and again when the job settles,
  so the sidebar balance and reserved figure stay current without a reload.
- A workspace editor can cancel a pending or processing job with
  `POST /jobs/:id/cancel`. Cancellation returns the reservation exactly once,
  marks the job `CANCELLED`, and stops a worker at its next stage boundary so
  no further checkpoint or capture can occur. A completed job cannot be
  cancelled or refunded.
- The `mock` provider is deterministic and supports `FAIL_STAGE`, `FAIL_RATE`
  and `MOCK_LATENCY_MS` for demos and tests.
- Real OpenAI/Anthropic text, Replicate/Fal image, ElevenLabs/OpenAI TTS,
  Resend/SMTP email and S3/S3-compatible storage adapters exist behind
  interfaces, but no live credential has been verified in the local matrix.

### 2.4 Festival marketing

From a campaign, a user can pick a published occasion and template, describe
the offer and CTA, choose English/Hindi/Both, and optionally add a 15-second
reel.

- The server quotes the price and reserves credits atomically with post/job
  creation.
- `FESTIVAL_IMAGE` and `FESTIVAL_REEL` reuse the existing workers; no new
  queue, worker or pipeline table was added.
- The template and brand are snapshotted into the job payload, so a later
  template edit cannot change a running job.
- Posters and reels are rendered with real ffmpeg; missing fonts are permanent
  failures rather than blank assets.

### 2.5 Scheduling, publishing and notifications

- Approval and scheduling require the `APPROVER` capability.
- A schedule writes a durable `publish_jobs` row and an outbox event. BullMQ
  only wakes the publisher; Postgres remains the source of truth. The editor
  polls publish status while a job can still change and stops once it settles,
  so worker transitions appear without a reload.
- Platform formatting is applied at schedule time, so the approved text is what
  gets published. The editor's publish history and the calendar chips refresh
  while a worker can still change a row, then stop once it settles.
- Publishing checks a stored `external_post_id`, the platform adapter's
  external-post lookup, and a deterministic idempotency key before retrying.
- Publisher lease and terminal-status writes are guarded by worker identity; a
  stale worker cannot overwrite a newer one.
- Failed publishes create in-app notifications and route an outbox event to the
  notifications consumer, which uses the shared `EmailSender` seam.
- Social tokens are encrypted at rest and never returned by the API.
- **Real publishing is not functional yet.** The repository has only the mock
  `SocialAdapter`; OAuth authorization-code flow and real LinkedIn/Instagram
  publish adapters are blocked on platform apps and credentials.

### 2.6 Analytics and admin

- `GET /analytics/overview` provides workspace totals, campaign summaries and
  daily series.
- `GET /analytics/campaigns/:id` provides per-platform totals, post-type
  performance and derived “what to post next” suggestions. The client refreshes
  analytics views every five minutes so a newer worker snapshot reaches an open
  page.
- `analytics-worker` takes hourly platform metric snapshots, elects one leader
  with a Postgres advisory lock, and can use the Instagram Graph adapter when
  configured.
- Admin pages expose DLQ and abandoned-outbox views, queue replay, publish
  replay, a reconciliation report, and audited manual credit adjustments. The
  two queue views refresh every 15s so worker-created rows appear without a
  reload.
- Bull Board is opt-in and admin-only because it shows all tenants' job data.

---

## 3. What the platform does internally

### 3.1 Credit rules

- `wallets` and `credit_ledger` are writable only by `libs/credits`.
- Wallet columns are integers with `CHECK (available >= 0 AND reserved >= 0)`.
- Reserve, capture, refund and adjustment are single guarded transactions.
- Ledger rows are append-only and idempotent through
  `(reference_type, reference_id, entry_type)`.
- Prices come from `pricing_rules`, never from the client or hardcoded logic.
- Refund is a no-op after capture; duplicate refund attempts cannot create a
  second ledger row. Cancellation uses the same guarded settlement with a
  `CANCELLED` terminal status, so a cancel and a capture racing on one job have
  exactly one winner.
- `reconcile()` compares wallet buckets against the ledger; the endpoint exists,
  but no scheduler runs it hourly yet.

### 3.2 Outbox and workers

```text
Browser → API → Postgres (business row + outbox row)
                       ↓
                  outbox-relay
                       ↓
                    Redis/BullMQ
                       ↓
        content / media / publisher / analytics workers
                       ↓
              Postgres + S3 + platform adapter
                       ↓
                 SSE / notifications / metrics
```

| Process            | Functionality                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `outbox-relay`     | Polls outbox rows with `FOR UPDATE SKIP LOCKED`, publishes to BullMQ, job IDs use the outbox row id |
| `content-worker`   | PLAN and SCRIPT stages, captions/hashtags, festival copy, translation                               |
| `media-worker`     | IMAGE, VOICE and RENDER stages, posters/carousels/reels, festival poster and reel                   |
| `publisher-worker` | Due-publish processing, retry/idempotency, lease guard, notifications consumer                      |
| `analytics-worker` | Leader-elected platform metric snapshots                                                            |
| `reaper`           | Reclaims expired leases, requeues orphaned jobs, reconciles publishing jobs                         |

### 3.3 Reliability

- A worker takes a lease, renews it with a guarded update, and stops on
  confirmed lease loss (`JOB_LEASE_LOST`). A transient DB error is not treated
  as lease loss.
- Each stage writes a checkpoint and the next stage it should run; the relay
  routes `job.stage_completed` by `nextStage`.
- DLQ and abandoned-outbox rows are inspectable and replayable from admin.
- `credits.refunded` is acked in place; redundant queue pushes are suppressed.
- SIGTERM drains registered consumers before dependencies close.
- Chaos tests cover DB-level recovery and a real SIGKILL inside SCRIPT with one
  capture and zero refunds after resume.

### 3.4 Health and observability

- `/health/live` is dependency-free.
- `/health/ready` probes Postgres, Redis and S3 and returns 503 on degradation;
  Render and Railway use it as the traffic gate.
- `/metrics` exposes process and `renderflow_*` business metrics.
- Alert rules and a Grafana dashboard are provisioned from git.
- Grafana credentials and Slack webhook are required from the environment; no
  `admin/admin` default or placeholder receiver is committed.
- Panels, real alert delivery, k6 results, pentest/WAF evidence and a
  backup/restore drill remain unverified outside the local code matrix.

### 3.5 Neon seams

The optional Neon controller adds wiring probes without replacing RenderFlow's
own cookie/JWT auth:

- `GET /neon/status` reports configured Postgres, Auth, AI Gateway, Function
  and Realtime wiring.
- `POST /neon/auth/verify` verifies a Managed Auth JWT for service-to-service
  callers.
- `GET /neon/gateway/models` probes model discovery.
- `GET /neon/function/hello` invokes the deployed hello function.
- `POST /neon/realtime/job/:jobId` seals a workspace-scoped live query after
  the normal membership check.

These paths are built; live reachability still depends on credentials and a
deployed Neon project.

---

## 4. API surface

All routes below are under `/api/v1` unless marked otherwise. The typed client
in `packages/api-client` is regenerated from the API's OpenAPI document.

| Domain               | Routes                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth and users       | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/logout-all`, `/auth/me`, `/me`, forgot/reset/verify/resend routes                          |
| Workspaces           | `GET                                                                                                                                                                | POST /workspaces`, `GET /workspaces/:id`, `GET                                                | POST /workspaces/:id/members`, `DELETE /workspaces/:id/members/:userId` |
| Credits              | `GET /credits`, `GET /credits/pricing`, `POST /credits/top-up` (disabled by default), admin adjust/reconcile                                                        |
| Studio               | `/brands`, `/brands/:id`, `/brands/:id/campaigns`, `/campaigns`, `/campaigns/:id`, `/campaigns/:id/posts`, `/posts`, `/posts/:id`, `/posts/:id/assets`              |
| Generation           | `POST /posts/:id/generate`, `POST /jobs/:id/cancel`, `GET /jobs/:id`, `GET /jobs/:id/events`, festival estimate/occasions/templates, `POST /campaigns/:id/festival` |
| Approval and publish | `POST /posts/:id/approve`, `POST                                                                                                                                    | PATCH /posts/:id/schedule`, `GET /posts/:id/publishes`, social accounts, admin publish replay |
| Assets               | `POST /assets/uploads`, `POST /assets/:id/confirm`, `GET /assets/:id/download`, `DELETE /assets/:id`                                                                |
| Notifications        | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`                                           |
| Analytics            | `GET /analytics/overview`, `GET /analytics/campaigns/:campaignId`                                                                                                   |
| Admin                | `/admin/dlq*`, `/admin/credits/adjust`, `/admin/reconcile`, `/admin/publish/:jobId/replay`                                                                          |
| Neon                 | `/neon/status`, `/neon/auth/verify`, `/neon/gateway/models`, `/neon/function/hello`, `/neon/realtime/job/:jobId`                                                    |
| Unversioned          | `/health/live`, `/health/ready`, `/metrics`, `/docs-json`                                                                                                           |

---

## 5. Verification in the reconciled tree

| Layer            | Result                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Lint             | `pnpm lint` clean                                                                                          |
| Types            | `pnpm typecheck`: 33/33 Turbo tasks                                                                        |
| Unit             | `pnpm test`: 98 suites, 1240 tests                                                                         |
| Migrations       | `pnpm --filter @renderflow/db db:check` clean                                                              |
| Integration      | 31 suites, 543 tests against real Postgres                                                                 |
| Chaos            | `tests/chaos/run.sh`: 40/40 assertions                                                                     |
| Compose manifest | `docker compose config --quiet` passes with required env values                                            |
| E2E              | Playwright suite exists and covers the full journey; final local run was skipped (no web stack at `:3000`) |

The E2E journey includes registration by the author, adding a second APPROVER,
signing in as that approver, and approving through the UI. It is not reported as
a pass in the final local run because the web app was not running.

---

## 6. What is not functional yet

The following are deliberate gaps, not hidden bugs:

- Real AI text/image/TTS providers, real S3 bucket delivery, and live provider
  rate-limit/pricing behaviour.
- Real social publishing and OAuth authorization-code flow. `SOCIAL_PROVIDER=real`
  currently selects the analytics Graph adapter; publisher-worker still refuses
  to start without a real publish adapter.
- Real email delivery. The shared transports exist, but production refuses the
  log transport and no sender domain has been verified.
- Real payments/top-ups. `/credits/top-up` is a disabled stub by default.
- Live web-to-API origin (`RF-LIVE-01`); the deployed Vercel site still needs the
  API URL configured.
- Redis-outage fail-closed posture and trusted-proxy CIDR allow-list.
- Grafana panel rendering, real alert delivery, k6/p95 evidence, external
  pentest/WAF and an observed backup/restore drill.
- Hourly ledger reconciliation scheduling and a real backup schedule.
- Live Neon Auth/Gateway/Function/Realtime verification without credentials.

See [`issues/ISSUE-FIRST.md`](./issues/ISSUE-FIRST.md) for evidence, impact, fix
plans and acceptance criteria for every remaining item.

---

## 7. Where to look next

| Question                          | Document                                             |
| --------------------------------- | ---------------------------------------------------- |
| What is the source-of-truth spec? | [`PROJECT.md`](./PROJECT.md)                         |
| What is open, fixed or blocked?   | [`issues/ISSUE-FIRST.md`](./issues/ISSUE-FIRST.md)   |
| How do components fit together?   | [`ARCHITECTURE.md`](./ARCHITECTURE.md)               |
| How does the credit engine work?  | [`README.md`](./README.md) §The credit system        |
| How are deployments run?          | [`DEPLOYMENT.md`](./DEPLOYMENT.md)                   |
| How is the stack operated?        | [`OPERATIONS.md`](./OPERATIONS.md)                   |
| How are backups restored?         | [`docs/backup-restore.md`](./docs/backup-restore.md) |
