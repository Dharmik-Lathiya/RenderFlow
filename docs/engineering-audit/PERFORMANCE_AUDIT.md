# Performance & Reliability Audit — RenderFlow

> Read-only assessment plus locally executed verification, 2026-11-20.
> This audit reports what was measured. It does not invent throughput numbers.
> Statuses reconciled 2026-11-28 with the consolidated issue register; the
> reliability defects below marked FIXED are implemented, not merely planned.
> `issues/ISSUE-FIRST.md` is the current status authority.

## 1. Summary

| Area                               | Status     | Notes                                                                                 |
| ---------------------------------- | ---------- | ------------------------------------------------------------------------------------- |
| Credit reserve concurrency         | PASS       | 100 parallel reserves covered in `tests/integration/credit-engine.spec.ts`            |
| Stage machine / checkpoints        | PASS       | Unit + integration + chaos, including real SIGKILL resume                             |
| Lease / heartbeat mechanism        | FIXED      | Confirmed lease loss aborts generation work (`JOB_LEASE_LOST`) (AUD-09)               |
| Content→media handoff              | FIXED (P1) | `job.stage_completed` carries `nextStage`; the relay routes by it (AUD-23)            |
| Publisher lease ownership          | FIXED (P1) | Post-claim writes are guarded by `status=PUBLISHING` and `worker_id` (AUD-24)         |
| Outbox at-least-once delivery      | FIXED      | BullMQ IDs use the outbox row id; duplicate delivery dedupes (AUD-28)                 |
| Queue backpressure / drain         | NOT TESTED | k6 load script exists; no load gate in CI                                             |
| Shutdown / drain order             | OPEN       | Dependency ordering needs verification (AUD-38)                                       |
| Observability wiring               | PARTIAL    | Metrics/alerts/Grafana provisioned; Redis scrape target and `METRICS_PORT` need fixes |
| Grafana rendering / alert delivery | BLOCKED    | No Docker daemon and no real webhook receiver                                         |

## 2. What is verified

- **Credit hot path.** Reserve/capture/refund are single guarded transactions.
  The integration suite exercises 100 parallel reserves and C1–C12 invariants;
  all 543 integration tests pass on real Postgres in the reconciled tree.
- **Rendering.** Real FFmpeg render tests produce real media locally; no mock is
  used for the render itself (`tests/integration/ffmpeg-render.spec.ts`).
- **Failure recovery.** Chaos R1–R5 passes 40/40, including a real SIGKILL inside
  `SCRIPT`, lease expiry, reaper requeue with the original payload, checkpoint
  resume in a second process, and exactly one capture/refund.
- **Idempotent generation settlement.** A settled job is never re-queued; chaos
  asserts zero ledger drift after each scenario.
- **Index coverage.** `tests/integration/schema-indexes.spec.ts` pins the indexes
  the hot queries need.
- **Browser timings (not performance SLOs).** The seeded 14-test Playwright
  journey completes in roughly 24–28 s locally, with the full signup→schedule
  flow around 4–6 s per project. These numbers describe the test harness only.

## 3. Reliability defects from the audit pass (current status)

The issue descriptions below are historical; the FIXED labels are current as of
2026-11-28. Open items remain listed only where external evidence is needed.

### AUD-23 — content→media handoff can stall (P1, FIXED)

`libs/jobs/src/runner.ts` emits `job.stage_completed` with the **completed**
stage. The outbox relay routes directly from that stage using the owner map in
`libs/common/src/queues/queue-names.ts`. After `SCRIPT`, the event routes back to
the content worker, which sees `IMAGE` as the next stage and returns `HANDED_OFF`
without publishing a media-queue message. Capture occurs only after all stages
complete, so credits can remain reserved indefinitely. The integration test at
`tests/integration/job-runner.spec.ts:421-443` currently codifies the completed-
stage routing.

Fixed: the event carries `nextStage` and the relay routes by it, with a fallback
for legacy events. Relay→queue coverage replaced the direct `runJob()` assertion.

### AUD-09 — heartbeat loss is not propagated (P1, FIXED)

`HeartbeatHandle.lost` was created by the lease machinery but never consumed by
`handleGenerationJob`. Fixed: only a confirmed lease loss (`renewLease === false`)
aborts the stage; a transient database error is retried, and a stale worker
settles nothing.

### AUD-24 — publisher lease ownership after claim (P1, FIXED)

The initial publish claim is guarded (`libs/social/src/publisher.ts:112-157`),
but release, reclaim, heartbeat, failure update, and `markPublished` filter only
by job ID (`processor.ts:200-215,489-502,521-541`; `publisher.ts:275-286,307-326`).
A stale worker can extend or clear another worker's lease and overwrite terminal
status. Fixed: every post-claim write is guarded with
`status='PUBLISHING' AND worker_id=…`.

### AUD-28 / AUD-29 — outbox and refund message semantics (FIXED)

Deterministic BullMQ IDs derived from an insufficiently unique event identity
could collapse distinct outbox events, and `credits.refunded` messages lacked
explicit terminal no-op/ack semantics. Fixed: job IDs use the outbox row id,
refunds are acked in place, and replay tests cover the terminal no-op path.

### AUD-08 / AUD-40 — Jest open handles (FIXED)

The unit warning came from a five-second timer owned by the `withTimeout` abort
test in `libs/ai/src/runtime.spec.ts`; it was never cleared when the abort
listener rejected. The test now runs on fake timers and clears its own timer.

The integration warning had a separate cause that in-band
`--detectOpenHandles` could not expose: `setupTestDatabase()`'s `pg.Pool` and the
`getDb()` singleton pool opened by directly constructed services were never
ended. `teardownTestDatabase()` now closes both; two `beforeEach` resets use
`truncateAll()` so they do not close the pool mid-suite. A regression spec
asserts both pools are closed, and both Jest configs now exit cleanly in normal
worker mode and with `--detectOpenHandles`.

### AUD-35–AUD-38 — operational wiring

- Pre-deploy script bash bug: validate with `bash -n` and fix.
- Prometheus Redis scrape target points at the Redis protocol port, not a Redis
  exporter; add `redis_exporter` or remove the target.
- `METRICS_PORT` is a single variable used by multiple processes; local E2E had
  to assign 4010–4013 manually. Use per-service env vars or unique defaults.
- Shutdown drain order must be verified so consumers stop before their DB/Redis
  dependencies close.

## 4. Not measured

No k6 results, p50/p95/p99 latency, sustained throughput, queue-depth recovery
time, image-build timing, or Docker Compose boot timing were produced here. The
load script exists under `tests/load/`, and CI has a load job, but this audit did
not run it and does not claim those gates pass.

Real S3 and real provider latency are also unmeasured. The local S3 stub used for
E2E exists only to complete the browser journey; it is not a performance
substitute for MinIO or the production object store.

## 5. Recommendations before any production claim

1. ~~Fix AUD-23 and AUD-24, then add relay→queue and lease-race integration tests.~~ DONE.
2. ~~Consume heartbeat loss (AUD-09) and prove mid-stage cancellation.~~ DONE.
3. ~~Resolve outbox/refund message semantics (AUD-28/AUD-29).~~ DONE.
4. Run k6 load and same-minute publish tests; record actual p95 and recovery times.
5. Fix observability wiring (AUD-35–AUD-38) and verify Grafana/alert delivery in
   the compose stack once Docker is available.
