# Production Readiness — RenderFlow

> Final gate assessment, 2026-11-20.
> Status reconciled 2026-11-28 with the consolidated issue register: AUD-09,
> AUD-10, AUD-12, AUD-13, AUD-22, AUD-23, AUD-24, AUD-28 and AUD-29 are FIXED,
> as are DEPLOY-03/04/06/07/09/10/11/12 in config. DEPLOY-08 is PARTIAL: docs
> reconciled, but no scheduled backup or observed restore drill.
> **Decision: NOT PRODUCTION READY**

## 1. Decision

RenderFlow is **NOT PRODUCTION READY**.

The application's in-process machinery is in good shape: the full local
verification matrix passed twice consecutively, including browser journeys and
chaos recovery, and the former P1 correctness defects are fixed. However,
production readiness is still blocked by missing real publishing, unverified
external providers, an incompletely configured live deployment (RF-LIVE-01), and
missing operational evidence. Shipping now would either fail closed at boot
(after the new guards) or, if those guards were bypassed, claim work that did not
happen.

## 2. Gate matrix

| Gate                                   | Status           | Evidence / blocker                                                                                                                                                                                   |
| -------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build                                  | PASS             | `pnpm build` 20/20 on both passes                                                                                                                                                                    |
| Lint / typecheck                       | PASS             | lint clean; typecheck 33/33 on both passes                                                                                                                                                           |
| Unit tests                             | PASS             | 96 suites / 1197 tests on both passes                                                                                                                                                                |
| Integration (real Postgres)            | PASS             | 31 suites / 533 tests on both passes                                                                                                                                                                 |
| Chaos R1–R5                            | PASS             | 40/40, 0 skip on both passes; real SIGKILL recovery                                                                                                                                                  |
| Browser journeys                       | PASS             | 14/14 in chromium + mobile on both clean passes; see `USER_FLOW_TESTS.md`                                                                                                                            |
| Credit invariants C1–C12               | PASS             | unit + integration + chaos; one charge, idempotent refund, no ledger drift                                                                                                                           |
| Tenancy / RBAC                         | PASS with caveat | Scoped services and tests exist; `isSettled` is workspace-scoped (AUD-13) and author self-approval is refused (AUD-22); new endpoints still need review                                              |
| Provider fail-fast                     | PASS             | Mock AI/social refused in production; real publish still unavailable (AUD-01–AUD-03)                                                                                                                 |
| Real AI provider verification          | BLOCKED          | No credentials                                                                                                                                                                                       |
| Real social OAuth/publish              | BLOCKED          | No authorization-code flow and no real publish adapter                                                                                                                                               |
| Real email / S3 / billing verification | BLOCKED          | No credentials                                                                                                                                                                                       |
| Docker compose / image builds          | BLOCKED          | No Docker daemon locally; CI exists but results were not part of this audit                                                                                                                          |
| Observability                          | PARTIAL          | Metrics/alerts/Grafana config and drift tests exist; Grafana/Slack secrets now required from env (DEPLOY-09/10), but panel render, alert delivery, Redis exporter, and port layout remain unverified |
| Load / soak                            | NOT DONE         | k6 script exists; no measured p95, queue drain, or burst result                                                                                                                                      |
| Coverage gates                         | PASS             | Spec table matches enforced unit/integration gates, including credits and stage machine (AUD-06)                                                                                                     |
| Live web deployment                    | PARTIAL          | Login fix deployed, but `/api/v1/health/live` returns 404 — no API host configured (RF-LIVE-01 remains blocked/unverified)                                                                           |
| Backup / restore drill                 | NOT DONE         | DEPLOY-08 is PARTIAL: docs are reconciled (Neon for Railway demo vs Render Postgres), but no scheduled backup exists and no restore drill has been observed                                          |
| External pentest / WAF                 | BLOCKED          | SEC-11/SEC-12 remain open; no external verification                                                                                                                                                  |

## 3. Blocking work, in order

1. **Configure the live API path.** Set `API_INTERNAL_URL` (or a public
   `NEXT_PUBLIC_API_URL`) on the Vercel web project and
   `CORS_ORIGINS=https://renderflowapp.vercel.app` on the API. Verify
   `GET /api/v1/health/ready` through the web origin before retesting sign-in.
2. **Implement real social publishing** behind `libs/social`, plus the OAuth
   authorization-code flow and token refresh. Remove the boot guard only after a
   real adapter can actually publish.
3. **Re-verify the now-fixed P1 correctness work:** AUD-09 (lease-loss abort),
   AUD-22 (self-approval), AUD-23 (next-stage handoff), AUD-24 (publisher lease
   ownership), AUD-28/AUD-29 (outbox/refund message semantics) are FIXED and must
   pass in the final matrix before a production claim.
4. **Verify external providers** with real credentials: AI text/image/TTS, S3,
   SMTP/Resend, Instagram Graph, and billing or a documented billing non-goal.
5. **Run the infrastructure gates:** Docker Compose boot, image builds, MinIO
   bucket init, Prometheus/Grafana panel render, alert delivery, and a real
   backup/restore drill against the chosen production storage.
6. **Run load/soak tests** and publish actual p95 latency and queue-recovery
   numbers.
7. **Keep the documented gates aligned with CI** (AUD-06 FIXED): update
   `PROJECT.md §13.6` and the Jest configs together, then re-run both coverage
   commands.
8. **Re-run the full verification matrix:** lint/typecheck/unit, build,
   integration, chaos, E2E, then the external checks above. Two consecutive clean
   local passes are necessary but not sufficient for a production claim.

## 4. What was fixed in this audit

- Production fail-fast guards for mock AI/social/analytics providers.
- Live login relative-URL crash (`c0d015f`, already pushed).
- SSE/fallback-poll lifecycle, terminal status handling, and zod validation.
- Scheduled-post status transitions and cancellation restore.
- Credit ledger pagination offset.
- Sign-out rejection handling and 402 retry policy.
- Stale audit docs, stray temp file, and migration-name documentation.
- Regression tests for every local fix above.
- Later reconciled fixes: lease-loss abort with `JOB_LEASE_LOST` and heartbeat
  lifecycle (AUD-09), logout throttling via `LOGOUT_IP` (AUD-10), migration 0017
  `'[]'::jsonb` colors default (AUD-12), workspace-scoped `isSettled` (AUD-13),
  authored posts with self-approval refused (AUD-22), `nextStage` handoff
  (AUD-23), lease-guarded publisher writes (AUD-24), outbox-row-ID BullMQ job
  IDs (AUD-28), and in-place refund ack with `NO_QUEUE_EVENTS` (AUD-29).
- Deployment config: empty Render Redis `ipAllowList`, `/health/ready` probes on
  Render/Railway, `analytics-worker` on Railway, required Grafana credentials and
  Slack webhook, `sync:false` Render S3 credentials, and CI `.node-version`
  (DEPLOY-03/04/06/07/09/10/11/12). DEPLOY-08 is PARTIAL: docs reconciled, but no
  scheduled backup or observed restore drill.

## 5. Non-blocking follow-ups

- Jest open handles (AUD-08/AUD-40) are FIXED: no warning from either Jest
  config after cleaning up a test-owned timer and the integration harness's
  Postgres pools.
- Config-boundary cleanup (AUD-11/AUD-26). The unused `JWT_REFRESH_SECRET`
  (AUD-14/AUD-27) is FIXED.
- `brands.colors` default (AUD-12) and scoped settlement helper (AUD-13) are
  FIXED, as are the pre-deploy script (AUD-35) and the UI state/idempotency/abort
  items (AUD-30/32/33); AUD-31 was verified as a non-defect.
- Redis exporter, `METRICS_PORT`, and shutdown drain order (AUD-36–AUD-38).
- DEPLOY-08 is PARTIAL: docs reconciled; a scheduled backup and an observed
  restore drill (ARCH-09) are still missing.

None of these changes the decision on its own, but they should be scheduled
before a later readiness review.
