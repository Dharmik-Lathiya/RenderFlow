import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * RenderFlow database schema (PROJECT.md section 6).
 *
 * Phases 1 (auth, wallet, signup bonus) and 2 (pricing, generation jobs,
 * outbox). Later phases add workspaces, brands, campaigns, posts and assets.
 *
 * Every credit guarantee is declared HERE, in TypeScript, rather than in
 * hand-written migration SQL:
 *
 *   - `wallets_available_non_negative` / `wallets_reserved_non_negative`
 *     stop a balance from ever going negative (AGENTS.md rule 5);
 *   - `credit_ledger_signup_bonus_once` makes the signup bonus once-per-user;
 *   - `credit_ledger_reference_key` makes reserve/capture/refund idempotent
 *     (PROJECT.md section 5.10).
 *
 * These were partial/expression indexes under Prisma, which cannot express them,
 * so they lived in SQL that the migration tool could not diff or carry forward.
 * Drizzle keeps them in the same file as the columns they protect, so a schema
 * change cannot leave them behind.
 */

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------

export const userRoleEnum = pgEnum('user_role', ['ADMIN', 'MEMBER']);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Lowercased before storage so case variants cannot create two accounts. */
    email: varchar('email', { length: 320 }).notNull(),
    /** argon2id hash. Never selected into a response object. */
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    role: userRoleEnum('role').notNull().default('MEMBER'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    // `$onUpdate` is the equivalent of Prisma's `@updatedAt`. Without it,
    // `updated_at` is set on INSERT only and silently goes stale on every UPDATE
    // - a bug that no type checker and no schema diff would ever surface.
    //
    // Caveat: `$onUpdate` runs in the application layer, so a raw SQL
    // `UPDATE` bypasses it. Every raw statement touching a row with an
    // `updated_at` column must therefore set `updated_at = now()` explicitly.
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // Named explicitly rather than via `.unique()` on the column: a column-level
    // unique produces an auto-named constraint, which then exists *in addition*
    // to this index. One named index, one name, stable across migrations.
    emailIdx: uniqueIndex('users_email_key').on(table.email),
  }),
);

// ---------------------------------------------------------------------------
// wallets
// ---------------------------------------------------------------------------

export const wallets = pgTable(
  'wallets',
  {
    /** One wallet per user; also the foreign key to users. */
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Credits the user may spend right now. */
    available: integer('available').notNull().default(0),
    /** Credits held against in-flight jobs: spent on capture, returned on refund. */
    reserved: integer('reserved').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    // See the note on `users.updatedAt`: the credit engine updates wallets with
    // raw SQL, which bypasses `$onUpdate`, so those statements set this column
    // themselves.
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // AGENTS.md rule 5. The database is the last line of defence: a buggy
    // balance write is rejected instead of silently trusted.
    availableNonNegative: check('wallets_available_non_negative', sql`${table.available} >= 0`),
    reservedNonNegative: check('wallets_reserved_non_negative', sql`${table.reserved} >= 0`),
  }),
);

// ---------------------------------------------------------------------------
// credit_ledger (append-only)
// ---------------------------------------------------------------------------

export const creditEntryTypeEnum = pgEnum('credit_entry_type', [
  'SIGNUP_BONUS',
  'PURCHASE',
  'RESERVE',
  'CAPTURE',
  'REFUND',
  'ADJUSTMENT',
  'EXPIRY',
]);

export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    entryType: creditEntryTypeEnum('entry_type').notNull(),
    /**
     * Signed: grants are positive, RESERVE/CAPTURE are negative. Credits are
     * integers only.
     *
     * NOTE: `available + reserved` is NOT `SUM(amount)` - a reservation moves
     * credits between buckets without changing the total. Reconciliation compares
     * per bucket; see `libs/credits/src/balance.ts` and PROJECT.md section 5.10.
     */
    amount: integer('amount').notNull(),

    /**
     * Idempotency scope. SYSTEM entries have no reference; the partial unique
     * index below makes those unique per user instead.
     */
    referenceType: varchar('reference_type', { length: 40 }),
    referenceId: varchar('reference_id', { length: 64 }),

    /** Operator note. Never contains secrets. */
    note: varchar('note', { length: 255 }),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // PROJECT.md section 5.10: idempotency key for reserve/capture/refund.
    // Partial so SYSTEM entries (reference_type IS NULL) are unaffected - NULLs
    // do not collide in a unique index anyway, and being explicit keeps the
    // intent readable.
    referenceKey: uniqueIndex('credit_ledger_reference_key')
      .on(table.referenceType, table.referenceId, table.entryType)
      .where(sql`${table.referenceType} IS NOT NULL`),

    // PROJECT.md section 5.1 rule 1: the signup bonus is granted exactly once
    // per user. Partial rather than unique on (user_id, entry_type), because a
    // user may legitimately have many RESERVE rows.
    signupBonusOnce: uniqueIndex('credit_ledger_signup_bonus_once')
      .on(table.userId)
      .where(sql`${table.entryType} = 'SIGNUP_BONUS'`),

    userCreatedIdx: index('credit_ledger_user_id_created_at_idx').on(
      table.userId,
      table.createdAt.desc(),
    ),
  }),
);

// ---------------------------------------------------------------------------
// refresh_sessions
// ---------------------------------------------------------------------------

export const refreshSessions = pgTable(
  'refresh_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),

    /**
     * SHA-256 of the refresh token, hex encoded. The plaintext only ever exists
     * in the httpOnly cookie, so a database leak yields no usable session.
     *
     * `varchar(64)` rather than `char(64)`: a fixed-width CHAR is blank-padded,
     * which changes comparison and trimming semantics for no benefit. A hex
     * digest is always exactly 64 characters.
     */
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    /**
     * Groups every rotation of one login. A stolen token and the real user's
     * next refresh are two presentations of the same family; detecting the
     * second presentation and revoking the family is what turns token theft
     * from a permanent session into a logged-out one.
     */
    familyId: uuid('family_id').notNull().defaultRandom(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),

    userAgent: varchar('user_agent', { length: 255 }),
    ipAddress: varchar('ip_address', { length: 64 }),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    tokenHashIdx: uniqueIndex('refresh_sessions_token_hash_key').on(table.tokenHash),
    userIdx: index('refresh_sessions_user_id_idx').on(table.userId),
    familyIdx: index('refresh_sessions_family_id_idx').on(table.familyId),
    expiresIdx: index('refresh_sessions_expires_at_idx').on(table.expiresAt),
  }),
);

// ---------------------------------------------------------------------------
// auth_tokens
// ---------------------------------------------------------------------------

/**
 * One-shot, expiring tokens for password reset and email verification.
 *
 * A single table with a `purpose` column rather than one per flow: both are
 * "prove you hold this random string, once, before it expires", and two tables
 * would mean two copies of the consume-once logic - which is the part that has to
 * be right.
 *
 * Only the SHA-256 digest is stored. A leaked database therefore contains no
 * usable reset link, exactly like `refresh_sessions`.
 */
export const authTokenPurposeEnum = pgEnum('auth_token_purpose', [
  'PASSWORD_RESET',
  'EMAIL_VERIFICATION',
]);

export const authTokens = pgTable(
  'auth_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: authTokenPurposeEnum('purpose').notNull(),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    /** Set by the guarded UPDATE that consumes it; never unset. */
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // The consume lookup is by digest, and a duplicate would let two rows claim
    // the same link.
    tokenHashIdx: uniqueIndex('auth_tokens_token_hash_key').on(table.tokenHash),
    userPurposeIdx: index('auth_tokens_user_purpose_idx').on(table.userId, table.purpose),
  }),
);

// ---------------------------------------------------------------------------
// pricing_rules
// ---------------------------------------------------------------------------

/**
 * Server-side prices (PROJECT.md section 5.2, AGENTS.md rule 7: "Costs come from
 * the server, never from the client").
 *
 * A row per billable action rather than a constant in code, so a price change is
 * a data change and an audit of what a user was charged is a query, not a
 * archaeology exercise through git.
 */
export const pricingRules = pgTable(
  'pricing_rules',
  {
    /** Matches `GENERATION_KINDS`; the key is what a job stores. */
    action: varchar('action', { length: 40 }).primaryKey(),
    /** Integer credits. Never a float (AGENTS.md section 7). */
    credits: integer('credits').notNull(),
    /**
     * Inactive rules stay for historical pricing: a job captured last month must
     * still reconcile against the rate that was in force then.
     */
    active: integer('active').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // A price of zero is legitimate (a free action), a negative one is not: it
    // would let a "cost" mint credits.
    nonNegative: check('pricing_rules_credits_non_negative', sql`${table.credits} >= 0`),
    activeIdx: index('pricing_rules_active_idx').on(table.active),
  }),
);

// ---------------------------------------------------------------------------
// generation_jobs
// ---------------------------------------------------------------------------

export const jobStatusEnum = pgEnum('job_status', [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

export const jobStageEnum = pgEnum('job_stage', [
  'PLAN',
  'SCRIPT',
  'IMAGE',
  'VOICE',
  'RENDER',
  'DONE',
]);

/**
 * A generation job and its credit reservation.
 *
 * The job row is what makes reserve/capture/refund safe under retries: the
 * `refunded` flag and the status guard are the atomic test-and-set that stops a
 * reaper and a worker refunding the same job twice (PROJECT.md section 5.5,
 * test C8). The credit movement itself lives in `libs/credits`; this table is
 * the state it is guarded by.
 */
export const generationJobs = pgTable(
  'generation_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Null until Phase 3 introduces campaigns and posts. */
    postId: uuid('post_id'),

    kind: varchar('kind', { length: 40 }).notNull(),
    status: jobStatusEnum('status').notNull().default('PENDING'),
    stage: jobStageEnum('stage').notNull().default('PLAN'),

    /** Credits moved available -> reserved by the creating transaction. */
    creditsReserved: integer('credits_reserved').notNull(),
    /**
     * Set true by the refund path, atomically with the wallet update.
     *
     * This is the idempotency guarantee for C8: `WHERE refunded = false` means
     * only one caller can ever win the refund, however many race.
     */
    refunded: integer('refunded').notNull().default(0),
    /** Set true by the capture path; a refunded job can never be captured. */
    captured: integer('captured').notNull().default(0),

    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),

    // Lease fields. The reaper reclaims a job whose worker died without
    // finishing (PROJECT.md section 9, chaos test R-series).
    workerId: varchar('worker_id', { length: 100 }),
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true, mode: 'date' }),
    lockedUntil: timestamp('locked_until', { withTimezone: true, mode: 'date' }),

    /**
     * Client-supplied idempotency key (PROJECT.md section 9.5, test C10).
     *
     * Scoped to the user, not global: two users legitimately picking the same
     * key must not collide, and a key is not a secret so it is safe to store.
     */
    idempotencyKey: varchar('idempotency_key', { length: 200 }),

    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb('result').$type<Record<string, unknown>>(),
    error: text('error'),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // C10: one job per (user, idempotency key). The unique index is the whole
    // mechanism - a replayed request collides here rather than charging twice.
    userIdempotencyKey: uniqueIndex('generation_jobs_user_idempotency_key')
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),

    // Partial, so a job with no key (an internally created one) does not collide
    // with any other keyless job.
    // The reaper's queue poll: "unfinished jobs whose lease has expired".
    reclaimIdx: index('generation_jobs_reclaim_idx')
      .on(table.status, table.lockedUntil)
      .where(sql`${table.status} IN ('PENDING','PROCESSING')`),

    nonNegativeCosts: check(
      'generation_jobs_credits_non_negative',
      sql`${table.creditsReserved} >= 0`,
    ),
    nonNegativeAttempts: check(
      'generation_jobs_attempts_non_negative',
      sql`${table.attempts} >= 0`,
    ),

    // A job cannot be both captured and refunded: it either cost the user the
    // credits or it did not. Without this the terminal-state race in C9 could
    // settle either way and neither path would notice.
    notCapturedAndRefunded: check(
      'generation_jobs_not_captured_and_refunded',
      sql`NOT (${table.captured} = 1 AND ${table.refunded} = 1)`,
    ),

    userCreatedIdx: index('generation_jobs_user_id_created_at_idx').on(
      table.userId,
      table.createdAt,
    ),
  }),
);

/**
 * Brand voice memory (PROJECT.md section 6, Phase 6).
 *
 * Approved content, embedded, so the nearest few can be injected into a prompt.
 * The point is the REGISTER, not the text: the model is shown what the brand
 * sounds like and asked not to copy it.
 *
 * `embedding` is JSON, not `vector`. pgvector is not available in this
 * environment and the image ships no extension for it, so a `vector` column could
 * not be created or tested here. For a brand's approved posts - dozens to low
 * hundreds - a cosine ranking in SQL is fast enough, and the store sits behind
 * `VectorStore` so the pgvector backend is one class to add once the extension
 * exists rather than a rewrite. The production migration is written down in
 * `libs/ai/src/brand-memory.ts`.
 */
export const brandMemory = pgTable(
  'brand_memory',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 40 }).notNull().default('post'),
    content: text('content').notNull(),
    embedding: jsonb('embedding').$type<number[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // The only query the retrieval makes: one brand's memory, ranked.
    brandIdx: index('brand_memory_brand_id_idx').on(table.brandId),
  }),
);

export type BrandMemory = typeof brandMemory.$inferSelect;
export type NewBrandMemory = typeof brandMemory.$inferInsert;

// ---------------------------------------------------------------------------
// social accounts and publishing (Phase 7)
// ---------------------------------------------------------------------------

export const socialPlatformEnum = pgEnum('social_platform', [
  'linkedin',
  'instagram',
  'facebook',
  'whatsapp',
]);

export const publishStatusEnum = pgEnum('publish_status', [
  'PENDING',
  'SCHEDULED',
  'PUBLISHING',
  'PUBLISHED',
  'FAILED',
]);

export const notificationTypeEnum = pgEnum('notification_type', [
  'publish_failed',
  'publish_succeeded',
  'credit_refunded',
  'credits_low',
]);

/**
 * A connected social account.
 *
 * `token` is AES-256-GCM ciphertext, never plaintext: it is a credential for
 * somebody else's account, and a database dump is exactly the file that leaks.
 * The key comes from `TOKEN_ENCRYPTION_KEY`; see `libs/social/src/tokens.ts`.
 *
 * Unique on `(workspace_id, platform, external_account_id)` so reconnecting the
 * same account UPDATES the row rather than accumulating a second one that would
 * then be picked at random at publish time.
 */
export const socialAccounts = pgTable(
  'social_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    platform: socialPlatformEnum('platform').notNull(),
    /** The platform's own id for the account. Stable across reconnects. */
    externalAccountId: varchar('external_account_id', { length: 200 }).notNull(),
    displayName: varchar('display_name', { length: 200 }),
    /** AES-256-GCM ciphertext. Never returned by the API. */
    token: text('token').notNull(),
    /** When the access token stops working; the refresh path keys off this. */
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true, mode: 'date' }),
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    connectedBy: uuid('connected_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // One row per connected account, so a reconnect updates rather than
    // accumulating a second one that publish would then pick between.
    workspacePlatformExternal: uniqueIndex('social_accounts_workspace_platform_external_idx').on(
      table.workspaceId,
      table.platform,
      table.externalAccountId,
    ),
    // Which accounts a workspace publishes to.
    workspaceIdx: index('social_accounts_workspace_id_idx').on(table.workspaceId),
  }),
);

/**
 * One scheduled publication of one post to one account.
 *
 * Persisted FIRST and scheduled second. A BullMQ delayed job is a message in
 * Redis; Redis is not durable in the sense we need, and a lost message is a post
 * that silently never publishes. The row is the truth and the queue entry is an
 * optimisation, which is why the reaper can re-enqueue from this table alone.
 *
 * `external_post_id` is the idempotency guarantee against a DOUBLE POST: a
 * publisher that crashed after the platform accepted the post but before it
 * recorded the id would republish on retry, and the user sees it twice. Checking
 * this column - and the platform - before every publish is what prevents that
 * (PROJECT.md section 9.5).
 */
export const publishJobs = pgTable(
  'publish_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    socialAccountId: uuid('social_account_id')
      .notNull()
      .references(() => socialAccounts.id, { onDelete: 'cascade' }),

    status: publishStatusEnum('status').notNull().default('PENDING'),
    /** When this should go out. UTC; the API rejects local-time ambiguity. */
    scheduledFor: timestamp('scheduled_for', { withTimezone: true, mode: 'date' }).notNull(),

    /**
     * The post text as THIS platform requires it.
     *
     * Stored, not formatted at publish time: LinkedIn truncates at 3000
     * characters, Instagram at 2200, and the rules will change. Formatting at
     * publish time means a post approved against one rendering goes out as
     * another, with no record of why.
     */
    platformContent: text('platform_content').notNull(),
    /** Storage key of the media to publish, when the post has any. */
    mediaKey: varchar('media_key', { length: 400 }),

    /**
     * Client-supplied key, so a retried `schedule` call cannot create two jobs.
     *
     * Scoped to this table rather than to a user, because a schedule request is
     * about one post and one account - the natural identity is already the
     * `post_account` unique index below. This covers the window BEFORE that
     * identity is known, which is two concurrent requests for a post whose
     * scheduling is not yet committed.
     */
    idempotencyKey: varchar('idempotency_key', { length: 200 }),

    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),

    // Lease fields, same shape as generation_jobs, for the same reason: a worker
    // killed mid-publish must be reclaimable.
    workerId: varchar('worker_id', { length: 100 }),
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true, mode: 'date' }),
    lockedUntil: timestamp('locked_until', { withTimezone: true, mode: 'date' }),

    /**
     * The platform's id for what we published.
     *
     * The idempotency key for the whole feature: set once, never cleared, and
     * checked before every publish. Losing this value is how a user gets two
     * copies of the same post.
     */
    externalPostId: varchar('external_post_id', { length: 300 }),
    externalUrl: text('external_url'),
    error: text('error'),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),

    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // Client-supplied key. The unique index IS the mechanism: two concurrent
    // schedule calls with one key collide here rather than creating two jobs that
    // both publish.
    idempotencyKey: uniqueIndex('publish_jobs_idempotency_key')
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    /**
     * A post's publication history, including FAILED and PUBLISHED rows.
     *
     * `publish_jobs_post_account_idx` below is partial on the live statuses, so
     * it cannot answer "every job for this post" (the replay check and the
     * post-detail list). Without this index that query sequentially scans the
     * whole table: 34 ms for 100k rows in the review benchmark, and the cost
     * grows with every other tenant's publish history.
     */
    postIdx: index('publish_jobs_post_id_idx').on(table.postId),
    /**
     * One post must not be LIVE-published to the same account twice.
     *
     * PARTIAL, and that is the whole point. A plain unique index over
     * `(post_id, social_account_id)` would also block a post from being
     * rescheduled after a FAILED attempt - which is exactly what someone wants to
     * do after a platform outage, and exactly when they are most likely to try.
     * Only the live states are protected; PUBLISHED and FAILED are history.
     *
     * This is also the index that makes the all-or-nothing insert in
     * `PublishingService.schedule` work: the service refuses to honour a partial
     * insert, and this is what makes a partial insert possible to detect.
     */
    postAccount: uniqueIndex('publish_jobs_post_account_idx')
      .on(table.postId, table.socialAccountId)
      .where(sql`${table.status} IN ('PENDING','SCHEDULED','PUBLISHING')`),
    /** The publisher's poll: due, unclaimed, unfinished. */
    dueIdx: index('publish_jobs_due_idx')
      .on(table.scheduledFor)
      .where(sql`${table.status} IN ('PENDING','SCHEDULED')`),
    /** The reaper's sweep: unfinished with an expired lease. */
    reclaimIdx: index('publish_jobs_reclaim_idx')
      .on(table.status, table.lockedUntil)
      .where(sql`${table.status} IN ('PENDING','SCHEDULED','PUBLISHING')`),
    // The double-post guard depends on being able to ask "has this already
    // been published?" without scanning the table.
    externalPostIdx: index('publish_jobs_external_post_id_idx')
      .on(table.externalPostId)
      .where(sql`${table.externalPostId} IS NOT NULL`),
    /**
     * The analytics sync's poll: published, has an external id, oldest first.
     *
     * Partial for the same reason as `dueIdx`: the sync only ever asks about
     * PUBLISHED rows, and a full index would grow with every attempt that never
     * made it out.
     */
    metricsIdx: index('publish_jobs_metrics_idx')
      .on(table.publishedAt)
      .where(sql`${table.status} = 'PUBLISHED' AND ${table.externalPostId} IS NOT NULL`),
    nonNegativeAttempts: check('publish_jobs_attempts_non_negative', sql`${table.attempts} >= 0`),
  }),
);

/**
 * Platform metrics for a published post (PROJECT.md sections 6 and 12 Phase 9).
 *
 * A SNAPSHOT table, not a mutable "current numbers" row: engagement grows, and
 * a dashboard that can only see today's total cannot answer "did last week's
 * reel do better than this week's". The sync upserts one row per publish job per
 * hour bucket, so re-running it is idempotent (the unique index is the
 * mechanism) while the history stays.
 *
 * `fetched_at` is therefore a BUCKET, not the instant of the API call. That is
 * what makes "run the sync twice" a no-op instead of two rows a second apart.
 */
export const postMetrics = pgTable(
  'post_metrics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    publishJobId: uuid('publish_job_id')
      .notNull()
      .references(() => publishJobs.id, { onDelete: 'cascade' }),
    likes: integer('likes').notNull().default(0),
    comments: integer('comments').notNull().default(0),
    reach: integer('reach').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
    fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => ({
    /** The upsert target AND the latest-snapshot lookup. */
    jobFetchedIdx: uniqueIndex('post_metrics_job_fetched_idx').on(
      table.publishJobId,
      table.fetchedAt,
    ),
    /** The dashboard's "latest per post" query, newest first. */
    fetchedIdx: index('post_metrics_fetched_at_idx').on(table.fetchedAt),
    nonNegative: check(
      'post_metrics_non_negative',
      sql`${table.likes} >= 0 AND ${table.comments} >= 0 AND ${table.reach} >= 0 AND ${table.clicks} >= 0`,
    ),
  }),
);

/**
 * Operator audit trail (PROJECT.md section 6).
 *
 * The credit ledger already records WHAT moved and WHY; this records WHO acted
 * through which endpoint, including actions that do not move credits (a replay,
 * a manual reconciliation). Without it, "an operator did this" is a claim the
 * system cannot support.
 *
 * `actor_id` is `set null` rather than `cascade`: deleting a user must not erase
 * the record of what they did while an operator.
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    /** Stable verb, e.g. `credits.adjust`, `dlq.replay`. */
    action: varchar('action', { length: 80 }).notNull(),
    /** Entity kind, e.g. `user`, `job`, `outbox_event`. */
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }),
    meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    actorIdx: index('audit_logs_actor_id_idx').on(table.actorId),
    createdAtIdx: index('audit_logs_created_at_idx').on(table.createdAt),
  }),
);

/**
 * In-app notifications.
 *
 * Failures are surfaced here as well as logged: a generation that refunds
 * silently is indistinguishable, from the user's side, from one that never
 * happened.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: notificationTypeEnum('type').notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body').notNull(),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
    /**
     * Optional idempotency key, set by whatever caused the notification.
     *
     * A publish that fails three times should tell the user once. Without this
     * the retry path stacks three identical rows, and a centre full of
     * duplicates is a centre people learn to ignore - which defeats the purpose
     * of having one at all.
     */
    dedupeKey: varchar('dedupe_key', { length: 200 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // The notification centre: newest first, unread only.
    userCreatedIdx: index('notifications_user_id_created_at_idx').on(table.userId, table.createdAt),
    userUnreadIdx: index('notifications_user_id_unread_idx')
      .on(table.userId)
      .where(sql`${table.readAt} IS NULL`),
    // One notification per cause. PARTIAL, because most notifications have no
    // cause worth deduplicating, and a plain unique index over a nullable column
    // treats every NULL as equal - so the first undedupable notification would
    // block all the others.
    dedupeIdx: uniqueIndex('notifications_dedupe_key_idx')
      .on(table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
  }),
);

export type SocialAccount = typeof socialAccounts.$inferSelect;
export type NewSocialAccount = typeof socialAccounts.$inferInsert;
export type PublishJob = typeof publishJobs.$inferSelect;
export type NewPublishJob = typeof publishJobs.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

// ---------------------------------------------------------------------------
// workspaces and membership
// ---------------------------------------------------------------------------

export const workspaceRoleEnum = pgEnum('workspace_role', [
  'OWNER',
  'EDITOR',
  'APPROVER',
  'VIEWER',
]);

/**
 * The tenancy boundary.
 *
 * Every brand, campaign, post and asset hangs off a workspace, and every query
 * for one filters by the caller's membership in it. That is the multi-tenant
 * isolation requirement (AGENTS.md section 10), and it is why `workspace_id`
 * appears on each table rather than being inferred through a join.
 */
export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    /** The user who created it; always also an OWNER member. */
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    notBlank: check('workspaces_name_not_blank', sql`length(btrim(${table.name})) > 0`),
  }),
);

/**
 * Membership, and the single source of truth for what a user may do in a
 * workspace.
 *
 * The composite primary key makes membership unique per (workspace, user) by
 * construction, so there is no window in which a user can hold two roles.
 *
 * Declared through `primaryKey({ columns })` rather than `.primaryKey()` on both
 * columns: the latter marks each column primary on its own, which Postgres
 * rejects, and omitting it entirely leaves the table with no key at all - so a
 * user could be added twice and `ON CONFLICT (workspace_id, user_id)` would
 * fail with "no unique or exclusion constraint matching the ON CONFLICT".
 */
export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: workspaceRoleEnum('role').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    workspaceUserPk: primaryKey({
      name: 'workspace_members_pkey',
      columns: [table.workspaceId, table.userId],
    }),
    // "which workspaces am I in", the question every scoped query starts from.
    userIdx: index('workspace_members_user_id_idx').on(table.userId),
  }),
);

// ---------------------------------------------------------------------------
// brands, campaigns, posts, assets
// ---------------------------------------------------------------------------

/**
 * A brand: the voice and visual identity content is generated against.
 *
 * `colors` and `languages` are jsonb / text[] rather than child tables because
 * they are always read and written whole, never queried across brands. A
 * normalised colour table would buy nothing at this scale.
 *
 * Both defaults are written as explicit SQL. Passing `.default([])` makes
 * drizzle-kit emit an empty `DEFAULT` for the array column, producing
 * `"languages" text DEFAULT NOT NULL` - a syntax error that fails the migration
 * rather than doing anything visible.
 */
export const brands = pgTable(
  'brands',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    industry: varchar('industry', { length: 120 }),
    /** Free text describing the writing voice; injected into prompts. */
    tone: text('tone'),
    audience: text('audience'),
    /** Hex colours, validated as `#rrggbb` before they are stored. */
    colors: jsonb('colors')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** BCP-47-ish language tags, e.g. `en`, `hi`. */
    languages: text('languages')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // There is deliberately no `logo_asset_id` here. It was declared as a bare
    // uuid whose foreign key to `assets` was never added, and nothing ever read
    // or wrote it - so it could point at a row that no longer existed. Brand
    // logos arrive as a real column WITH their constraint in the same migration
    // that implements the feature.
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    // Brand names are unique within a workspace, not globally: two companies may
    // both have a brand called "Spring".
    workspaceNameIdx: uniqueIndex('brands_workspace_id_name_key').on(table.workspaceId, table.name),
  }),
);

export const campaignStatusEnum = pgEnum('campaign_status', [
  'DRAFT',
  'PLANNING',
  'ACTIVE',
  'COMPLETED',
  'CANCELLED',
]);

export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    /** Free text; the AI planner turns this into a content plan. */
    goal: text('goal').notNull(),
    status: campaignStatusEnum('status').notNull().default('DRAFT'),
    // Calendar dates, not instants: a campaign runs for days and has no time of
    // day, so a timestamp implies precision that does not exist and makes
    // off-by-one-day comparisons easy to get wrong.
    //
    // `mode: 'string'` keeps the value as the `YYYY-MM-DD` the API sends.
    // Inserting still goes through a SQL cast - see `createCampaign`.
    startDate: date('start_date', { mode: 'string' }),
    endDate: date('end_date', { mode: 'string' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    brandIdx: index('campaigns_brand_id_idx').on(table.brandId),
    // An end date before the start date is always a mistake, and a CHECK is the
    // only place it can be refused for every writer.
    dateOrder: check(
      'campaigns_date_order',
      sql`${table.startDate} IS NULL OR ${table.endDate} IS NULL OR ${table.endDate} >= ${table.startDate}`,
    ),
  }),
);

export const postStatusEnum = pgEnum('post_status', [
  'DRAFT',
  'GENERATING',
  'READY',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHING',
  'PUBLISHED',
  'FAILED',
]);

/**
 * A single piece of content.
 *
 * `version` is incremented on every edit: the publish path and the SSE stream
 * both key off it so a client can tell a stale render from a current one.
 */
export const posts = pgTable(
  'posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    /** Denormalised from the campaign so brand queries never need the join. */
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 20 }).notNull(),
    caption: text('caption'),
    hashtags: text('hashtags').notNull().default(''),
    status: postStatusEnum('status').notNull().default('DRAFT'),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    /** Author of the post; approval by this same user is refused. Null only for legacy rows. */
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true, mode: 'date' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => ({
    campaignIdx: index('posts_campaign_id_idx').on(table.campaignId),
    brandIdx: index('posts_brand_id_idx').on(table.brandId),
    /**
     * The calendar's query: one workspace's scheduled posts in a date window.
     *
     * The campaign/brand join narrows the workspace, so the index leads on the
     * column the range filter uses.
     */
    scheduledIdx: index('posts_scheduled_at_idx')
      .on(table.scheduledAt)
      .where(sql`${table.scheduledAt} IS NOT NULL`),
    versionPositive: check('posts_version_positive', sql`${table.version} >= 1`),
  }),
);

/**
 * A stored file: an uploaded image, a generated reel, a caption translation.
 *
 * `size_bytes` is not in PROJECT.md section 6's sketch but is required to enforce
 * the upload size limit (AGENTS.md section 10) before a presigned PUT is issued -
 * without it the server cannot refuse an oversized upload, because the client
 * streams the bytes straight to S3.
 */
export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Null for a workspace-level asset such as a brand logo. */
    postId: uuid('post_id').references(() => posts.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 20 }).notNull(),
    storageKey: varchar('storage_key', { length: 400 }).notNull(),
    mime: varchar('mime', { length: 120 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    durationMs: integer('duration_ms'),
    width: integer('width'),
    height: integer('height'),
    meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    postIdx: index('assets_post_id_idx').on(table.postId),
    workspaceIdx: index('assets_workspace_id_idx').on(table.workspaceId),
    // Two assets cannot share an object key: the same key would be uploaded
    // twice and the first write silently win.
    storageKeyIdx: uniqueIndex('assets_storage_key_key').on(table.storageKey),
    sizePositive: check('assets_size_bytes_positive', sql`${table.sizeBytes} >= 0`),
    dimensionsSane: check(
      'assets_dimensions_sane',
      sql`(${table.width} IS NULL OR ${table.width} > 0) AND (${table.height} IS NULL OR ${table.height} > 0)`,
    ),
  }),
);

// ---------------------------------------------------------------------------
// outbox_events
// ---------------------------------------------------------------------------

/**
 * Outbox events (PROJECT.md section 6, AGENTS.md rule 6).
 *
 * Written in the same transaction as the state change it describes. The relay
 * publishes them to BullMQ afterwards, so no request handler ever pushes to a
 * queue directly and a crash between commit and publish cannot lose an event.
 */
export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** e.g. `JOB`, `POST`, `USER`. */
    aggregateType: varchar('aggregate_type', { length: 40 }).notNull(),
    aggregateId: varchar('aggregate_id', { length: 64 }).notNull(),
    /** One of `DOMAIN_EVENT_TYPES`. */
    eventType: varchar('event_type', { length: 60 }).notNull(),
    /**
     * The natural identity of the EVENT, as one string.
     *
     * This exists because "an aggregate publishes an event type once" is not
     * true for stage events: a reel emits `job.stage_completed` five times, once
     * per stage, and those are five different messages to five different
     * workers. Indexing `(aggregate_type, aggregate_id, event_type)` made the
     * second stage a unique-constraint violation.
     *
     * A column rather than an expression index, because the identity of an event
     * is a rule about which events exist - not a query detail. AGENTS.md is
     * explicit that a guarantee the migration tool cannot diff is one it can
     * silently drop. Writers supply it: `JOB:<id>:job.created`,
     * `JOB:<id>:job.stage_completed:<stage>`.
     */
    dedupeKey: varchar('dedupe_key', { length: 200 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true, mode: 'date' }),
    attempts: integer('attempts').notNull().default(0),
  },
  (table) => ({
    // The relay's poll: exactly the unpublished rows, oldest first. Partial so
    // the index stays small instead of growing with processed history.
    pendingIdx: index('outbox_events_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.processedAt} IS NULL`),

    // One row per logical event. Re-running a handler that rewrites state is
    // then a no-op at the outbox rather than a duplicate message on the queue -
    // and the same job at five different stages is five rows, not a collision.
    dedupeIdx: uniqueIndex('outbox_events_dedupe_idx').on(table.dedupeKey),

    nonNegativeAttempts: check('outbox_events_attempts_non_negative', sql`${table.attempts} >= 0`),
  }),
);

/**
 * Per-stage checkpoint (PROJECT.md section 6: `job_checkpoints(job_id, stage,
 * output_ref, created_at, PRIMARY KEY(job_id, stage))`).
 *
 * A retry resumes at the first stage with no row here, which is what makes a
 * crashed worker cheap: a reel that already rendered its audio does not pay to
 * render it twice. The composite primary key is the mechanism - two workers
 * cannot both claim the same stage.
 *
 * `output_ref` is a storage key rather than the payload itself, so a checkpoint
 * costs a row and not a copy of the media.
 */
export const jobCheckpoints = pgTable(
  'job_checkpoints',
  {
    jobId: uuid('job_id')
      .notNull()
      .references(() => generationJobs.id, { onDelete: 'cascade' }),
    stage: jobStageEnum('stage').notNull(),
    /** Storage key of the stage artefact; also carried on the outbox event. */
    outputRef: varchar('output_ref', { length: 400 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => ({
    // `PRIMARY KEY(job_id, stage)` - declared as a composite key rather than two
    // single-column `.primaryKey()` calls, which Postgres rejects.
    jobStagePk: primaryKey({
      name: 'job_checkpoints_pkey',
      columns: [table.jobId, table.stage],
    }),
  }),
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Wallet = typeof wallets.$inferSelect;
export type NewWallet = typeof wallets.$inferInsert;

export type CreditLedgerEntry = typeof creditLedger.$inferSelect;
export type NewCreditLedgerEntry = typeof creditLedger.$inferInsert;

export type RefreshSession = typeof refreshSessions.$inferSelect;
export type NewRefreshSession = typeof refreshSessions.$inferInsert;

export type PricingRule = typeof pricingRules.$inferSelect;
export type NewPricingRule = typeof pricingRules.$inferInsert;

export type GenerationJob = typeof generationJobs.$inferSelect;
export type NewGenerationJob = typeof generationJobs.$inferInsert;

export type JobCheckpoint = typeof jobCheckpoints.$inferSelect;
export type NewJobCheckpoint = typeof jobCheckpoints.$inferInsert;

export type OutboxEvent = typeof outboxEvents.$inferSelect;
export type NewOutboxEvent = typeof outboxEvents.$inferInsert;

export type PostMetric = typeof postMetrics.$inferSelect;
export type NewPostMetric = typeof postMetrics.$inferInsert;

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type CreditEntryType = (typeof creditEntryTypeEnum.enumValues)[number];

// ---------------------------------------------------------------------------
// festival_occasions + festival_templates (Phase 11)
// ---------------------------------------------------------------------------

/**
 * Festival occasion catalogue.
 *
 * A static lookup table seeded by `pnpm db:seed`. Each occasion maps to one or
 * more templates; the API exposes only active rows.
 */
export const festivalOccasions = pgTable('festival_occasions', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  iconUrl: text('icon_url'),
  /**
   * Which market this occasion belongs to, as an id from `FESTIVAL_COUNTRIES`
   * (`IN`, `US`, `GLOBAL`). Text, not an enum: adding a country is a seed change,
   * not a migration.
   */
  country: text('country').notNull().default('GLOBAL'),
  /**
   * The next known date of the occasion as an ISO calendar date (`YYYY-MM-DD`),
   * not a `timestamptz`: festivals are date-shaped, and a timezone would invent
   * a time nobody asked for. Null for occasions that have no fixed day.
   */
  featuredDate: date('featured_date', { mode: 'string' }),
  active: boolean('active').default(true),
});

/**
 * Template library for the festival feature.
 *
 * `slots` is the rendering descriptor — a JSON array of `{ id, type, maxChars?,
 * position }` objects the media-worker reads when compositing the poster.
 * `colorScheme` and `dimensions` are also stored as JSONB so the API can return
 * them without extra joins.
 */
export const festivalTemplates = pgTable('festival_templates', {
  id: text('id').primaryKey(),
  occasionId: text('occasion_id')
    .notNull()
    .references(() => festivalOccasions.id),
  name: text('name').notNull(),
  previewUrl: text('preview_url').notNull(),
  slots: jsonb('slots').notNull(),
  colorScheme: jsonb('color_scheme').notNull(),
  audioTrack: text('audio_track'),
  dimensions: jsonb('dimensions').notNull(),
  reelDurationSeconds: integer('reel_duration_seconds'),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export type FestivalOccasion = typeof festivalOccasions.$inferSelect;
export type NewFestivalOccasion = typeof festivalOccasions.$inferInsert;
export type FestivalTemplate = typeof festivalTemplates.$inferSelect;
export type NewFestivalTemplate = typeof festivalTemplates.$inferInsert;
