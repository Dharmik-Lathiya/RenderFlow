import { z } from 'zod';

import type { RenderFlowClient, RenderFlowClientOptions } from './client';
import type { RequestOptions } from './types';
import { createRenderFlowClient } from './client';
import {
  adjustCreditsRequestSchema,
  adjustCreditsResponseSchema,
  assetSchema,
  authResponseSchema,
  brandSchema,
  campaignAnalyticsSchema,
  campaignSchema,
  cancelJobResponseSchema,
  connectAccountRequestSchema,
  createBrandRequestSchema,
  createCampaignRequestSchema,
  createPostRequestSchema,
  creditsResponseSchema,
  dlqJobSchema,
  festivalEstimateSchema,
  festivalJobSchema,
  festivalOccasionSchema,
  festivalTemplateSchema,
  generateRequestSchema,
  generateResponseSchema,
  jobSchema,
  meResponseSchema,
  memberSchema,
  notificationSchema,
  outboxEventSchema,
  postSchema,
  presignedDownloadSchema,
  presignedUploadSchema,
  publishJobSchema,
  reconcileReportSchema,
  scheduleRequestSchema,
  scheduleResponseSchema,
  scheduledPostSchema,
  socialAccountSchema,
  updatePostRequestSchema,
  workspaceAnalyticsSchema,
  workspaceSchema,
  type AdjustCreditsRequest,
  type AdjustCreditsResponse,
  type Asset,
  type AuthResponse,
  type Brand,
  type Campaign,
  type CampaignAnalytics,
  type CancelJobResponse,
  type ConnectAccountRequest,
  type CreditsResponse,
  type DlqJob,
  type FestivalCreateRequest,
  type FestivalEstimate,
  type FestivalJob,
  type FestivalOccasion,
  type FestivalTemplate,
  type GenerateRequest,
  type GenerateResponse,
  type Job,
  type Member,
  type MeResponse,
  type Notification,
  type OutboxEvent,
  type Post,
  type PresignedDownload,
  type PresignedUpload,
  type PublishJob,
  type ReconcileReport,
  type ScheduleRequest,
  type ScheduleResponse,
  type ScheduledPost,
  type SocialAccount,
  type Workspace,
  type WorkspaceAnalytics,
} from './schemas';
import { ApiClientError } from './client';

/**
 * The typed domain layer.
 *
 * Every call parses its response with a zod schema. That is the whole point of
 * this layer existing on top of a generic transport: the transport trusts the
 * server, this does not, and the difference shows up as a named parse failure
 * at the call site instead of `undefined` three components deep.
 *
 * Paths are checked against the generated route map by `routes.spec.ts`, so a
 * renamed endpoint fails there rather than at runtime in a browser.
 */

/** Runs a zod schema, turning a mismatch into an ApiClientError. */
async function parse<S extends z.ZodType>(
  run: () => Promise<unknown>,
  schema: S,
  what: string,
): Promise<z.infer<S>> {
  const raw = await run();

  const result = schema.safeParse(raw);

  if (!result.success) {
    // Includes the first issue, not a count: "expected string, received
    // undefined at user.email" tells a developer what to fix; "3 issues" does
    // not.
    const first = result.error.issues[0];
    const where = first?.path.length === 0 ? what : `${what} (at ${first?.path.join('.')})`;

    throw new ApiClientError(
      200,
      'INVALID_RESPONSE',
      `the API returned a ${where} this client does not understand: ${first?.message ?? 'unknown'}`,
      result.error.issues,
    );
  }

  return result.data;
}

export interface DomainClient {
  readonly transport: RenderFlowClient;

  auth: {
    register(body: unknown, options?: RequestOptions): Promise<AuthResponse>;
    login(body: unknown, options?: RequestOptions): Promise<AuthResponse>;
    logout(options?: RequestOptions): Promise<void>;
    logoutAll(options?: RequestOptions): Promise<void>;
    me(options?: RequestOptions): Promise<MeResponse>;
    /** Always resolves: the API answers 202 whether or not the address exists. */
    forgotPassword(email: string, options?: RequestOptions): Promise<void>;
    resetPassword(token: string, password: string, options?: RequestOptions): Promise<void>;
    verifyEmail(token: string, options?: RequestOptions): Promise<void>;
    resendVerification(options?: RequestOptions): Promise<void>;
  };

  credits: {
    balance(options?: RequestOptions): Promise<CreditsResponse>;
  };

  workspaces: {
    list(options?: RequestOptions): Promise<Workspace[]>;
    create(body: unknown, options?: RequestOptions): Promise<Workspace>;
    members(workspaceId: string, options?: RequestOptions): Promise<Member[]>;
  };

  brands: {
    list(workspaceId: string, options?: RequestOptions): Promise<Brand[]>;
    create(body: unknown, options?: RequestOptions): Promise<Brand>;
    detail(brandId: string, options?: RequestOptions): Promise<Brand>;
    campaigns(brandId: string, options?: RequestOptions): Promise<Campaign[]>;
  };

  campaigns: {
    create(body: unknown, options?: RequestOptions): Promise<Campaign>;
    detail(campaignId: string, options?: RequestOptions): Promise<Campaign>;
    posts(campaignId: string, options?: RequestOptions): Promise<Post[]>;
    analytics(campaignId: string, options?: RequestOptions): Promise<CampaignAnalytics>;
  };

  posts: {
    create(body: unknown, options?: RequestOptions): Promise<Post>;
    detail(postId: string, options?: RequestOptions): Promise<Post>;
    update(postId: string, body: unknown, options?: RequestOptions): Promise<Post>;
    approve(postId: string, options?: RequestOptions): Promise<Post>;
    generate(
      postId: string,
      body: unknown,
      idempotencyKey?: string,
      options?: RequestOptions,
    ): Promise<GenerateResponse>;
    schedule(
      postId: string,
      body: unknown,
      idempotencyKey?: string,
      options?: RequestOptions,
    ): Promise<ScheduleResponse>;
    cancelSchedule(postId: string, options?: RequestOptions): Promise<{ cancelled: number }>;
    reschedule(
      postId: string,
      scheduledAt: string,
      options?: RequestOptions,
    ): Promise<{ postId: string; scheduledAt: string; updated: number }>;
    publishes(postId: string, options?: RequestOptions): Promise<PublishJob[]>;
    assets(postId: string, options?: RequestOptions): Promise<Asset[]>;
    scheduled(
      workspaceId: string,
      range?: { from?: string; to?: string },
      options?: RequestOptions,
    ): Promise<ScheduledPost[]>;
  };

  analytics: {
    overview(workspaceId: string, options?: RequestOptions): Promise<WorkspaceAnalytics>;
  };

  admin: {
    dlq(limit?: number, options?: RequestOptions): Promise<DlqJob[]>;
    replayJob(
      jobId: string,
      reason?: string,
      options?: RequestOptions,
    ): Promise<{ jobId: string; requeued: boolean }>;
    outbox(limit?: number, options?: RequestOptions): Promise<OutboxEvent[]>;
    replayOutbox(
      eventId: string,
      options?: RequestOptions,
    ): Promise<{ eventId: string; replayed: boolean }>;
    replayPublishJob(
      jobId: string,
      reason?: string,
      options?: RequestOptions,
    ): Promise<{ jobId: string; postId: string; platform: string; requeued: boolean }>;
    reconcile(
      options?: RequestOptions,
    ): Promise<{ checked: number; drifted: number; drift: ReconcileReport[] }>;
    adjustCredits(
      body: AdjustCreditsRequest,
      options?: RequestOptions,
    ): Promise<AdjustCreditsResponse>;
  };

  jobs: {
    detail(jobId: string, options?: RequestOptions): Promise<Job>;
    cancel(jobId: string, options?: RequestOptions): Promise<CancelJobResponse>;
  };

  assets: {
    requestUpload(body: unknown, options?: RequestOptions): Promise<PresignedUpload>;
    confirm(assetId: string, options?: RequestOptions): Promise<unknown>;
    download(assetId: string, options?: RequestOptions): Promise<PresignedDownload>;
  };

  festival: {
    occasions(options?: RequestOptions): Promise<FestivalOccasion[]>;
    templates(occasionId: string, options?: RequestOptions): Promise<FestivalTemplate[]>;
    estimate(includeReel?: boolean, options?: RequestOptions): Promise<FestivalEstimate>;
    create(
      campaignId: string,
      body: FestivalCreateRequest,
      idempotencyKey?: string,
      options?: RequestOptions,
    ): Promise<FestivalJob>;
  };

  socialAccounts: {
    list(workspaceId: string, options?: RequestOptions): Promise<SocialAccount[]>;
    connect(body: unknown, options?: RequestOptions): Promise<SocialAccount>;
    disconnect(accountId: string, options?: RequestOptions): Promise<{ disconnected: boolean }>;
  };

  notifications: {
    list(unreadOnly?: boolean, options?: RequestOptions): Promise<Notification[]>;
    unreadCount(options?: RequestOptions): Promise<number>;
    markRead(notificationId: string, options?: RequestOptions): Promise<{ updated: boolean }>;
    markAllRead(options?: RequestOptions): Promise<{ updated: number }>;
  };
}

export function createApiClient(options: RenderFlowClientOptions): DomainClient {
  const transport = createRenderFlowClient(options);

  return {
    transport,

    auth: {
      register: (body, opts) =>
        parse(
          () => transport.post('/auth/register', body, opts),
          authResponseSchema,
          'auth.register',
        ),
      login: (body, opts) =>
        parse(() => transport.post('/auth/login', body, opts), authResponseSchema, 'auth.login'),
      logout: async (opts) => {
        await transport.post('/auth/logout', undefined, opts);
      },
      logoutAll: async (opts) => {
        await transport.post('/auth/logout-all', undefined, opts);
      },
      me: (opts) => parse(() => transport.get('/auth/me', opts), meResponseSchema, 'auth.me'),
      forgotPassword: async (email, opts) => {
        await transport.post('/auth/forgot-password', { email }, opts);
      },
      resetPassword: async (token, password, opts) => {
        await transport.post('/auth/reset-password', { token, password }, opts);
      },
      verifyEmail: async (token, opts) => {
        await transport.post('/auth/verify-email', { token }, opts);
      },
      resendVerification: async (opts) => {
        await transport.post('/auth/resend-verification', undefined, opts);
      },
    },

    credits: {
      balance: (opts) =>
        parse(() => transport.get('/credits', opts), creditsResponseSchema, 'credits'),
    },

    workspaces: {
      list: (opts) =>
        parse(() => transport.get('/workspaces', opts), asArray(workspaceSchema), 'workspaces'),
      create: (body, opts) =>
        parse(
          () => transport.post('/workspaces', body, opts),
          workspaceSchema,
          'workspaces.create',
        ),
      members: (workspaceId, opts) =>
        parse(
          () => transport.get(`/workspaces/${workspaceId}/members`, opts),
          asArray(memberSchema),
          'workspaces.members',
        ),
    },

    brands: {
      list: (workspaceId, opts) =>
        parse(
          () => transport.get('/brands', { ...opts, query: { workspaceId } }),
          asArray(brandSchema),
          'brands',
        ),
      create: (body, opts) =>
        parse(() => transport.post('/brands', body, opts), brandSchema, 'brands.create'),
      detail: (brandId, opts) =>
        parse(() => transport.get(`/brands/${brandId}`, opts), brandSchema, 'brands.detail'),
      campaigns: (brandId, opts) =>
        parse(
          () => transport.get(`/brands/${brandId}/campaigns`, opts),
          asArray(campaignSchema),
          'brands.campaigns',
        ),
    },

    campaigns: {
      create: (body, opts) =>
        parse(() => transport.post('/campaigns', body, opts), campaignSchema, 'campaigns.create'),
      detail: (campaignId, opts) =>
        parse(
          () => transport.get(`/campaigns/${campaignId}`, opts),
          campaignSchema,
          'campaigns.detail',
        ),
      posts: (campaignId, opts) =>
        parse(
          () => transport.get(`/campaigns/${campaignId}/posts`, opts),
          asArray(postSchema),
          'campaigns.posts',
        ),
      analytics: (campaignId, opts) =>
        parse(
          () => transport.get(`/analytics/campaigns/${campaignId}`, opts),
          campaignAnalyticsSchema,
          'campaigns.analytics',
        ),
    },

    analytics: {
      overview: (workspaceId, opts) =>
        parse(
          () => transport.get('/analytics/overview', { ...opts, query: { workspaceId } }),
          workspaceAnalyticsSchema,
          'analytics.overview',
        ),
    },

    posts: {
      create: (body, opts) =>
        parse(() => transport.post('/posts', body, opts), postSchema, 'posts.create'),
      detail: (postId, opts) =>
        parse(() => transport.get(`/posts/${postId}`, opts), postSchema, 'posts.detail'),
      update: (postId, body, opts) =>
        parse(() => transport.patch(`/posts/${postId}`, body, opts), postSchema, 'posts.update'),
      approve: (postId, opts) =>
        parse(
          () => transport.post(`/posts/${postId}/approve`, undefined, opts),
          postSchema,
          'posts.approve',
        ),
      generate: (postId, body, idempotencyKey, opts) =>
        parse(
          () =>
            transport.post(
              `/posts/${postId}/generate`,
              body,
              withIdempotency(idempotencyKey, opts),
            ),
          generateResponseSchema,
          'posts.generate',
        ),
      schedule: (postId, body, idempotencyKey, opts) =>
        parse(
          () =>
            transport.post(
              `/posts/${postId}/schedule`,
              body,
              withIdempotency(idempotencyKey, opts),
            ),
          scheduleResponseSchema,
          'posts.schedule',
        ),
      cancelSchedule: async (postId, opts): Promise<{ cancelled: number }> => ({
        cancelled: normaliseCount(
          await transport.delete(`/posts/${postId}/schedule`, opts),
          'cancelled',
        ),
      }),
      reschedule: (postId, scheduledAt, opts) =>
        parse(
          () => transport.patch(`/posts/${postId}/schedule`, { scheduledAt }, opts),
          z.object({
            postId: z.string(),
            scheduledAt: z.string(),
            updated: z.number().int(),
          }),
          'posts.reschedule',
        ),
      publishes: (postId, opts) =>
        parse(
          () => transport.get(`/posts/${postId}/publishes`, opts),
          asArray(publishJobSchema),
          'posts.publishes',
        ),
      assets: (postId, opts) =>
        parse(
          () => transport.get(`/posts/${postId}/assets`, opts),
          asArray(assetSchema),
          'posts.assets',
        ),
      scheduled: (workspaceId, range = {}, opts) =>
        parse(
          () => transport.get('/posts', { ...opts, query: { workspaceId, ...range } }),
          asArray(scheduledPostSchema),
          'posts.scheduled',
        ),
    },

    jobs: {
      detail: (jobId, opts) =>
        parse(() => transport.get(`/jobs/${jobId}`, opts), jobSchema, 'jobs.detail'),
      cancel: (jobId, opts) =>
        parse(
          () => transport.post(`/jobs/${jobId}/cancel`, undefined, opts),
          cancelJobResponseSchema,
          'jobs.cancel',
        ),
    },

    assets: {
      requestUpload: (body, opts) =>
        parse(
          () => transport.post('/assets/uploads', body, opts),
          presignedUploadSchema,
          'assets.upload',
        ),
      confirm: (assetId, opts) => transport.post(`/assets/${assetId}/confirm`, undefined, opts),
      download: (assetId, opts) =>
        parse(
          () => transport.get(`/assets/${assetId}/download`, opts),
          presignedDownloadSchema,
          'assets.download',
        ),
    },

    festival: {
      occasions: (opts) =>
        parse(
          () => transport.get('/festival/occasions', opts),
          asArray(festivalOccasionSchema),
          'festival.occasions',
        ),
      templates: (occasionId, opts) =>
        parse(
          () => transport.get('/festival/templates', { ...opts, query: { occasion: occasionId } }),
          asArray(festivalTemplateSchema),
          'festival.templates',
        ),
      estimate: (includeReel = false, opts) =>
        parse(
          () =>
            transport.get('/festival/estimate', {
              ...opts,
              query: { includeReel: includeReel ? 'true' : 'false' },
            }),
          festivalEstimateSchema,
          'festival.estimate',
        ),
      create: (campaignId, body, idempotencyKey, opts) =>
        parse(
          () =>
            transport.post(
              `/campaigns/${campaignId}/festival`,
              body,
              withIdempotency(idempotencyKey, opts),
            ),
          festivalJobSchema,
          'festival.create',
        ),
    },

    socialAccounts: {
      list: (workspaceId, opts) =>
        parse(
          () => transport.get('/social-accounts', { ...opts, query: { workspaceId } }),
          asArray(socialAccountSchema),
          'socialAccounts.list',
        ),
      connect: (body, opts) =>
        parse(
          () => transport.post('/social-accounts', body, opts),
          socialAccountSchema,
          'socialAccounts.connect',
        ),
      disconnect: (accountId, opts): Promise<{ disconnected: boolean }> =>
        transport.delete(`/social-accounts/${accountId}`, opts),
    },

    notifications: {
      list: (unreadOnly = false, opts) =>
        parse(
          () => transport.get('/notifications', { ...opts, query: { unread: unreadOnly } }),
          asArray(notificationSchema),
          'notifications.list',
        ),
      unreadCount: async (opts) =>
        normaliseCount(await transport.get('/notifications/unread-count', opts), 'count'),
      markRead: (notificationId, opts): Promise<{ updated: boolean }> =>
        transport.post(`/notifications/${notificationId}/read`, undefined, opts),
      markAllRead: (opts): Promise<{ updated: number }> =>
        transport.post('/notifications/read-all', undefined, opts),
    },

    admin: {
      dlq: async (limit = 25, opts) => {
        const parsed = await parse(
          () => transport.get('/admin/dlq', { ...opts, query: { limit } }),
          dlqResponseSchema,
          'admin.dlq',
        );
        return parsed.jobs;
      },
      replayJob: (jobId, reason, opts) =>
        parse(
          () =>
            transport.post(
              `/admin/dlq/${jobId}/replay`,
              reason === undefined ? {} : { reason },
              opts,
            ),
          replayJobResponseSchema,
          'admin.replayJob',
        ),
      outbox: async (limit = 50, opts) => {
        const parsed = await parse(
          () => transport.get('/admin/dlq/outbox', { ...opts, query: { limit } }),
          outboxResponseSchema,
          'admin.outbox',
        );
        return parsed.events;
      },
      replayOutbox: (eventId, opts) =>
        parse(
          () => transport.post(`/admin/dlq/outbox/${eventId}/replay`, undefined, opts),
          replayOutboxResponseSchema,
          'admin.replayOutbox',
        ),
      replayPublishJob: (jobId, reason, opts) =>
        parse(
          () =>
            transport.post(
              `/admin/publish/${jobId}/replay`,
              reason === undefined ? {} : { reason },
              opts,
            ),
          z.object({
            jobId: z.string(),
            postId: z.string(),
            platform: z.string(),
            requeued: z.boolean(),
          }),
          'admin.replayPublishJob',
        ),
      reconcile: (opts) =>
        parse(
          () => transport.get('/admin/reconcile', opts),
          reconcileResponseSchema,
          'admin.reconcile',
        ),
      adjustCredits: (body, opts) =>
        parse(
          () => transport.post('/admin/credits/adjust', body, opts),
          adjustCreditsResponseSchema,
          'admin.adjustCredits',
        ),
    },
  };
}

/**
 * The three list endpoints that wrap their array in an object with a name.
 *
 * `asArray` exists for the `{ items }` convention; these use `jobs`/`events`, so
 * they get schemas of their own rather than a loosened `asArray`.
 */
const dlqResponseSchema = z.object({ jobs: z.array(dlqJobSchema) });
const outboxResponseSchema = z.object({ events: z.array(outboxEventSchema) });
const reconcileResponseSchema = z.object({
  checked: z.number().int(),
  drifted: z.number().int(),
  drift: z.array(reconcileReportSchema),
});
const replayJobResponseSchema = z.object({ jobId: z.string(), requeued: z.boolean() });
const replayOutboxResponseSchema = z.object({ eventId: z.string(), replayed: z.boolean() });

/**
 * Accepts either a bare array or `{ items: [...] }`.
 *
 * Some list endpoints return one and some the other. Normalising here means the
 * components do not have to know which, and adding a wrapper upstream is a
 * non-event rather than a crash in three screens.
 */
function asArray<S extends z.ZodType>(schema: S): z.ZodType<z.infer<S>[]> {
  return z.preprocess((raw: unknown): unknown => {
    if (Array.isArray(raw)) {
      return raw;
    }

    // Narrowed through `Array.isArray` rather than an assertion, so the return
    // type is `unknown[]` and not `any[]`. `in` already narrows to
    // `object & Record<'items', unknown>`, so no cast is needed either.
    if (typeof raw === 'object' && raw !== null && 'items' in raw && Array.isArray(raw.items)) {
      return raw.items;
    }

    return raw;
  }, schema.array());
}

/** `{ count: 3 }` and a bare `3` both mean three. */
function normaliseCount(raw: unknown, key: string): number {
  if (typeof raw === 'number') {
    return raw;
  }

  if (typeof raw === 'object' && raw !== null) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'number') {
      return value;
    }
  }

  return 0;
}

function withIdempotency(
  key: string | undefined,
  opts: RequestOptions | undefined,
): RequestOptions {
  if (key === undefined) {
    return opts ?? {};
  }

  return {
    ...opts,
    headers: { ...opts?.headers, 'Idempotency-Key': key },
  };
}

export { ApiClientError };
export type {
  AdjustCreditsRequest,
  AdjustCreditsResponse,
  AuthResponse,
  Brand,
  Campaign,
  CampaignAnalytics,
  ConnectAccountRequest,
  CreditsResponse,
  DlqJob,
  GenerateRequest,
  GenerateResponse,
  Job,
  MeResponse,
  Notification,
  OutboxEvent,
  Post,
  PublishJob,
  ReconcileReport,
  ScheduleRequest,
  ScheduleResponse,
  ScheduledPost,
  SocialAccount,
  Workspace,
  WorkspaceAnalytics,
};

export {
  adjustCreditsRequestSchema,
  campaignAnalyticsSchema,
  connectAccountRequestSchema,
  createBrandRequestSchema,
  createCampaignRequestSchema,
  createPostRequestSchema,
  generateRequestSchema,
  scheduleRequestSchema,
  scheduledPostSchema,
  updatePostRequestSchema,
  workspaceAnalyticsSchema,
};
