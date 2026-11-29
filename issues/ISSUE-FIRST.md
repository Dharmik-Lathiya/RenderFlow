# Issue-First Register — RenderFlow

**Created:** 2026-11-27. **Reconciled:** 2026-11-28 against the current code
and deployment configs. **Purpose:** one place to see every issue in the project
_before_ implementation starts.

"Issue-first" means no code change begins until the problem is written down with
**evidence, impact, a fix plan, and acceptance criteria**. This file is the index
of those issues. Long-form design records stay in their own files and are linked
from the register; an issue is never implemented from a chat message alone.

> **Status authority:** `SECURITY-ISSUES.md` and `ARCHITECTURE-GAPS.md` are
> pre-implementation records; several of their statuses are stale. This register
> reflects the code as it exists today.  
> **Source precedence:** `PROJECT.md` (spec) → `issues/` (design record) →
> `docs/engineering-audit/` (verification evidence) → code. If they disagree,
> stop and flag the conflict instead of silently picking one.

---

## 1. Status legend

| Status         | Meaning                                                                                        |
| -------------- | ---------------------------------------------------------------------------------------------- |
| 🔴 **OPEN**    | Real gap in the current code or deployed configuration. Needs an issue-first note before work. |
| 🟠 **BLOCKED** | Gap is understood, but needs credentials, a platform app, or an external decision.             |
| 🟡 **PARTIAL** | Code is fixed, but the deployed config, a sub-item, or verification is still missing.          |
| ✅ **FIXED**   | Verified in code, with a regression test where one is required.                                |
| ⚠️ **DRIFT**   | Two sources disagree; reconcile the documentation before acting.                               |

**Headline:** the six locally actionable P1 correctness defects (AUD-09,
AUD-13, AUD-22, AUD-23, AUD-24, AUD-28/29) and the locally actionable
deployment-configuration gaps are closed with regression coverage. What remains
is concentrated in **real social/billing providers, live-origin configuration,
and evidence that needs credentials or an external environment**: Redis outage
posture, WAF/pentest/load tests, real email, backup scheduling and restore
drills. §2.8 lists the smaller documented gaps from the second audit pass.
§2.9 records eleven locally fixable real-time/live-update defects found on
2026-11-28; RF-18 (SSE lifecycle), RF-19 (credit balances), RF-20 (publish
status), RF-21 (calendar chips), RF-22 (admin queues), RF-23 (analytics),
RF-24 (dashboard widgets), RF-25 (SSE fallback poll), RF-26 (server error
frames) and RF-27 (test QueryClient defaults) are closed. All High-priority
defects, all four P2 items and four P3 items are fixed locally.

---

## 2. Master register

### 2.1 Correctness, credits, tenancy (P1)

| ID     | Issue                                                                  | Status   | Detail                                                             |
| ------ | ---------------------------------------------------------------------- | -------- | ------------------------------------------------------------------ |
| AUD-09 | Heartbeat detects lost lease but the loss is never propagated to work  | ✅ FIXED | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)     |
| AUD-22 | OWNER can create and approve the same post (no `createdBy`)            | ✅ FIXED | [SECURITY_AUDIT §2](./../docs/engineering-audit/SECURITY_AUDIT.md) |
| AUD-23 | Content→media handoff can return `HANDED_OFF` without queueing `IMAGE` | ✅ FIXED | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)     |
| AUD-24 | Publisher lease/status writes after claim are not `worker_id`-guarded  | ✅ FIXED | [SECURITY_AUDIT §2](./../docs/engineering-audit/SECURITY_AUDIT.md) |
| AUD-28 | Deterministic BullMQ job IDs collapse distinct outbox events           | ✅ FIXED | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)     |
| AUD-29 | `credits.refunded` message semantics / poison-message handling         | ✅ FIXED | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)     |
| AUD-13 | `JobsService.isSettled()` has no workspace scope in the helper         | ✅ FIXED | [SECURITY_AUDIT §2](./../docs/engineering-audit/SECURITY_AUDIT.md) |
| AUD-19 | Credit ledger pagination ignored `offset`                              | ✅ FIXED | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)     |

### 2.2 External providers and live deployment

| ID         | Issue                                                                         | Status      | Detail                                                                         |
| ---------- | ----------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| AUD-02     | No real social publish adapter; production now fails closed instead           | 🟡 PARTIAL  | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)                 |
| AUD-04     | No OAuth authorization-code flow; `POST /social-accounts` takes a token       | 🟠 BLOCKED  | [KNOWN_LIMITATIONS](./../docs/engineering-audit/KNOWN_LIMITATIONS.md)          |
| AUD-05     | Real AI/image/TTS/email/S3/billing credentials never exercised                | 🟠 BLOCKED  | [MASTER_AUDIT §2](./../docs/engineering-audit/MASTER_AUDIT.md)                 |
| ARCH-07    | No real social publish or billing adapter (AI and email adapters exist)       | 🟡 PARTIAL  | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| RF-LIVE-01 | Live web origin returns 404 for `/api/v1/health/live` — API host unset        | 🔴 OPEN     | [PRODUCTION_READINESS §3](./../docs/engineering-audit/PRODUCTION_READINESS.md) |
| SEC-04     | Resend/MailHog implemented, but deployed blueprint uses `EMAIL_PROVIDER=none` | 🟡 PARTIAL  | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                                        |
| DEPLOY-01  | Public blueprint uses `NODE_ENV=development` + mock providers; demo only      | 🟡 PARTIAL  | [DEPLOYMENT-RENDER §5](./DEPLOYMENT-RENDER.md)                                 |
| DEPLOY-02  | No real billing provider (`disabled                                           | stub` only) | 🔴 OPEN                                                                        | `apps/api/src/credits/billing.ts`, `credits.service.ts` |

### 2.3 Security

| ID     | Issue                                                                      | Status     | Detail                                                          |
| ------ | -------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------- |
| SEC-02 | Rate limiter: deployments now use `redis`; Redis outage still fails open   | 🟡 PARTIAL | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-03 | XFF hardening exists but Render sets `TRUST_PROXY=1` without an allow-list | 🟡 PARTIAL | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-04 | Email delivery code complete; live demo drops mail                         | 🟡 PARTIAL | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-05 | Upload MIME now magic-byte checked; no `sharp` decode step                 | 🟡 PARTIAL | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-06 | Refresh-token family revocation                                            | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-07 | Nonce-based CSP on the web app (`style-src 'unsafe-inline'` remains)       | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-08 | Base and Compose images digest-pinned                                      | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-09 | Dependabot + CI `pnpm audit`                                               | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-10 | Bull Board has a manual admin-token check and audit log                    | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-11 | No WAF or DDoS protection                                                  | 🔴 OPEN    | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| SEC-12 | No external penetration test                                               | 🔴 OPEN    | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |
| AUD-10 | `POST /auth/logout` is public and unthrottled                              | ✅ FIXED   | [SECURITY_AUDIT](./../docs/engineering-audit/SECURITY_AUDIT.md) |
| SEC-01 | Readiness endpoint had no dependency probes (= ARCH-01)                    | ✅ FIXED   | [SECURITY-ISSUES](./SECURITY-ISSUES.md)                         |

### 2.4 Reliability, observability, operations

| ID      | Issue                                                                                            | Status     | Detail                                                                         |
| ------- | ------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------ |
| ARCH-02 | Workers expose no `/metrics`                                                                     | ✅ FIXED   | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| ARCH-03 | Alerts never delivered                                                                           | 🟡 PARTIAL | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| ARCH-05 | `notifications` queue has no consumer                                                            | ✅ FIXED   | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| ARCH-06 | Analytics/reaper no hot spare                                                                    | 🟡 PARTIAL | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| ARCH-08 | No replay for terminal `publish_jobs`                                                            | ✅ FIXED   | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| ARCH-09 | No automated backup schedule                                                                     | 🔴 OPEN    | [ARCHITECTURE-GAPS](./ARCHITECTURE-GAPS.md)                                    |
| AUD-36  | Redis scrape target is not an exporter                                                           | 🔴 OPEN    | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)                    |
| AUD-37  | `METRICS_PORT` collisions                                                                        | 🟡 PARTIAL | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)                    |
| AUD-38  | Shutdown drain ordering not verified                                                             | 🔴 OPEN    | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)                    |
| OPS-01  | Compose boot, image builds, Grafana panels, alert delivery and backup drill not observed locally | 🔴 OPEN    | [KNOWN_LIMITATIONS](./../docs/engineering-audit/KNOWN_LIMITATIONS.md)          |
| OPS-02  | No k6 load/soak result (p95, queue drain, publish burst)                                         | 🔴 OPEN    | [PRODUCTION_READINESS §2](./../docs/engineering-audit/PRODUCTION_READINESS.md) |

### 2.5 Deployment/config gaps found in this audit (new)

| ID        | Issue                                                                                     | Status     | Evidence                                                          |
| --------- | ----------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------- |
| DEPLOY-03 | Render Redis published to `0.0.0.0/0`                                                     | ✅ FIXED   | `render.yaml:83-90` (empty `ipAllowList`)                         |
| DEPLOY-04 | `render.yaml` sets `RATE_LIMIT_STORE=memory` despite docs requiring `redis`               | ✅ FIXED   | `render.yaml:38-41`, `.env.example:81-85`                         |
| DEPLOY-05 | Redis rate limiter fails open during an outage (no throttling)                            | 🟡 PARTIAL | `rate-limit.store.redis.ts:25-28` (outage posture unchanged)      |
| DEPLOY-06 | Blueprint health check is `/health/live`; `/health/ready` probes unused; Railway has none | ✅ FIXED   | `render.yaml:104`, `railway.toml`, `DEPLOYMENT-RENDER.md:161-164` |
| DEPLOY-07 | Railway deployment omits `analytics-worker`                                               | ✅ FIXED   | `railway.toml`, `DEPLOYMENT-DEMO.md:93-103`                       |
| DEPLOY-08 | Backup docs claim Neon backups, but the deployed DB is Render Postgres                    | 🟡 PARTIAL | Docs reconcile both providers; no schedule/restore drill yet      |
| DEPLOY-09 | Grafana ships with `admin/admin` on published port 3001                                   | ✅ FIXED   | `docker-compose.yml:313-324` (required env values)                |
| DEPLOY-10 | Placeholder S3 credentials and Slack webhook in deployed/local configs                    | ✅ FIXED   | `render.yaml:54-67`, `docker-compose.yml:280-283`                 |
| DEPLOY-11 | `.env.example` suggests partially real social mode that cannot boot                       | ✅ FIXED   | `.env.example:226-229`, `libs/social/src/runtime.ts:214-219`      |
| DEPLOY-12 | CI runs Node 22 while deployed Docker images use Node 24                                  | ✅ FIXED   | `ci.yml:34-37`, `infra/docker/node-app.Dockerfile:15`             |

### 2.6 Testing, config and UI (P2/P3)

| ID                 | Issue                                                             | Status   | Detail                                                               |
| ------------------ | ----------------------------------------------------------------- | -------- | -------------------------------------------------------------------- |
| AUD-06             | Coverage gates documented but not enforced                        | ✅ FIXED | RF-12, [PROJECT.md §13.6](./../PROJECT.md#136-coverage-and-ci-gates) |
| AUD-08/40          | Jest leaves open handles                                          | ✅ FIXED | RF-17, [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)   |
| AUD-11/26          | Direct `process.env` reads bypass validated config                | 🔴 OPEN  | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |
| AUD-12             | `brands.colors` array type vs `{}` JSONB default drift            | ✅ FIXED | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |
| AUD-14/27          | `JWT_REFRESH_SECRET` required but unused                          | ✅ FIXED | RF-16, [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)   |
| AUD-30             | Regenerated `jobId` leaves UI watching stale progress             | ✅ FIXED | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |
| AUD-32             | Generate idempotency key can suppress a second generation         | ✅ FIXED | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |
| AUD-33             | Unguarded polling/upload abort sets state after unmount           | ✅ FIXED | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |
| AUD-35             | Pre-deploy script shell defect                                    | ✅ FIXED | `bash -n scripts/pre-deploy-check.sh` passes                         |
| AUD-17/18/20/21/34 | SSE lifecycle, scheduled status, sign-out, 402 retry, `CANCELLED` | ✅ FIXED | [MASTER_AUDIT](./../docs/engineering-audit/MASTER_AUDIT.md)          |

### 2.7 Phase-level partials

| Phase | Gap                                                           | Status     | Detail                                                                             |
| ----- | ------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------- |
| 6     | Real AI integration never exercised against a live provider   | 🟠 BLOCKED | [PHASES](../PHASES.md#what-partial-means-here)                                     |
| 9     | Prometheus/Grafana never rendered a panel in this environment | 🔴 OPEN    | [PHASES](../PHASES.md#what-partial-means-here)                                     |
| 10    | No CI-hosted load job; README chaos GIF absent                | 🔴 OPEN    | [PHASES](../PHASES.md#what-partial-means-here)                                     |
| —     | Festival marketing generator (Phase 11)                       | ✅ FIXED   | [FESTIVAL-MARKETING](./FESTIVAL-MARKETING.md), [CREDIT-SYSTEM](./CREDIT-SYSTEM.md) |

---

### 2.8 Additional documented gaps (not in the earlier registers)

These items were found in `PROJECT.md`, `SECURITY.md`, `OPERATIONS.md` and the
audit docs. They are real issues, just smaller or further out than the P1 cards
in §3. Attach a detail card in §3 before implementing any of them.

| ID           | Issue                                                                           | Status     | Source                                       |
| ------------ | ------------------------------------------------------------------------------- | ---------- | -------------------------------------------- |
| CRED-05      | `partialRefund` for per-line-item settlement deferred; C11 only at ledger level | 🔴 OPEN    | `PROJECT.md:825-827`                         |
| CRED-06      | No cancel endpoint; credits stay reserved until finish/refund/reaper            | ✅ FIXED   | RF-15 (`CREDIT-SYSTEM.md §7`)                |
| SOC-03       | Token-refresh dedupe is per-process; two publishers can refresh one token       | 🔴 OPEN    | `PROJECT.md:1219-1225`                       |
| SOC-04       | Publish rate limits are placeholders, not verified platform quotas              | 🔴 OPEN    | `PROJECT.md:1226-1228`                       |
| SOC-05       | Partial publish (some targets only) is reported as `FAILED`                     | 🔴 OPEN    | `PROJECT.md:1229-1231`                       |
| SOC-06       | No real sandbox verification of connect/publish/refresh/no-double-post          | 🟠 BLOCKED | `USER_FLOW_TESTS.md:76-79`                   |
| SOC-07       | Social metrics adapter has no live credentials (Instagram Graph unverified)     | 🟠 BLOCKED | `FEATURE_INVENTORY.md:106`                   |
| AI-02        | pgvector backend documented but not written                                     | 🔴 OPEN    | `PROJECT.md:1153-1154`                       |
| AI-03        | Brand memory is never populated by the approval flow                            | 🔴 OPEN    | `PROJECT.md:1155-1157,1232-1235`             |
| AI-04        | `OpenAiEmbedder` unused; hash embedder is not semantic                          | 🔴 OPEN    | `PROJECT.md:1158-1160`                       |
| AI-05        | Provider fallback is per-stage, so one reel can mix providers                   | 🔴 OPEN    | `PROJECT.md:1161-1163`                       |
| AI-06        | Prompt-injection resistance unverified against a live model                     | 🔴 OPEN    | `SECURITY.md:303-313`                        |
| AI-07        | Festival generation never run with a real provider                              | 🟠 BLOCKED | `PHASES.md:47-55`                            |
| FE-06        | `POST /workspaces` specified but not implemented                                | ✅ FIXED   | `PROJECT.md:873-876`                         |
| FE-07        | Generated API client has no response types; unknown fields stripped             | 🔴 OPEN    | `PROJECT.md:1305-1306`                       |
| FE-08        | Calendar drag only tested at DOM-event level                                    | 🟡 PARTIAL | `PROJECT.md:1294-1297`                       |
| FE-09        | Analytics snapshots show zeros until the first sync                             | 🟡 PARTIAL | `PROJECT.md:1298-1301`                       |
| SEC-SSRF     | No SSRF protection yet; becomes a blocker when URL fetching ships               | 🔴 OPEN    | `SECURITY.md:372`, `ARCHITECTURE.md:406-407` |
| SEC-BOARD    | `BULL_BOARD_ENABLED=false` still an unchecked launch requirement                | 🔴 OPEN    | `SECURITY.md:351`                            |
| SEC-DATA     | Provider data-retention/training terms unreviewed before real AI calls          | 🔴 OPEN    | `SECURITY.md:314-316,360`                    |
| SEC-DRILL    | Restore drill and incident tabletop remain unchecked                            | 🔴 OPEN    | `SECURITY.md:361`                            |
| SEC-INFRA    | HTTPS-only, proxy/XFF, CORS/cookies, secret manager, least privilege unchecked  | 🔴 OPEN    | `SECURITY.md:338-347`                        |
| OBS-02       | Worker metrics are process-only; row-derived gauges remain API-only             | 🟡 PARTIAL | `OPERATIONS.md:72-76`                        |
| OBS-08       | No on-call rotation or paging integration                                       | 🔴 OPEN    | `OPERATIONS.md:393`                          |
| DEP-EVICTION | Render Redis may use `allkeys-lru`; queue jobs require `noeviction`             | 🟡 PARTIAL | `DEPLOYMENT-RENDER.md:176-179`               |
| TEST-04      | No CI k6 job; load script is manual                                             | 🔴 OPEN    | `docs/load-testing.md:77-85`                 |
| TEST-05      | Queue-drain and same-minute publish burst tests not written                     | 🔴 OPEN    | `PROJECT.md:1586-1589`                       |
| TEST-08      | `next dev` hydration fails locally (HMR websocket handshake)                    | 🔴 OPEN    | `KNOWN_LIMITATIONS.md:51-53`                 |
| DOC-02       | `issues/prompts/README.md` baseline paths/schema/env flags are stale            | ⚠️ DRIFT   | `issues/prompts/README.md:36-59`             |
| DOC-07       | Verification counts disagree (1197/533 vs 1046/491)                             | ⚠️ DRIFT   | `MASTER_AUDIT.md:16-17`, `PHASES.md:145-148` |
| FE-12        | README chaos GIF still absent from Phase 10 polish                              | 🔴 OPEN    | `PHASES.md:70-75`                            |

#### 2.8.1 Documentation contradictions to reconcile

| ID     | Conflict                                                                                                                        | Resolution rule                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| CON-01 | `MASTER_AUDIT.md` counts 41 findings (16 fixed / 23 open / 2 blocked); this register counts 40 (12 fixed / 23 open / 5 blocked) | This register is current; the audit register is historical         |
| CON-02 | `load-testing.md`, `PERFORMANCE_AUDIT.md` and `PROJECT.md` disagree on whether k6 results exist                                 | Treat as **no verified load evidence** until numbers are published |
| CON-12 | `KNOWN_LIMITATIONS.md:36-37` calls `done` reconciliation non-uniform; AUD-31 verified no defect                                 | Update `KNOWN_LIMITATIONS.md`                                      |
| CON-13 | `KNOWN_LIMITATIONS.md:54` and `MASTER_AUDIT.md:61` call the pre-deploy script broken; `bash -n` now passes                      | Update both docs                                                   |
| CON-16 | `DEPLOYMENT.md:18-22` says a Render API host exists; `KNOWN_LIMITATIONS.md:25-29` says the live web has none                    | Both true: staging API exists, live rewrite is unconfigured        |
| CON-17 | `issues/prompts/README.md` records festival tables with no migration; Phase 11 shipped later                                    | Dated baseline, not current status; verify migrations first        |

The other contradictions (CON-03…CON-11) are already represented as fixed or
partial statuses in §§2.3–2.4: the older design records must be updated in the
same commit that closes the corresponding issue.

### 2.9 Real-time live updates (2026-11-28 audit)

These are concrete defects in the app's live-update paths, not missing provider
credentials. Rows marked P1 have detail cards in §3 and must be implemented
before the Medium/Low rows.

| ID       | Issue                                                                                | Severity | Status   | Evidence                                                    |
| -------- | ------------------------------------------------------------------------------------ | -------- | -------- | ----------------------------------------------------------- |
| LIVE-001 | SSE timeout emits terminal `done`; web stops watching an unfinished job              | P1       | ✅ FIXED | RF-18; `stream-end` is non-terminal in the web watcher      |
| LIVE-002 | Abandoned SSE clients keep polling Postgres until the 120s deadline                  | P1       | ✅ FIXED | RF-18; `close`/`destroyed` stop the tick loop               |
| LIVE-003 | Wallet available/reserved balance is stale after reserve and settlement              | P1       | ✅ FIXED | RF-19; both wallet queries refresh at generation boundaries |
| LIVE-004 | Post editor publish status is one-shot and never shows worker transitions            | P2       | ✅ FIXED | RF-20; conditional `refetchInterval` on `publishes`         |
| LIVE-005 | Calendar scheduled-post chips do not refresh while the page is open                  | P2       | ✅ FIXED | RF-21; shared conditional poll on `scheduled`               |
| LIVE-006 | Admin DLQ/outbox console has no refresh despite the live-dashboard DoD               | P2       | ✅ FIXED | RF-22; 15s poll on both queue queries                       |
| LIVE-007 | Analytics pages never refresh worker-updated metric snapshots                        | P2       | ✅ FIXED | RF-23; 5-min poll on all three analytics queries            |
| LIVE-008 | Dashboard composite widgets are one-shot                                             | P3       | ✅ FIXED | RF-24; 30s poll on upcoming and notifications               |
| LIVE-009 | Fallback poll keeps running after SSE recovers                                       | P3       | ✅ FIXED | RF-25; poll stops on `open`/valid `progress`                |
| LIVE-010 | Server `error` frames are silently ignored by the web client                         | P3       | ✅ FIXED | RF-26; validated generic alert on server error frame        |
| LIVE-011 | Web test harness uses different QueryClient staleness/focus defaults from production | P3       | ✅ FIXED | RF-27; shared factory, harness overrides retries only       |

---

## 3. Issue-first detail cards (work on these first)

Each card uses the form required by `AGENTS.md` §2: **problem → evidence →
impact → fix plan → acceptance criteria**. Do not start implementation before
the card is reviewed and the phase order is respected.

### RF-01 — Configure the live API origin (RF-LIVE-01)

- **Problem:** the deployed web app serves the fixed client bundle but
  `https://renderflowapp.vercel.app/api/v1/health/live` returns 404. Sign-in
  cannot reach the API.
- **Evidence:** `KNOWN_LIMITATIONS.md §7`, `PRODUCTION_READINESS.md §2–3`.
- **Impact:** the public demo is unusable — no registration or login.
- **Fix plan:** set `API_INTERNAL_URL` on the Vercel project (or a public
  `NEXT_PUBLIC_API_URL`), set `CORS_ORIGINS=https://renderflowapp.vercel.app`
  on the API, redeploy both.
- **Acceptance criteria:** `/api/v1/health/live` and `/health/ready` through the
  web origin return 200 with a nonempty probe report; registration and login
  complete in the browser.
- **Effort:** ~1 hour (configuration, no code).

### RF-02 — Propagate heartbeat loss into generation work (AUD-09)

- **Status:** ✅ FIXED — confirmed lease loss aborts the stage and is acked
  without refund, checkpoint, or retry.
- **Problem:** `HeartbeatHandle.lost` is detected but never consumed by
  `handleGenerationJob`. A worker that lost its lease keeps rendering.
- **Evidence:** `MASTER_AUDIT.md` AUD-09; `libs/jobs`, content/media workers.
- **Impact:** a reaper can requeue a job while the old worker still writes
  checkpoints and can settle credits twice.
- **Fix plan:** thread an abort signal from the heartbeat handle into `runJob`,
  make provider calls signal-aware, and stop work on lease loss.
- **Acceptance criteria:** integration test revokes the lease mid-`IMAGE`; the
  old worker stops before checkpoint write and settles nothing; the existing
  killed-worker resume test proves one capture and zero refunds on recovery.
- **Effort:** ~4 hours + regression test.

### RF-03 — Record post authorship and forbid self-approval (AUD-22)

- **Status:** ✅ FIXED — authorship is stored; the author gets 403 on approval;
  legacy null authors are allowed and logged.
- **Problem:** `posts` has `approvedBy` but no `createdBy`; an OWNER can
  approve their own post.
- **Evidence:** `MASTER_AUDIT.md` AUD-22; `SECURITY_AUDIT.md §2`.
- **Impact:** breaks the four-eyes control the approval step is supposed to provide.
- **Fix plan:** new Drizzle migration adding `createdBy`; populate on create;
  reject approval when `approvedBy === createdBy` (decide explicitly how legacy
  null authors are treated).
- **Acceptance criteria:** integration tests cover create→approve by different
  users (201), same user (403), and legacy null author; no merged migration is
  edited in place.
- **Effort:** ~4 hours.

### RF-04 — Route the next stage after `SCRIPT` (AUD-23)

- **Status:** ✅ FIXED — `job.stage_completed` carries `nextStage` and the relay
  routes on it, with a fallback for legacy events.
- **Problem:** `job.stage_completed` routes from the _completed_ stage; the
  `SCRIPT` event is routed back to `content`, which answers `HANDED_OFF`
  without queueing `IMAGE`.
- **Evidence:** `MASTER_AUDIT.md` AUD-23; `libs/jobs`, `libs/outbox`, `libs/common`.
- **Impact:** generation can stall after the caption with credits still reserved.
- **Fix plan:** emit and route the _next_ stage, with one source of truth for
  stage succession.
- **Acceptance criteria:** relay→queue integration test drives `SCRIPT` through
  to `IMAGE`, `DONE`, one capture, zero stranded reservations.
- **Effort:** ~4 hours.

### RF-05 — Guard all publisher writes by lease owner (AUD-24)

- **Status:** ✅ FIXED — claims require `workerId`; every later write is guarded
  on `status='PUBLISHING' AND worker_id=:workerId`.
- **Problem:** only the initial publish claim is `worker_id`-guarded; later
  lease and terminal-status writes are not.
- **Evidence:** `MASTER_AUDIT.md` AUD-24; `libs/social/src/processor.ts`, `publisher.ts`.
- **Impact:** a stale worker can overwrite a newer worker's lease or terminal
  status and publish twice.
- **Fix plan:** thread `workerId` through every post-claim update and add
  `WHERE worker_id = :workerId` predicates.
- **Acceptance criteria:** two-worker concurrency test on one publish job yields
  exactly one external post, one terminal status, no stale overwrite, and no
  events emitted by the stale worker.
- **Effort:** ~3 hours.

### RF-06 — Make outbox job IDs collision-free (AUD-28)

- **Status:** ✅ FIXED — the BullMQ job ID is the outbox row `id`, so distinct
  events are distinct jobs while a replay of one event still dedupes.
- **Problem:** the BullMQ job ID is derived from an insufficiently unique
  event identity; distinct outbox events sharing a dedupe key collapse.
- **Evidence:** `MASTER_AUDIT.md` AUD-28; `libs/outbox`, `libs/queue`.
- **Impact:** an event can be silently dropped, leaving generation or publish
  state stranded.
- **Fix plan:** use the outbox row `id` as the deterministic job ID; dedupe by
  event ID, not by a coarse business key or attempt count.
- **Acceptance criteria:** two events with the same business key but different
  event IDs produce two queued jobs; duplicate delivery of the _same_ event
  still produces one job and one charge.
- **Effort:** ~3 hours.

### RF-07 — Pin `credits.refunded` message semantics (AUD-29)

- **Status:** ✅ FIXED — already-settled refunds are acked in place; replay tests
  cover one refund and no DLQ growth.
- **Problem:** terminal no-op handling of `credits.refunded` is not covered by
  tests; a repeated message can poison a queue.
- **Evidence:** `MASTER_AUDIT.md` AUD-29; `libs/jobs`, workers.
- **Impact:** duplicate refund messages can loop forever or mask a real failure.
- **Fix plan:** define ack/no-op semantics for already-settled jobs and add a
  poison-message regression test.
- **Acceptance criteria:** replaying the same event three times yields one
  refund, three acks, no DLQ growth; malformed events are acked or dead-lettered
  per a documented rule.
- **Effort:** ~2 hours.

### RF-08 — Real publish adapter and OAuth (AUD-02, AUD-04, ARCH-07)

- **Problem:** no real LinkedIn/Instagram adapter and no authorization-code
  flow; `POST /social-accounts` accepts a caller-supplied token. `SOCIAL_PROVIDER=real`
  throws at boot (`libs/social/src/runtime.ts:214-219`), so production fails closed.
- **Evidence:** `MASTER_AUDIT.md` AUD-02/04; `KNOWN_LIMITATIONS.md §1–2`.
- **Impact:** no post can actually reach a social platform.
- **Fix plan:** implement `SocialAdapter` for the target platforms, add OAuth
  authorize/callback with state and PKCE, keep AES-256-GCM token encryption,
  then remove the boot guard. Fix `.env.example` so it does not advertise a
  partially real mode that cannot start (DEPLOY-11).
- **Acceptance criteria:** a real sandbox account connects, publishes, and
  refreshes an expired token; a killed worker does not double-post; tokens are
  never returned by the API.
- **Blocked on:** platform app credentials. **Effort:** ~16h + review.

### RF-09 — Finish rate-limit hardening (SEC-02/03, ARCH-04, DEPLOY-04/05)

- **Status:** 🟡 PARTIAL — the blueprint and Railway demo now set
  `RATE_LIMIT_STORE=redis`; the trusted-proxy allow-list and Redis outage
  posture are unchanged.
- **Problem:** the Redis store and `TRUST_PROXY` parsing now exist, but the
  deployed blueprint still sets `TRUST_PROXY=1` without an allow-list, and the
  Redis store allows traffic when Redis is down.
- **Evidence:** `rate-limit.module.ts:36-46`, `rate-limit.store.redis.ts:25-28`,
  `apps/api/src/main.ts:57-73`, `render.yaml:23-24,38-41`.
- **Impact:** brute-force and generation-abuse limits are bypassable in the
  live deployment and during a Redis outage.
- **Fix plan:** use a trusted-proxy CIDR list, assert the API is not directly
  reachable, and choose/document a fail-closed posture for auth routes when Redis
  is unavailable.
- **Acceptance criteria:** a two-replica test enforces one shared limit;
  spoofed `X-Forwarded-For` from an untrusted socket cannot reset a counter;
  Redis outage behaviour is covered by a test and stated in `SECURITY.md`.
- **Effort:** ~3 hours + deployment change.

### RF-10 — Enable real email in the live demo (SEC-04, DEPLOY-01)

- **Problem:** Resend and MailHog transports are implemented, but the Render
  blueprint sets `EMAIL_PROVIDER=none`, so password-reset and verification mail
  are silently dropped.
- **Evidence:** `libs/email/src/email.ts:186-244`, `render.yaml:42-43`.
- **Impact:** account recovery does not work for real users of the demo.
- **Fix plan:** configure `RESEND_API_KEY` and `EMAIL_PROVIDER=resend` in the
  deployed service; keep `none` only where the product explicitly disables
  email; document the verified sender domain.
- **Acceptance criteria:** reset and verification mail arrive in a real inbox;
  one-shot tokens still expire and revoke sessions; no secret is committed.
- **Blocked on:** Resend key and verified domain.

### RF-11 — Finish alert delivery and observability evidence (ARCH-03, AUD-36/37, OPS-01)

- **Problem:** worker `/metrics` servers and Alertmanager now exist locally,
  but Alertmanager is profile-gated, uses a placeholder webhook, is absent from
  Render/Railway, and the Redis scrape target is not an exporter. No panel or
  alert has been observed rendering.
- **Evidence:** `libs/observability/src/metrics-server.ts:33-83`,
  `docker-compose.yml:267-288`, `infra/prometheus/prometheus.yml`,
  `render.yaml:70-71`.
- **Impact:** alerts fire silently in the deployed stack; Redis metrics are
  missing; `TargetDown` can still be a false positive.
- **Fix plan:** deploy a receiver with a real secret, add `redis_exporter`,
  set unique `METRICS_PORT` per process in every environment, and capture proof
  of one rendered panel and one delivered test alert.
- **Acceptance criteria:** all scrape targets UP, a test alert reaches its
  receiver, one Grafana panel renders, and the evidence is linked from `OPS.md`.
- **Effort:** ~4 hours + credentials.

### RF-12 — Make the documented coverage gates real (AUD-06)

- **Status:** ✅ FIXED — `PROJECT.md §13.6` lists the enforced gates; Jest
  enforces unit/integration global floors plus per-path gates for the stage
  machine and the credit engine; `coverage-gates.spec.ts` fails on drift.
- **Problem:** the spec requires ≥95% for credits/state machines and ≥80%
  overall, but the enforced Jest thresholds are lower and no merged report exists.
- **Evidence:** `MASTER_AUDIT.md` AUD-06; `PROJECT.md §13.6`; Jest configs.
- **Impact:** a green build does not prove the credit invariants are protected.
- **Fix plan:** either raise the gates with a merged coverage report, or amend
  `PROJECT.md` with an explicit, justified floor — never leave the two
  disagreeing.
- **Acceptance criteria:** CI fails when the documented threshold drops below
  the enforced one; credits and state-machine files are in the enforced set.
- **Effort:** ~3 hours.

### RF-13 — Lock down deployment configuration (DEPLOY-03/06/07/09/10)

- **Status:** ✅ FIXED (config) — manifests, rate-limit store, health gate,
  worker parity and required secrets are corrected. Live-provider verification
  remains blocked in RF-11.
- **Problem:** the public blueprint exposed Redis to `0.0.0.0/0`, checked only
  `/health/live` while the docs claimed `/health/ready` gated traffic, omitted
  `analytics-worker` from Railway, shipped Grafana `admin/admin`, and contained
  placeholder S3/Slack credentials.
- **Evidence:** `render.yaml:83-90,104`, `railway.toml`, `docker-compose.yml:313-324`,
  `render.yaml:54-67`.
- **Impact:** queue data and rate-limit counters were internet-reachable; an
  instance with a dead dependency could receive traffic; metrics sync never ran
  on Railway; placeholder credentials made uploads and alerts inert.
- **Fix plan:** make Redis internal/credentialed, use `/health/ready` as the
  traffic gate (with `/health/live` for liveness), add the missing worker to
  Railway, require Grafana credentials from the environment, and replace or
  remove placeholder credentials with checked-in docs that state they are
  required.
- **Acceptance criteria:** no `0.0.0.0/0` on Redis; both deployment manifests
  list the same services; a health probe failure removes the instance from
  rotation; an upload and a test alert succeed with real credentials.
- **Effort:** ~4 hours + provider values.

### RF-15 — Cancel a generation job and release its reservation (CRED-06)

- **Status:** ✅ FIXED — `POST /jobs/:jobId/cancel` releases the reservation
  through `libs/credits`, stops stale workers at stage boundaries, and is
  idempotent; a captured or otherwise terminal job is never refunded.
- **Problem:** there is no API to cancel a `PENDING` or `PROCESSING` generation
  job. Reserved credits stay pinned until the worker finishes, exhausts retries,
  or the reaper gives up, and a client cannot stop work it no longer wants.
- **Evidence:** `issues/CREDIT-SYSTEM.md §7`; `apps/api/src/jobs/jobs.controller.ts`
  exposes only generate/read/SSE routes; `libs/credits/src/reserve.ts` has refund
  but no cancellation settlement.
- **Impact:** a user who starts a long reel cannot reclaim 30 credits or stop the
  pipeline without waiting for the worker; the balance looks spent for work that
  will not be used.
- **Fix plan:** add `POST /jobs/:jobId/cancel` behind workspace write access.
  Settle the reservation in `libs/credits` as a cancel (terminal status
  `CANCELLED`, one append-only `REFUND` ledger row, one `credits.refunded` event)
  in a single transaction, guarded so it cannot cancel a captured or already
  refunded job. Make the runner treat `CANCELLED` as a terminal state at stage
  boundaries so a late provider cannot checkpoint or capture after cancellation.
- **Acceptance criteria:**
  - author/editor can cancel a job in their workspace; a stranger or `VIEWER`
    cannot;
  - cancelling an active job moves `available`/`reserved` back exactly once,
    writes one `REFUND` ledger row, sets `CANCELLED`/`refunded`, and emits the
    existing `credits.refunded` event;
  - a second cancel is an idempotent no-op; a completed job returns
    `409 JOB_ALREADY_TERMINAL` and is never refunded;
  - a worker finishing a stage after cancellation writes no checkpoint and
    captures nothing; a replayed queue event settles nothing;
  - a concurrent cancel/capture race produces exactly one terminal settlement;
  - OpenAPI, typed client, `FUNCTIONALITY.md`, and `CREDIT-SYSTEM.md` are updated.
- **Effort:** ~6 hours.

### RF-14 — Schedule and verify backups (ARCH-09, DEPLOY-08)

- **Status:** 🟡 PARTIAL — the docs now distinguish Neon (Railway demo) from
  Render Postgres. Scheduling and a real restore drill still need an environment.
- **Problem:** `scripts/backup-to-s3.sh` and the CI restore drill exist, but no
  scheduler runs backups in any deployment; the docs described Neon backups
  while the Render blueprint provisions Render Postgres.
- **Evidence:** `scripts/backup-to-s3.sh`, `ci.yml:60-72,166-174`,
  `docs/backup-restore.md:7-13`, `render.yaml:77-80`.
- **Impact:** no tested recovery point for the deployed database.
- **Fix plan:** add a scheduled job that dumps the chosen production database
  to S3 with 7-day retention, then run a restore into a scratch database.
- **Acceptance criteria:** a scheduled backup completes and restores into a
  scratch database; RPO is stated in `OPERATIONS.md` and matches the manifest.
- **Effort:** ~3 hours.

### RF-16 — Remove the unused `JWT_REFRESH_SECRET` requirement (AUD-14/AUD-27)

- **Status:** ✅ FIXED — the key is gone from config, manifests, CI, scripts,
  fixtures and docs; refresh tokens remain opaque SHA-256 session tokens.
- **Problem:** `JWT_REFRESH_SECRET` is required by the API's env and auth
  schemas, generated in CI, demanded by Compose and the Render blueprint, and
  checked by the pre-deploy script — but no runtime code ever reads it. Refresh
  tokens are opaque random strings stored as SHA-256 hashes in Postgres, so the
  secret adds no protection. Operators carry a dead credential and the docs
  imply rotating it has an effect on active sessions.
- **Evidence:** `apps/api/src/config/env.ts:57`,
  `apps/api/src/auth/auth.config.ts:8,20-22,59`, `auth/password.ts:131-146`
  (`generateRefreshToken`/`hashRefreshToken` use `randomBytes` and SHA-256, not
  a secret), `token.service.ts:1-15` (only access tokens are HMAC-signed),
  `MASTER_AUDIT.md` AUD-14/AUD-27, `SECURITY_AUDIT.md` "OPEN (P3)".
- **Impact:** needless required secret in every environment and deployment
  manifest; misleading rotation guidance; security theater that hides the
  real revocation mechanism (hashed session rows).
- **Fix plan:** delete the key from the zod schemas and `AUTH_CONFIG_KEYS`;
  remove it from `.env.example`, Compose, Render, CI, the smoke scripts and the
  pre-deploy check; remove it from test fixtures; update the docs that describe
  it. Keep refresh tokens as opaque hashed session tokens — do not introduce
  signed refresh tokens as part of this cleanup.
- **Acceptance criteria:**
  - the API validates its env and boots with no `JWT_REFRESH_SECRET` present;
  - supplying the key has no effect on config or auth behavior;
  - no source file, manifest, script or doc requires or describes the key;
  - refresh-token issue, reuse detection, refresh and logout tests still pass;
  - `bash -n` passes on edited scripts and the pre-deploy check passes with the
    key absent.
- **Effort:** ~2 hours.

### RF-17 — Stop Jest's leaked open handles (AUD-08/AUD-40)

- **Problem:** both `pnpm test` and `pnpm test:int` finish green but Jest reports
  "A worker process has failed to exit gracefully" / "did not exit one second
  after the test run", so CI relies on force-exit and a genuinely leaked
  connection can hide behind the noise.
- **Evidence:** `MASTER_AUDIT.md` AUD-08/AUD-40; observed on every local run of
  `pnpm test`, `pnpm test:coverage` and `pnpm test:int`. The audit suspects an
  ioredis/BullMQ connection or an HTTP server left open after a suite.
- **Impact:** slow, flaky teardown; a real leak in one suite makes every other
  suite's output untrustworthy and can leave CI workers hanging.
- **Fix plan:** run unit and integration Jest with `--detectOpenHandles` in band,
  identify the owning suite, and close the resource in that suite's `afterAll`
  (or fix the production module to close what it opens). Do not paper over it
  with `--forceExit` or a global timeout.
- **Acceptance criteria:**
  - `pnpm test` and `pnpm test:int` complete without either open-handle warning;
  - `--detectOpenHandles` reports no leaked handles for either config;
  - suites still pass with the same test counts, and no production behavior or
    assertion is weakened to silence the warning.
- **Effort:** ~2 hours.
- **Resolution:** the unit handle was a test-owned five-second timer in
  `libs/ai/src/runtime.spec.ts`, not Redis/BullMQ. The abort test now uses fake
  timers and clears its own timer. The integration warning had two further
  causes: `setupTestDatabase()`'s `pg.Pool` and the `getDb()` singleton pool were
  never ended. `teardownTestDatabase()` now closes both, and the two `beforeEach`
  resets use `truncateAll()` so they do not close the pool mid-suite. Both Jest
  configs exit cleanly with and without `--detectOpenHandles`.

### RF-18 — Make SSE timeout and disconnect non-terminal (LIVE-001/LIVE-002)

- **Problem:** the job event stream sends the same `done` event for a settled job
  and for its own 120-second safety timeout. The web client treats every `done`
  as terminal, closes `EventSource` and stops its fallback poll, so a long or
  retried job that is still `PROCESSING` freezes in the UI forever. Separately,
  the server only checks `response.writableEnded`; an abruptly abandoned
  connection leaves the 250 ms DB-poll loop running until the deadline.
- **Evidence:** `apps/api/src/jobs/jobs.controller.ts:23-26,110-144` sends
  `done({ reason: 'timeout' })` before checking settlement and never listens for
  `close`/`destroy`; `apps/web/src/app/posts/[postId]/job-progress.tsx:194-201`
  calls `stopAll()` for every `done`. `SSE_MAX_MS = 120_000` is a hard-coded
  timeout, contrary to the project's config rule. A single tick calls
  `progress()` and `isSettled()` (`jobs.service.ts:204-225`), each of which
  re-checks workspace access.
- **Impact:** users can watch an unfinished generation appear stuck after two
  minutes with no retry and no completion notice. Every reload or dropped mobile
  connection can leave ~4 queries per 250 ms hitting Postgres for up to two
  minutes, adding avoidable pool pressure under concurrency.
- **Fix plan:** distinguish stream outcome from job outcome. Emit an explicit
  non-terminal timeout event (or `done` with a typed `reason` the client checks)
  and only close browser listeners for a terminal `status`. Move `SSE_MAX_MS`
  and the poll interval into validated server config. Register `request`/`response`
  `close` and check `response.destroyed` in the tick loop; set a `stopped` flag,
  clear the pending timer, and send no frames after disconnect. Keep the existing
  authorization-before-stream behaviour and durable checkpoint source.
- **Acceptance criteria:**
  - a fake-timer controller test proves an unfinished job emits a timeout
    outcome without a terminal status and that the stream stops on settlement;
  - a fake response that emits `close` proves no further `progress()`/`isSettled()`
    calls occur;
  - a hook test proves a timeout `stream-end` leaves polling/EventSource alive
    and a terminal `done` still stops both;
  - no open-handle warning is introduced in unit or integration Jest.
- **Effort:** ~3 hours.
- **Resolution:** a transport deadline now emits `stream-end({ reason: 'timeout' })`
  and `done` is reserved for settled jobs. `SSE_POLL_MS`/`SSE_MAX_MS` are validated
  config in `apps/api/src/config/env.ts` and `.env.example`. The controller
  registers `response.once('close')`, checks `response.destroyed` before each
  query, and clears its pending timer. The web hook validates frame payloads with
  zod, starts/keeps its fallback poll on `stream-end`, and stops only for a
  terminal `done`. Regression coverage: fake-timer controller tests, config
  bounds, and three hook lifecycle tests.

### RF-19 — Refresh credit balances at generation boundaries (LIVE-003)

- **Problem:** generation reserves credits synchronously and captures/refunds in
  the worker, but the shell, dashboard and post editor never refresh `['me']`
  or `['credits']`. The sidebar can show the old available balance and zero
  reserved after Generate, then keep showing reserved credits after settlement.
- **Evidence:** `apps/api/src/jobs/jobs.service.ts:137-147` reserves before the
  job starts; `libs/jobs/src/runner.ts:360-379,776-799` settles later;
  `apps/web/src/components/shell.tsx:59-64` and
  `apps/web/src/app/dashboard/dashboard.tsx:34` read `me` once;
  `apps/web/src/app/posts/[postId]/post-editor.tsx:89-98` only stores the new
  job id; `apps/web/src/lib/providers.tsx:105-111` disables focus refetch.
- **Impact:** money-facing state is wrong until a manual reload, including the
  “Running low” badge and the reserved-credit figure.
- **Fix plan:** invalidate `['me']` and `['credits']` when generation is accepted
  and again when `useJobProgress` observes a terminal status. Do not change any
  credit-writing code; this is cache invalidation only.
- **Acceptance criteria:**
  - a component test with sequential `/auth/me` responses proves the shell
    reaches the post-reserve and post-settle balances without a reload;
  - the existing reserve/capture/refund ledger tests stay green;
  - no extra client-side price or credit calculation is introduced.
- **Effort:** ~2 hours.
- **Resolution:** `useJobProgress` now invalidates `['me']` and `['credits']`
  when it starts watching a non-null job id (generation accepted, credits
  reserved) and again whenever it absorbs a terminal checkpoint or `done` frame
  (worker captured/refunded). No credit-writing code was touched and no client
  price or balance arithmetic was added. Coverage: hook spy tests for start,
  terminal and nonterminal cases, plus a component test with sequential
  `/auth/me` responses proving the shell moves 50/0 → 20/30 → 20/0 without a
  reload.

### RF-20 — Show publish worker transitions in the editor (LIVE-004)

- **Problem:** the editor fetches a post's publish history once. A job scheduled
  as `SCHEDULED`/`QUEUED` keeps that badge forever because only the Schedule
  mutation invalidates the query; the worker's `PUBLISHING → PUBLISHED/FAILED`
  transitions never reach the screen while the page is open.
- **Evidence:** `apps/web/src/app/posts/[postId]/post-editor.tsx:49-53` declares a
  one-shot `publishes` query; `:402-414` invalidates it only after scheduling;
  `:420-429` renders the status badge. Sibling surfaces already poll for the
  same reason (`notification-center.tsx:36-39`, `shell.tsx:73-78`), so the gap
  is local to this query.
- **Impact:** a user watching a scheduled post sees a stale status until a
  manual reload — including a failure, which is the transition they most need.
- **Fix plan:** give `publishes` a conditional `refetchInterval`: a short
  interval while any job is `QUEUED`/`PUBLISHING`, a longer one while jobs are
  merely `SCHEDULED` (the due time can pass while the page is open), and `false`
  once every job is terminal so an old post stops polling. Keep all existing
  mutations and their invalidations; this is read-side refresh only.
- **Acceptance criteria:**
  - a component test with sequential `/posts/{postId}/publishes` responses and
    fake timers proves `QUEUED → PUBLISHED` without user action;
  - the same test proves no further requests after all jobs are terminal;
  - no real network, no wall-clock sleeps, and no change to publish writing.
- **Effort:** ~1.5 hours.
- **Resolution:** `publishes` now uses a conditional `refetchInterval`: 5s while
  any job is `QUEUED`/`PUBLISHING`, 30s while a job is only `SCHEDULED`, and off
  once every row is terminal. No publish-writing code changed. Coverage: a
  component test with sequential stub responses and fake timers proves
  `QUEUED → PUBLISHED` without interaction, proves polling stops after
  settlement, and proves the slower cadence for a future scheduled job.

### RF-21 — Refresh calendar chips while posts are due (LIVE-005)

- **Problem:** the calendar's workspace-post query runs once per month view. A
  chip shows `SCHEDULED` forever because only drag/cancel mutations refetch;
  the publisher promotes the post to `PUBLISHED`/`FAILED` without the page
  noticing.
- **Evidence:** `apps/web/src/app/calendar/calendar.tsx:49-59` declares the
  one-shot query, `:61-90` refetches only after mutations, and `:277-282` renders
  the status in the chip. The same read-side gap was fixed for publish badges in
  RF-20, so the cadence policy should be shared, not copied.
- **Impact:** an open calendar is wrong about whether content went live — the
  view people leave open all day is the one that hides publish failures.
- **Fix plan:** extract the RF-20 conditional poll into
  `apps/web/src/lib/live-status.ts` (fast while a worker owns a row, slow while
  it is merely due, off when all rows are terminal) and apply it to
  `scheduled` with post status sets. Keep month-window scoping and all mutation
  refetches; read-side refresh only.
- **Acceptance criteria:**
  - a fake-timer component test proves a chip moves `SCHEDULED → PUBLISHED`
    without interaction and that polling stops once all posts are terminal;
  - the existing calendar interaction tests stay green with real timers;
  - the RF-20 publish-history tests stay green after the helper extraction.
- **Effort:** ~1.5 hours.
- **Resolution:** extracted `pollWhileChanging()` into
  `apps/web/src/lib/live-status.ts` with the 5s/30s cadence, reused it in the
  post editor, and applied it to the calendar's month-scoped `scheduled` query
  with post status sets. Mutation refetches and month scoping are unchanged.
  Coverage: pure helper cases plus a fake-timer calendar test proving
  `SCHEDULED → PUBLISHED` and that polling stops after settlement.

### RF-22 — Keep the admin queue views live (LIVE-006)

- **Problem:** DLQ and abandoned-outbox lists are fetched once. Rows appear
  when workers fail and disappear when an admin replays them, but the console
  only learns about either from its own mutation or a full reload — while
  `PROJECT.md`'s Phase 9 DoD says dashboards show live data.
- **Evidence:** `apps/web/src/app/admin/admin-console.tsx:45-46` declares two
  one-shot queries; `:54-66` refetches only after a replay; `PROJECT.md:1360`
  requires live dashboards. The bodies are `{ jobs }`/`{ events }` objects, so
  the row-status helper from RF-21 does not apply.
- **Impact:** an admin watching the console can miss new DLQ growth or a new
  undeliverable outbox event, which are exactly the signals the page exists to
  surface.
- **Fix plan:** give both queue queries a fixed `refetchInterval` (15s — the
  lists are open-ended, so there is no terminal state at which to stop). Keep
  the replay mutations and their immediate refetches; read-side refresh only.
- **Acceptance criteria:**
  - a fake-timer component test proves a new DLQ job and outbox event appear
    without an admin action;
  - existing replay/credit-adjustment tests stay green with real timers;
  - no change to admin write endpoints or their audit rows.
- **Effort:** ~1 hour.
- **Resolution:** both `['admin', 'dlq']` and `['admin', 'outbox']` now poll
  every 15s; replay mutations still refetch immediately. No write endpoint or
  audit row changed. Coverage: a fake-timer component test proves rows created
  by workers appear without an operator click.

### RF-23 — Refresh analytics snapshots (LIVE-007)

- **Problem:** analytics queries run once per mount. The analytics worker owns
  a six-hour refresh, so a dashboard or campaign page left open never shows a
  newer snapshot even after the worker has written it.
- **Evidence:** `apps/web/src/app/analytics/analytics-overview.tsx:39-43`,
  `apps/web/src/app/campaigns/[campaignId]/campaign-analytics.tsx:21-24` and
  `apps/web/src/app/dashboard/dashboard.tsx:69-74` all declare one-shot queries;
  `PROJECT.md:1382-1383` documents the six-hour server cadence.
- **Impact:** "what to post next" advice and reach numbers can be six hours out
  of date with no indication, which undermines the analytics surface.
- **Fix plan:** add a shared five-minute `refetchInterval` to all three
  definitions. Five minutes is a bounded staleness window without hammering an
  endpoint whose underlying rows only change every six hours. No server code or
  refresh configuration changes.
- **Acceptance criteria:**
  - a fake-timer component test proves a changed overview total appears after
    the interval without a reload;
  - existing analytics suites stay green with real timers;
  - no real network and no change to the worker's refresh cadence.
- **Effort:** ~1 hour.
- **Resolution:** added `ANALYTICS_POLL_MS` (5 minutes) to the shared web live
  status module and applied it to the overview page, dashboard widget and
  campaign analytics queries. No server cadence changed. Coverage: a fake-timer
  overview test proves a changed reach total appears after the interval.

### RF-24 — Refresh the dashboard's worker-owned widgets (LIVE-008)

- **Problem:** the dashboard's upcoming-post and notification widgets are
  fetched once. A post reaches its due time, or a worker writes a notification,
  while the page is open, but neither widget changes until a reload.
- **Evidence:** `apps/web/src/app/dashboard/dashboard.tsx:54-67` declares
  one-shot `upcoming` and `notifications` queries; `:121-129` renders them as
  "next posts" and "recent activity". Analytics on the same page already has a
  cadence (RF-23), and brands/social accounts are invalidated by their own
  settings mutations, so those are not worker-owned.
- **Impact:** the landing page tells a marketer what is "about to publish" and
  what needs attention; one-shot values quietly become wrong in exactly the
  scenarios the page highlights.
- **Fix plan:** add a shared 30s `DASHBOARD_POLL_MS` in `live-status.ts` and
  apply it to `upcoming` and `notifications`. Both are open-ended lists with no
  terminal state: `posts.scheduled` is a time window (it returns posts with a
  `scheduledAt`, regardless of status) and notifications are appended by
  workers. The RF-21 status-based helper would stop an empty/settled widget and
  hide newly scheduled rows, so it does not fit here. Leave brands, accounts,
  `me` and analytics unchanged (they have their own invalidation/cadences).
- **Acceptance criteria:**
  - a fake-timer dashboard test proves a newly scheduled post and a new worker
    notification appear after the interval without interaction;
  - existing dashboard suites stay green with real timers;
  - no write endpoint, credit flow or server cadence changes.
- **Effort:** ~1 hour.
- **Resolution:** added `DASHBOARD_POLL_MS` (30s) to the shared web live-status
  module and applied it to the `upcoming` and `notifications` queries. Brands,
  social accounts, `me` and analytics keep their own invalidation/cadences.
  Coverage: a fake-timer dashboard test proves a newly scheduled post and a new
  notification appear without a reload.

### RF-25 — Stop the fallback poll when SSE recovers (LIVE-009)

- **Problem:** an SSE `error` starts the 2-second poll, but a later successful
  reconnect never stops it. The browser then receives every checkpoint over the
  stream and requests the same job over HTTP as well until the job settles.
- **Evidence:** `apps/web/src/app/posts/[postId]/job-progress.tsx:187-217` starts
  polling on `error`, `:170-185` absorbs a progress frame without touching the
  poll, and `stopPolling()` is only reached from a terminal checkpoint or
  cleanup. `job-progress.spec.tsx` covers terminal stops but not recovery.
- **Impact:** a flaky mobile connection turns one watcher into two, doubling
  read traffic for the rest of a generation and making the fallback the primary
  path that the stream was introduced to replace.
- **Fix plan:** stop the poll in the `open` listener (the stream is back) and
  after a valid `progress` frame (the stream is delivering data), while leaving
  `stream-end` and unparseable frames alone so a genuine outage keeps the
  backstop. No server or queue code changes.
- **Acceptance criteria:**
  - fake-timer tests prove a reconnect `open` and a valid `progress` frame each
    stop an already-running poll and that a later `error` can restart it;
  - existing terminal/`stream-end` lifecycle tests stay green;
  - no change to the SSE event contract or wallet refresh boundaries.
- **Effort:** ~45 minutes.
- **Resolution:** added an `open` listener that clears the fallback poll on a
  successful reconnect and a `stopPolling()` call after a valid `progress`
  frame. Unparseable frames and `stream-end` still keep the backstop. Coverage:
  two fake-timer regressions prove both recovery paths stop the poll and that a
  later `error` restarts it.

### RF-26 — Surface server SSE error frames (LIVE-010)

- **Problem:** the API sends `error({ message })` when progress polling fails,
  then closes the stream. The web client's `error` listener treats that frame
  exactly like a native transport error: it starts the fallback poll but never
  tells the user the stream failed, so the failure is invisible.
- **Evidence:** `apps/api/src/jobs/jobs.controller.ts:178-183` emits the frame;
  `apps/web/src/app/posts/[postId]/job-progress.tsx:235-245` handles every
  `error` event identically and `JobProgress` (`:80-86`) has no error field.
- **Impact:** a server-side progress failure looks like a normal reconnect. The
  user cannot distinguish "still working" from "live updates are degraded",
  even though the fallback poll is already covering the gap.
- **Fix plan:** validate the frame with zod, expose a generic retry notice on
  `JobProgress`, and render it with the existing `ErrorNotice` (`role="alert"`).
  Do **not** display or log the server's raw `message` — it can contain database
  or provider internals. Keep the current polling behavior; clear the notice on
  a valid checkpoint, a successful `open`, or a terminal result. No server event
  contract change.
- **Acceptance criteria:**
  - a fake-timer test proves a server `error` frame sets the notice and keeps
    polling, a native transport `error` does not fabricate a server failure,
    and a valid checkpoint clears the notice;
  - a view test proves the notice is exposed as an alert;
  - existing SSE lifecycle and wallet-refresh tests stay green.
- **Effort:** ~1 hour.
- **Resolution:** the `error` listener now validates a JSON `{ message }` frame
  and sets a generic `streamError` notice exposed on `JobProgress` and rendered
  as an alert. Native transport errors do not fabricate a server failure, and
  the notice clears on `open` or a valid checkpoint. Raw server messages are
  never shown. Coverage: hook and view regressions cover both event kinds and
  recovery.

### RF-27 — Align web test QueryClient defaults (LIVE-011)

- **Problem:** `renderWithProviders` builds a fresh QueryClient with
  `staleTime: 0` and the TanStack default `refetchOnWindowFocus: true`, while
  production uses `staleTime: 15_000` and disables focus refetching. Tests can
  therefore pass for components that only refresh because the harness refetches
  on focus or treats every mount as stale.
- **Evidence:** `apps/web/src/lib/providers.tsx:104-111` sets the production
  values; `apps/web/src/test/harness.tsx:185-205` creates a look-alike client
  with different values. `apps/web/src/lib/providers.spec.tsx` already treats
  the production client as the single source of retry policy.
- **Impact:** cache and live-update regressions can hide behind harness-only
  refetches. A fix verified by these tests may not refresh in the browser, and
  a harmless browser refresh can become a test-only network burst.
- **Fix plan:** export one QueryClient factory from `providers.tsx` with the
  production defaults, use it for both the app provider and the harness, and
  allow the harness to override only the deterministic knobs (no retries, no
  cache retention). Add a drift test that compares staleness and focus settings
  between the factory and the harness, plus a test proving the harness keeps its
  deterministic overrides. No application cache behavior changes.
- **Acceptance criteria:**
  - a test proves the harness inherits production `staleTime` and
    `refetchOnWindowFocus` from the shared factory;
  - a test proves the harness still disables query/mutation retries and sets
    `gcTime: 0`;
  - the existing 402 retry regression and all web component suites pass without
    relying on harness-only focus refetches.
- **Effort:** ~45 minutes.
- **Resolution:** `createQueryClient()` is now the single source of production
  defaults; `Providers` and `createTestQueryClient()` both use it. The harness
  overrides only retries and `gcTime`, so it inherits `staleTime: 15_000` and
  `refetchOnWindowFocus: false`. Coverage: default-drift, deterministic-override
  and focus-event regressions, plus the existing 402 retry and full web suites.

---

## 4. Ordered work queue (issue-first sequence)

Follow `AGENTS.md` §2: one phase at a time, previous DoD green before starting
the next issue.

1. **Done locally:** RF-02–RF-07 (P1 correctness), RF-12–RF-17, RF-13
   (deployment config), and the other rows marked ✅ FIXED in §2. Keep their
   regression tests green.
2. **RF-18 and RF-19** — closed locally (SSE lifecycle and credit balances).
3. **RF-01** — restore the live API origin once the Vercel/Render host is set.
4. **RF-09, RF-14** — finish the proxy allow-list and Redis outage posture, and
   schedule a real backup; both need deployment-environment access.
5. **RF-10, RF-08** — real email and real publish + OAuth (start as soon as
   credentials exist; the latter is the longest lead item); then real
   AI/S3 verification (AUD-05) and a billing non-goal decision (DEPLOY-02).
6. **RF-11, OPS-01, OPS-02** — infrastructure evidence: compose boot, panels,
   alerts, load/soak and a real backup/restore drill.
7. Remaining P2/P3 items, starting with §2.6 and §2.8, the documentation
   contradictions from §2.8.1, and the Phase 10 polish items.
   LIVE-004–LIVE-011 are closed locally (RF-20–RF-27).

**Exit criterion for "production ready":** every gate in
`PRODUCTION_READINESS.md §2` shows PASS with external evidence, not just local
green tests.

---

## 5. Closed records (kept for traceability)

| ID                                | Closed by                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------ |
| AUD-01, AUD-03                    | Production fail-fast guards for mock AI/analytics providers                    |
| AUD-07, AUD-15, AUD-39            | Stray temp file removed; migration gap documented; audit docs reconciled       |
| AUD-16                            | Relative `/api/v1` base URL crash fixed (`c0d015f`)                            |
| AUD-17, AUD-34                    | SSE lifecycle and `CANCELLED` terminal state fixed with regression tests       |
| AUD-18                            | Schedule/cancel writes `SCHEDULED`/`APPROVED` atomically                       |
| AUD-19                            | Ledger pagination `offset` passed through                                      |
| AUD-20, AUD-21                    | Sign-out rejection handled; 402 is non-retryable                               |
| AUD-25, AUD-31                    | Verified non-defects: token encryption, `done` reconciliation                  |
| AUD-30/32/33                      | Stale progress reset, intent-bound idempotency keys, abortable upload/poll     |
| AUD-09/10/12/13                   | Lease-loss propagation, logout throttle, JSONB default, settled-job scope      |
| AUD-22                            | `posts.created_by` + four-eyes approval, with legacy-null exception            |
| AUD-23/24/28/29                   | Stage routing, guarded publisher writes, event-ID job IDs, refund acks         |
| DEPLOY-03/04/06/07/09/10/11/12    | Manifest hardening, shared rate limits, health gate, worker parity, secrets    |
| FE-06                             | `POST /workspaces` creates the workspace and OWNER membership atomically       |
| AUD-06                            | Spec and Jest gates aligned; per-path gates enforced with a drift test         |
| AUD-14/AUD-27                     | Unused refresh-secret requirement removed from config and deployments          |
| AUD-08/AUD-40                     | Jest handles traced to a test timer and two DB pools; teardown now closes them |
| LIVE-001/LIVE-002                 | SSE timeout is non-terminal and disconnect stops server polling                |
| LIVE-003                          | Wallet balances refresh at reserve and settlement without a reload             |
| LIVE-004                          | Publish badges follow worker transitions and polling stops when settled        |
| LIVE-005                          | Calendar chips follow publish transitions; polling stops on settlement         |
| LIVE-006                          | Admin DLQ/outbox rows appear without a reload                                  |
| LIVE-007                          | Analytics snapshots refresh on a five-minute client cadence                    |
| LIVE-008                          | Dashboard upcoming posts and notifications refresh every 30s                   |
| LIVE-009                          | Fallback poll stops when SSE reconnects or delivers a checkpoint               |
| LIVE-010                          | Server error frames surface a generic alert; raw messages stay hidden          |
| LIVE-011                          | Test QueryClient inherits production staleness and focus behavior              |
| AUD-35                            | Pre-deploy script passes `bash -n`                                             |
| SEC-01 / ARCH-01                  | DB, Redis and S3 readiness probes registered at bootstrap                      |
| SEC-05                            | Magic-byte MIME verification on upload                                         |
| SEC-06                            | Refresh-token family revocation on reuse                                       |
| SEC-07 / SEC-08 / SEC-09 / SEC-10 | CSP, digest pinning, Dependabot, Bull Board admin auth                         |
| ARCH-02 / ARCH-05 / ARCH-08       | Worker metrics servers, notifications consumer, publish replay endpoint        |
| Phase 11                          | Festival marketing generator shipped on the existing pipeline                  |

---

## 6. How to add an issue (rule)

1. Add a row to §2 with a stable ID (reuse `AUD-*`/`SEC-*`/`ARCH-*` when the
   issue already has one).
2. For P0/P1, add a detail card in §3 using the exact headings
   **Problem / Evidence / Impact / Fix plan / Acceptance criteria**.
3. Only then open a branch. Update the status to ✅ FIXED in the same commit
   that lands the regression test, and update the older linked design doc so
   the two no longer disagree.
4. If the spec must change, change `PROJECT.md` in the same commit and note the
   assumption in the commit message.
