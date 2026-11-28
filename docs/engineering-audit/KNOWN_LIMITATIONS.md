# Known Limitations — RenderFlow

> Honest list of what is missing, unverified, or only partially working.
> Updated 2026-11-20. Status labels match `MASTER_AUDIT.md`.
> Reconciled 2026-11-28 with the consolidated issue register; items listed as
> fixed below are implemented and tested, not merely planned.

## Production blockers

1. **No real social publish adapter (AUD-02).** The publisher worker now refuses
   to boot in production rather than falsely reporting publication, but no post
   can actually be published to LinkedIn, Instagram, Facebook, or WhatsApp.
2. **No OAuth authorization-code flow (AUD-04).** `POST /social-accounts` accepts
   a caller-supplied token. It is encrypted at rest and never returned, but the
   connection path is not suitable for real users.
3. **Real providers never verified (AUD-05).** No real OpenAI/Anthropic/Replicate/
   ElevenLabs, Resend/SMTP, S3, Instagram Graph, or billing credentials were
   available. Interfaces and mock adapters are tested; live request/response
   handling is not.
4. **Live deployment has no configured API host (RF-LIVE-01).** The pushed login
   fix is present in the live bundle (`relative.invalid` is served), but
   `https://renderflowapp.vercel.app/api/v1/health/live` returns 404. Until
   `API_INTERNAL_URL` is set on the web deployment, the rewritten `/api/v1`
   path has nowhere to go and sign-in still cannot succeed.

AUD-22, AUD-23 and AUD-24 are **FIXED** and are no longer blockers: migration
0018 records `posts.created_by` (author approval refused with 403; legacy NULL
authors allowed and logged), `job.stage_completed` carries `nextStage` and the
relay routes by it, and post-claim publisher writes are guarded by `PUBLISHING`
plus `worker_id` so stale workers emit no events.

## Reliability / correctness gaps

- AUD-09, AUD-28 and AUD-29 are **FIXED**: confirmed lease loss aborts generation
  work with `JOB_LEASE_LOST` (no stale refund, retry, checkpoint or rethrow),
  BullMQ job IDs use the outbox row id so distinct events queue separately while
  duplicate delivery dedupes, and `credits.refunded` is acked in place with
  `NO_QUEUE_EVENTS` preventing redundant pushes.
- AUD-30/32/33 are **FIXED**: regenerated job ids reset progress state, the
  Generate idempotency key is intent-bound, and polling/upload aborts are
  guarded. AUD-31 was verified as a non-defect (no `done` reconciliation issue).
- Jest open handles (AUD-08/AUD-40) are FIXED: a test-owned timer and two
  unclosed integration Postgres pools are now cleaned up; both configs exit in
  normal worker mode and under `--detectOpenHandles`.
- Shutdown drain ordering is unverified (AUD-38).

## Operational / deployment gaps

- Docker daemon is unavailable locally, so `docker compose up --build`, image
  builds, MinIO, Grafana rendering, and alert delivery were not verified. CI
  contains the jobs; this audit did not observe their results.
- The local E2E run used a disposable S3-compatible stub, rate limiting disabled,
  and a reseeded `pricing_rules` table. It proves the browser flow, not the
  production infrastructure.
- `next dev` hydration fails locally because the HMR websocket handshake returns
  `net::ERR_INVALID_HTTP_RESPONSE`; E2E was run against the built standalone web
  server instead.
- The pre-deploy script defect (AUD-35) is **FIXED**; Prometheus Redis scrape
  target is not an exporter (AUD-36) and `METRICS_PORT` collisions require manual
  per-process overrides locally (AUD-37).
- No k6 load results, queue-drain timing, same-minute publish burst test, p95
  latency, or Grafana panel/alert-receiver verification was produced.

## Documentation / configuration gaps

- Coverage gates are now documented and enforced together (AUD-06 FIXED): a
  merged LCOV report with a true 95% floor is still a future improvement.
- Several direct `process.env` reads bypass the validated config boundary
  (AUD-11/AUD-26).
- `JWT_REFRESH_SECRET` was removed; refresh tokens stay opaque hashes
  (AUD-14/AUD-27 FIXED).
- AUD-12 and AUD-13 are **FIXED**: migration 0017 defaults `brands.colors` to
  `'[]'::jsonb`, and `JobsService.isSettled()` enforces workspace scope in the
  helper itself.
- `POST /auth/logout` is now throttled via `LOGOUT_IP` (AUD-10 FIXED).
- DEPLOY-03/04/06/07/09/10/11/12 are **FIXED in config**: Render Redis
  `ipAllowList` is empty, the shared rate-limit store is used, Render/Railway
  check `/health/ready`, Railway includes `analytics-worker`, Grafana credentials
  and the Slack webhook are required from the environment, Render S3 credentials
  are `sync:false`, and CI pins Node via `.node-version`. DEPLOY-08 is PARTIAL:
  the docs are reconciled (Neon for the Railway demo vs Render Postgres), but no
  scheduled backup exists and no restore drill has been observed.
- The demo document references `https://api-production.up.railway.app/api/v1`,
  which has not been verified with `/health/ready`; the live web origin in
  RF-LIVE-01 remains unverified.

## What is explicitly _not_ a limitation

- The credit engine's core invariants, guarded transactions, append-only ledger,
  and single-charge behavior are verified by unit, integration, and chaos tests.
- Social tokens are encrypted at rest and omitted from API responses.
- The relative API base URL fix is deployed and no longer throws before `fetch()`.
- The built standalone web app hydrates and completes the full browser journey
  with mock providers and local infrastructure.
