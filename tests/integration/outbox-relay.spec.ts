import { eq } from 'drizzle-orm';

import { QUEUE_NAMES } from '@renderflow/common';
import { generationJobs, outboxEvents } from '@renderflow/db';
import {
  InMemoryPublisher,
  OutboxRelay,
  countAbandoned,
  countPending,
  delayForEvent,
  queueForEvent,
  relayOnce,
} from '@renderflow/outbox';
import { reserve } from '@renderflow/credits';

import { createUserWithBonus } from './helpers/auth-fixtures';
import { seedPricing } from './helpers/credit-fixtures';
import {
  setupTestDatabase,
  teardownTestDatabase,
  truncateAll,
  type TestDb,
} from './helpers/test-database';

/**
 * The outbox relay against a real database (AGENTS.md rule 6, PROJECT.md
 * section 6).
 *
 * The point of the outbox is that a crash between "the transaction committed"
 * and "the queue got the message" loses nothing. That is only true if the relay
 * reads committed rows, publishes them, and marks them processed - and these
 * tests poke each of those steps, including the awkward ones: two relays racing,
 * a publisher that dies mid-batch, and a relay that marks nothing.
 *
 * `InMemoryPublisher` is used rather than BullMQ because Redis is not part of
 * this environment. What is under test here is the relay, not the queue.
 */

describe('outbox relay', () => {
  let db: TestDb;

  beforeAll(async () => {
    db = await setupTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase(db);
  });

  beforeEach(async () => {
    await truncateAll(db);
    await seedPricing(db);
  });

  describe('event routing', () => {
    it('sends each event to the queue that owns its work', () => {
      // A stage hand-off is how a reel crosses from content to media without
      // either worker knowing the other exists. An unroutable event falls back
      // to content rather than disappearing with credits still reserved.
      expect(queueForEvent('job.created')).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('job.stage_completed', { stage: 'PLAN' })).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('job.stage_completed', { stage: 'SCRIPT' })).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('job.stage_completed', { stage: 'SCRIPT', nextStage: 'IMAGE' })).toBe(
        QUEUE_NAMES.MEDIA,
      );
      expect(queueForEvent('job.stage_completed', { stage: 'IMAGE' })).toBe(QUEUE_NAMES.MEDIA);
      expect(queueForEvent('job.stage_completed', { stage: 'VOICE' })).toBe(QUEUE_NAMES.MEDIA);
      expect(queueForEvent('job.stage_completed', { stage: 'RENDER' })).toBe(QUEUE_NAMES.MEDIA);
      expect(queueForEvent('post.scheduled')).toBe(QUEUE_NAMES.PUBLISH);
      expect(queueForEvent('publish.retry')).toBe(QUEUE_NAMES.PUBLISH);
      expect(queueForEvent('post.published')).toBe(QUEUE_NAMES.ANALYTICS);
      expect(queueForEvent('post.publish_failed')).toBe(QUEUE_NAMES.NOTIFICATIONS);

      expect(queueForEvent('job.stage_completed')).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('job.stage_completed', { stage: 42 })).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('job.stage_completed', { stage: 'UNKNOWN' })).toBe(QUEUE_NAMES.CONTENT);
      expect(queueForEvent('unrecognised.event')).toBe(QUEUE_NAMES.CONTENT);
    });

    it('clamps a schedule delay to zero instead of publishing in the past', () => {
      const now = Date.parse('2026-01-01T00:00:00.000Z');

      expect(delayForEvent('job.created', {}, now)).toBeUndefined();
      expect(delayForEvent('post.scheduled', {}, now)).toBeUndefined();
      expect(delayForEvent('post.scheduled', { scheduledAt: 42 }, now)).toBeUndefined();
      expect(delayForEvent('post.scheduled', { scheduledAt: 'not-a-date' }, now)).toBeUndefined();
      expect(
        delayForEvent('post.scheduled', { scheduledAt: '2026-01-01T00:00:10.000Z' }, now),
      ).toBe(10_000);
      expect(
        delayForEvent('post.scheduled', { scheduledAt: '2025-12-31T23:59:59.000Z' }, now),
      ).toBe(0);
    });
  });

  const WORKSPACE = '11111111-1111-4111-8111-111111111111';

  /** Emits `count` job.created events the way the API does. */
  async function emit(count: number): Promise<string[]> {
    const user = await createUserWithBonus(db, { bonus: 500 });
    const ids: string[] = [];

    for (let index = 0; index < count; index += 1) {
      const jobId = await db.transaction(async (tx) => {
        const reservation = await reserve(tx, {
          userId: user.id,
          kind: 'CAPTION',
          workspaceId: WORKSPACE,
        });
        return reservation.jobId;
      });
      ids.push(jobId);
    }

    return ids;
  }

  async function rows() {
    return db
      .select({
        id: outboxEvents.id,
        processedAt: outboxEvents.processedAt,
        attempts: outboxEvents.attempts,
      })
      .from(outboxEvents)
      .orderBy(outboxEvents.createdAt);
  }

  it('publishes pending events and marks them processed', async () => {
    await emit(3);
    const publisher = new InMemoryPublisher();

    const outcome = await relayOnce(db, publisher);

    expect(outcome).toMatchObject({ published: 3, failed: 0 });

    const after = await rows();
    // The enqueue id is the OUTBOX row id. Using the aggregate id would collapse
    // distinct events of one job into a single queue entry; using the attempt
    // count would create a second one in the crash window.
    expect(publisher.published.map((m) => m.jobId).sort()).toEqual(
      after.map((row) => `generation-${row.id}`).sort(),
    );
    expect(after.every((row) => row.processedAt !== null)).toBe(true);
    // Attempts is stamped as the claim, so a relay that dies mid-batch does not
    // leave the rows looking untouched.
    expect(after.map((r) => r.attempts)).toEqual([1, 1, 1]);
  });

  it('publishes the job payload verbatim so the worker can act on it', async () => {
    const [jobId] = await emit(1);
    const publisher = new InMemoryPublisher();

    await relayOnce(db, publisher);

    expect(publisher.published[0]).toMatchObject({
      queue: 'content',
      payload: { eventType: 'job.created', jobId, workspaceId: WORKSPACE, kind: 'CAPTION' },
    });
  });

  it('enqueues distinct events for one job, and still dedupes a replayed row', async () => {
    // AUD-28: keying the BullMQ job id by aggregateId collapsed job.created,
    // stage_completed and job.completed into ONE queue entry, so downstream work
    // was silently dropped.
    const [jobId] = await emit(1);
    if (jobId === undefined) {
      throw new Error('emit(1) returned no job id');
    }
    const inserted = await db
      .insert(outboxEvents)
      .values([
        {
          aggregateType: 'JOB',
          aggregateId: jobId,
          eventType: 'job.stage_completed',
          dedupeKey: `JOB:${jobId}:job.stage_completed:SCRIPT`,
          payload: {
            eventType: 'job.stage_completed',
            jobId,
            stage: 'SCRIPT',
            nextStage: 'IMAGE',
            outputRef: 'checkpoint/script.json',
          },
        },
        {
          aggregateType: 'JOB',
          aggregateId: jobId,
          eventType: 'job.completed',
          dedupeKey: `JOB:${jobId}:job.completed`,
          payload: { eventType: 'job.completed', jobId, postId: null },
        },
      ])
      .returning({ id: outboxEvents.id });
    const stageRow = inserted[0];
    if (stageRow === undefined) {
      throw new Error('stage event insert returned no row');
    }
    const publisher = new InMemoryPublisher();

    await relayOnce(db, publisher);

    expect(publisher.published).toHaveLength(3);
    expect(new Set(publisher.published.map((m) => m.jobId)).size).toBe(3);
    expect(publisher.published.find((m) => m.queue === 'media')).toMatchObject({
      jobId: `generation-${stageRow.id}`,
      payload: { nextStage: 'IMAGE' },
    });

    // A crash after publish but before mark-processed replays the SAME row. It
    // must not create a second job: that is why the id is the row id and not the
    // attempt count.
    await db
      .update(outboxEvents)
      .set({ processedAt: null })
      .where(eq(outboxEvents.id, stageRow.id));
    await relayOnce(db, publisher);

    expect(publisher.published).toHaveLength(3);
    expect(publisher.calls).toHaveLength(4);
  });

  it('acks credits.refunded in place instead of poisoning the content queue', async () => {
    // AUD-29: the refund already happened in libs/credits and is recorded by the
    // outbox row. No worker accepts this payload; publishing it only creates a
    // retry/DLQ loop for a refund that succeeded.
    await emit(1);
    const [refund] = await db
      .insert(outboxEvents)
      .values({
        aggregateType: 'JOB',
        aggregateId: '11111111-1111-4111-8111-111111111111',
        eventType: 'credits.refunded',
        dedupeKey: 'JOB:11111111-1111-4111-8111-111111111111:credits.refunded',
        payload: {
          eventType: 'credits.refunded',
          userId: '22222222-2222-4222-8222-222222222222',
          jobId: '11111111-1111-4111-8111-111111111111',
          amount: 1,
        },
      })
      .returning({ id: outboxEvents.id });
    if (refund === undefined) {
      throw new Error('refund event insert returned no row');
    }
    const publisher = new InMemoryPublisher();

    const first = await relayOnce(db, publisher);
    expect(first).toMatchObject({ published: 2, failed: 0 });
    expect(publisher.published).toHaveLength(1);
    expect((await rows()).find((row) => row.id === refund.id)?.processedAt).not.toBeNull();

    // Replaying the same refund row three times yields three acks and no work.
    for (let i = 0; i < 3; i += 1) {
      await db
        .update(outboxEvents)
        .set({ processedAt: null })
        .where(eq(outboxEvents.id, refund.id));
      await relayOnce(db, publisher);
    }
    expect(publisher.published).toHaveLength(1);
  });

  it('does nothing when there is nothing pending', async () => {
    const publisher = new InMemoryPublisher();

    const outcome = await relayOnce(db, publisher);

    expect(outcome).toMatchObject({ published: 0, failed: 0 });
    expect(publisher.published).toEqual([]);
  });

  it('does not republish an event it already published', async () => {
    await emit(2);
    const publisher = new InMemoryPublisher();

    await relayOnce(db, publisher);
    const second = await relayOnce(db, publisher);

    expect(second.published).toBe(0);
    // The one and only copy reached the queue, so a second relay pass cannot
    // enqueue the same generation twice.
    expect(publisher.published).toHaveLength(2);
  });

  it('leaves a failed publish unprocessed so the next tick retries it', async () => {
    await emit(1);
    const publisher = new InMemoryPublisher();
    publisher.failNext(1);
    const errors: Array<{ eventType: string; aggregateId: string }> = [];

    const failed = await relayOnce(db, publisher, {
      onPublishError: (event) => errors.push(event),
    });

    expect(failed).toMatchObject({ published: 0, failed: 1 });
    expect((await rows())[0]).toMatchObject({ processedAt: null, attempts: 1 });
    // The reason is observable, not just a failed count. A silent publish
    // failure is how a bad BullMQ job id stranded every generation unnoticed.
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ eventType: 'job.created' });

    const retried = await relayOnce(db, publisher);

    const settled = (await rows())[0];
    expect(retried.published).toBe(1);
    expect(settled?.processedAt).not.toBeNull();
  });

  it('keeps draining the batch after one publish throws', async () => {
    await emit(3);
    const publisher = new InMemoryPublisher();
    publisher.failNext(1);

    const outcome = await relayOnce(db, publisher);

    // One bad message must not stop the relay draining the rest: a poison event
    // in the middle of a batch would otherwise block every generation behind it.
    expect(outcome).toMatchObject({ published: 2, failed: 1 });
  });

  it('counts events that have exhausted their attempts', async () => {
    await emit(1);
    const publisher = new InMemoryPublisher();
    publisher.failNext(9);
    // The same limit on every call: `relayOnce` defaults to 10, so leaving it
    // off the relay calls while asking `countAbandoned` about a limit of 3
    // would test two different configurations and prove nothing.
    const limit = { maxAttempts: 3 };

    await relayOnce(db, publisher, limit);
    expect(await countAbandoned(db, 3)).toBe(0);

    await relayOnce(db, publisher, limit);
    await relayOnce(db, publisher, limit);

    // Attempts is stamped as the claim, so an event reaches the limit on its
    // third failed publish. It then stops being retried and surfaces for a human
    // instead of blocking the queue forever.
    expect(await countAbandoned(db, 3)).toBe(1);

    const fourth = await relayOnce(db, publisher, limit);

    expect(fourth.published).toBe(0);
    expect(fourth.failed).toBe(0);
    expect(publisher.published).toEqual([]);
  });

  it('publishes in creation order', async () => {
    await emit(3);
    const publisher = new InMemoryPublisher();

    await relayOnce(db, publisher);

    // Ordering matters because downstream stages depend on ordering of events.
    // The claim is `ORDER BY created_at`, so the sequence survives. The enqueue
    // id is the outbox row id, not the aggregate id.
    const after = await rows();
    expect(publisher.published.map((m) => m.jobId)).toEqual(
      after.map((row) => `generation-${row.id}`),
    );
  });

  it('respects the batch size', async () => {
    await emit(5);
    const publisher = new InMemoryPublisher();

    const first = await relayOnce(db, publisher, { batchSize: 2 });

    expect(first.published).toBe(2);
    expect(await countPending(db)).toBe(3);
  });

  it('two concurrent relays enqueue each job exactly once', async () => {
    await emit(4);

    // ONE publisher, because two relays are two clients of one queue. BullMQ's
    // jobId dedupe lives in the shared Redis, so a duplicate publish by either
    // relay collapses for both. Two separate InMemoryPublishers would model two
    // separate queues and would make the cross-relay duplicate invisible -
    // which is exactly the bug this test exists to catch.
    const queue = new InMemoryPublisher();

    // DRAIN, rather than assuming one pass claims every row.
    //
    // Two relays of `batchSize: 2` look like they must partition four events -
    // and they usually do - but SKIP LOCKED only hides rows locked at the
    // instant of the scan. A relay that starts while the other is between
    // "published" and "marked processed" re-claims those rows, spends its two
    // slots on duplicates, and leaves later events for the next tick. That is
    // the at-least-once behaviour documented on `relayOnce`: the row is not
    // lost, it is picked up on the next pass, which is what the production loop
    // does every interval.
    //
    // Asserting `published` after a SINGLE pass therefore asserted a partition
    // guarantee the design explicitly disclaims, and failed roughly once in a
    // few hundred runs under load. What matters - exactly-once enqueue and
    // nothing left behind - is asserted below, and is asserted more strongly
    // because the outbox is allowed to finish.
    for (let tick = 0; tick < 5; tick += 1) {
      await Promise.all([
        relayOnce(db, queue, { batchSize: 2 }),
        relayOnce(db, queue, { batchSize: 2 }),
      ]);
      if ((await countPending(db)) === 0) {
        break;
      }
    }

    expect(queue.published).toHaveLength(4);
    expect(new Set(queue.published.map((m) => m.jobId)).size).toBe(4);
    await expect(countPending(db)).resolves.toBe(0);
  });

  it('may publish the same event twice, and the queue collapses it', async () => {
    // The documented behaviour, pinned rather than left implicit: the relay is
    // at-least-once, `calls` records the duplicate, and `published` does not.
    // SKIP LOCKED cannot prevent the duplicate - closing the window would mean
    // holding a transaction open across a call to Redis.
    await emit(1);
    const queue = new InMemoryPublisher();

    await relayOnce(db, queue, { maxAttempts: 1 });
    const first = (await rows())[0];
    await db
      .update(outboxEvents)
      .set({ processedAt: null, attempts: 0 })
      .where(eq(outboxEvents.id, first?.id as string));
    await relayOnce(db, queue, { maxAttempts: 1 });

    expect(queue.calls).toHaveLength(2);
    expect(queue.published).toHaveLength(1);
  });

  it('collapses a duplicate publish on the deterministic job id', async () => {
    await emit(1);
    const publisher = new InMemoryPublisher();

    // Simulates the relay crashing between publish and mark-processed: the row
    // is still pending, so the next poll republishes it. The queue sees the same
    // jobId twice and keeps one. The id is the event row id, not the aggregate
    // (job) id, so distinct events for one job are not collapsed.
    await relayOnce(db, publisher, { maxAttempts: 1 });
    const first = (await rows())[0];
    if (first === undefined) {
      throw new Error('relay published no row');
    }
    await db
      .update(outboxEvents)
      .set({ processedAt: null, attempts: 0 })
      .where(eq(outboxEvents.id, first.id));

    await relayOnce(db, publisher, { maxAttempts: 1 });

    expect(publisher.calls).toHaveLength(2);
    expect(publisher.published).toHaveLength(1);
    expect(publisher.published[0]?.jobId).toBe(`generation-${first.id}`);
  });

  it('leaves a job untouched: publishing an event runs nothing', async () => {
    const [jobId] = await emit(1);

    await relayOnce(db, new InMemoryPublisher());

    // The relay's job is to hand the work over. The job still has not run, so
    // nothing about it may have changed yet.
    const [job] = await db
      .select({
        status: generationJobs.status,
        stage: generationJobs.stage,
        captured: generationJobs.captured,
      })
      .from(generationJobs)
      .where(eq(generationJobs.id, jobId as string));

    expect(job).toMatchObject({ status: 'PENDING', stage: 'PLAN', captured: 0 });
  });

  it('survives an event whose payload is not the shape it expects', async () => {
    await emit(1);
    // A hand-written row with a junk payload: the relay's job is to deliver it,
    // and validation belongs to the worker that consumes it. Swallowing it here
    // would strand it with no record of why.
    await db.insert(outboxEvents).values({
      aggregateType: 'JOB',
      aggregateId: '22222222-2222-4222-8222-222222222222',
      eventType: 'job.created',
      dedupeKey: 'JOB:22222222-2222-4222-8222-222222222222:job.created',
      payload: { nonsense: true },
    });

    const publisher = new InMemoryPublisher();
    const outcome = await relayOnce(db, publisher);

    expect(outcome.published).toBe(2);
    expect(publisher.published.some((m) => m.payload.nonsense === true)).toBe(true);
  });

  it('counts pending events for a readiness probe', async () => {
    await emit(2);
    expect(await countPending(db)).toBe(2);

    await relayOnce(db, new InMemoryPublisher());

    expect(await countPending(db)).toBe(0);
  });

  describe('the polling loop', () => {
    it('drains a backlog on its own', async () => {
      await emit(3);
      const publisher = new InMemoryPublisher();
      const relay = new OutboxRelay(db, publisher, { pollIntervalMs: 10 });

      const controller = new AbortController();
      // Polling for the condition rather than sleeping a fixed time: a sleep is
      // either flaky or slow depending on the machine, and it would be testing
      // the scheduler instead of the relay.
      const running = relay.run(controller.signal);
      await waitFor(() => publisher.published.length >= 3);
      controller.abort();
      await running;

      expect(publisher.published).toHaveLength(3);
      await expect(countPending(db)).resolves.toBe(0);
    });

    it('stops on abort rather than spinning forever', async () => {
      const publisher = new InMemoryPublisher();
      const relay = new OutboxRelay(db, publisher, { pollIntervalMs: 5 });
      const controller = new AbortController();

      const running = relay.run(controller.signal);
      controller.abort();

      // Without the abort being honoured this would never resolve, and the test
      // would hit the jest timeout instead of failing with a readable message.
      await expect(running).resolves.toBeUndefined();
    });

    it('stops when told to, without an abort', async () => {
      const relay = new OutboxRelay(db, new InMemoryPublisher(), { pollIntervalMs: 5 });

      const running = relay.run(new AbortController().signal);
      relay.stop();

      await expect(running).resolves.toBeUndefined();
    });
  });
});

/** Polls until `done` or the test timeout - never a fixed sleep. */
async function waitFor(done: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!done()) {
    if (Date.now() > deadline) {
      throw new Error('condition was never met');
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
}
