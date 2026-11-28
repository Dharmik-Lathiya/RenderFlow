# Security Audit — RenderFlow

> Read-only verification against the current working tree, 2026-11-20.
> Statuses use **FIXED**, **OPEN**, **MITIGATED**, or **BLOCKED** and map to the
> issue IDs in `MASTER_AUDIT.md`.
> Statuses reconciled 2026-11-28 with the consolidated issue register: AUD-09,
> AUD-10, AUD-12, AUD-13, AUD-22, AUD-23, AUD-24, AUD-28 and AUD-29 are FIXED.

## 1. Summary

| Area                            | Status           | Notes                                                                                                                                          |
| ------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Password hashing / auth cookies | PASS             | argon2, httpOnly SameSite cookies, CSRF header on writes; covered by `auth.spec.ts`                                                            |
| Workspace tenancy               | PASS with caveat | `WorkspaceAccessService.scope()` is the choke point; `isSettled` is workspace-scoped (AUD-13 FIXED); every **new** endpoint still needs review |
| Credit mutation boundary        | PASS             | Only `libs/credits` writes wallets/ledger; constraints and guarded transactions tested                                                         |
| Provider mode safety            | MITIGATED        | Mock AI/social in production now fails at boot; real social publishing still absent                                                            |
| Social token encryption at rest | PASS             | AES-256-GCM; tokens omitted from API responses                                                                                                 |
| OAuth / real platform publish   | BLOCKED          | No authorization-code flow, no real publish adapter; needs platform credentials                                                                |
| Approval separation             | FIXED            | `posts.created_by` added by migration 0018; author cannot approve their own post (AUD-22)                                                      |
| Publisher lease ownership       | FIXED            | Post-claim writes guarded by `status=PUBLISHING` and `worker_id` (AUD-24)                                                                      |
| Public logout rate limiting     | FIXED            | `@Public()` logout is throttled by the config-driven `LOGOUT_IP` rule (AUD-10)                                                                 |
| Config boundary                 | OPEN             | Several direct `process.env` reads remain outside validated config                                                                             |
| Required-but-unused JWT secret  | OPEN             | `JWT_REFRESH_SECRET` is validated but refresh tokens are opaque hashes                                                                         |
| Coverage gates                  | OPEN             | Documented 95% credits/state-machine gate is not enforced                                                                                      |

**Production decision impact:** the missing real publish path and OAuth, the
unverified live API origin (RF-LIVE-01), and unverified external controls keep the
system **NOT PRODUCTION READY** even though the locally runnable tests pass and
the former P1 items above are fixed.

## 2. Findings and evidence

### FIXED — mock providers in production (AUD-01, AUD-02, AUD-03)

`libs/ai/src/factory.ts` now refuses mock text/image/TTS modes when
`NODE_ENV=production`; `apps/analytics-worker/src/main.ts` refuses mock social
metrics; `apps/publisher-worker/src/main.ts` refuses both mock and `real` social
publish modes until a real adapter exists. Regression tests:
`libs/ai/src/factory.spec.ts`, `libs/common/src/config/provider-mode.spec.ts`,
`libs/social/src/provider-guard.spec.ts`.

The publisher guard is a mitigation, not an implementation: a production
deployment fails fast rather than falsely reporting publication.

### FIXED (P1) — self-approval by OWNER (AUD-22)

`posts.created_by` was added by migration 0018 with a backfill. Post creation
records the author, and `approvePost` now refuses approval by the author with
403 `FORBIDDEN`. Legacy rows with a NULL author remain approvable and the case is
logged, so historical posts are not stranded. The role gate and audit trail
remain in place; self-review is no longer possible on new posts.

### FIXED (P1) — publisher lease ownership (AUD-24)

The claim remains guarded with `SELECT ... FOR UPDATE SKIP LOCKED` and
lease/status predicates. Every post-claim write — release, reclaim, heartbeat,
failure update and `markPublished` — is now additionally guarded by
`status='PUBLISHING' AND worker_id=…`. A stale worker whose guard affects zero
rows emits no events, stops its heartbeat and does not advance the post or
overwrite terminal status.

### PASS — social token encryption

AES-256-GCM is implemented in `libs/social/src/tokens.ts:32-124`, keys are
validated, tokens are encrypted before insert/upsert
(`apps/api/src/publishing/social-accounts.service.ts:93-151`), stored in
`socialAccounts.token` (`libs/db/src/schema.ts:496-520`), and excluded from API
views (`social-accounts.service.ts:37-53,245-257`;
`publishing.controller.ts:109-129`).

### BLOCKED — real OAuth and publish

`connectAccountSchema` requires a caller-supplied `accessToken`
(`apps/api/src/publishing/social-accounts.service.ts:24-35`) and the controller
accepts it directly (`publishing.controller.ts:109-113`). There is no
authorization-code exchange. Combined with the missing real publish adapter,
real platform publishing cannot be verified without credentials and adapter work.

### FIXED (P2) — public logout rate limiting (AUD-10)

`POST /auth/logout` is still `@Public()` and state-changing, but it now carries
`@RateLimit({ scope: 'ip' })` backed by the config-driven `LOGOUT_IP` rule
(`RATE_LIMIT_LOGOUT_IP`). It no longer stands out from the neighbouring public
auth routes as an unthrottled write.

### OPEN (P2) — config boundary leaks

Direct reads remain at `apps/api/src/admin/admin.controller.ts:119`,
`apps/api/src/auth/auth.controller.ts:277,311`,
`apps/api/src/jobs/moderation.service.ts:65`, and
`apps/api/src/metrics/bull-board.ts:177`; workers also use local helpers
(`apps/content-worker/src/main.ts:48-50,77,88-90`). `OUTBOX_MAX_ATTEMPTS` is read
directly and is absent from `apps/api/src/config/env.ts`. Fix by adding keys to
validated zod schemas and injecting typed values.

### OPEN (P3) — legacy `JWT_REFRESH_SECRET`

Validated at `apps/api/src/auth/auth.config.ts:20-22,57-64` and
`apps/api/src/config/env.ts:30`, but access tokens use only
`JWT_ACCESS_SECRET` (`auth.service.ts:550-555`; `auth.guard.ts:83`) and refresh
tokens are opaque SHA-256 hashes (`password.ts:130-144`;
`auth.service.ts:557-569`). `OPERATIONS.md:354` already notes rotation has no
effect. Remove the requirement or implement signed refresh tokens consistently.

### FIXED / accepted — migration journal gap `0002`

The jump from `idx: 1` to `idx: 3` in `libs/db/drizzle/meta/_journal.json` is
intentional; the no-op guard documents it at
`scripts/fix-migration-journal.mjs:35-40`. No `0002*` migration was ever
generated. Stale wording in `PROJECT.md` was corrected in this audit.

### OPEN (P2) — coverage gates not enforced

Spec (`PROJECT.md:1591-1594`) requires ≥95% for credits/state machines and ≥80%
overall. `jest.config.js:169-178` enforces only global 80% and excludes
credit-critical files (`:111-128`) plus runner/lease/reaper (`:93,99-100`).
`jest.integration.config.js:143-168` sets a lower floor (70% global; 75% lines
for credits). CI runs both commands but produces no merged report that enforces
the documented gates. Either merge LCOV data and enforce per-path gates or amend
the spec.

### FIXED (P3, latent) — unscoped settlement helper (AUD-13)

`JobsService.isSettled(jobId)` now enforces workspace scope in the helper itself,
in addition to the SSE caller's authorization, so it is safe to reuse.

## 3. Verification performed

- `pnpm lint`, `pnpm typecheck`, `pnpm test`: PASS (96 suites / 1197 tests).
- Integration against real Postgres: PASS (31 suites / 533 tests), including
  workspace isolation, auth, CSRF, credits, and publishing suites.
- Chaos R1–R5: PASS (40/40), including real SIGKILL recovery and single-capture
  invariants.
- Browser journey: PASS (14/14) in two Playwright projects.

No live social, AI, email, billing, or S3 credentials were available; absence of
a failure here is not evidence those integrations are secure in production.
