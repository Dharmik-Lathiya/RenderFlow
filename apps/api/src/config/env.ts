import { resolveRedisUrl } from '@renderflow/queue';
import { z } from 'zod';

import { rateLimitSpecSchema } from '../ratelimit/rate-limit.config';

/**
 * Validated process configuration.
 *
 * AGENTS.md rule: "Config via @nestjs/config with a validated schema. Never read
 * `process.env` directly outside the config module." This module is that place;
 * every other file receives a typed `Env` object.
 *
 * Fail-fast matters here: an API that boots with a bad DATABASE_URL fails much
 * later, in a worker, with a much worse error message.
 */

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Explicit port for local/Compose use. An explicit value beats `PORT`. */
  API_PORT: z.coerce.number().int().positive().default(4000),
  /**
   * Port assigned by the host (Render passes its router port here). `parseEnv`
   * uses it as the fallback for API_PORT so one variable is enough in production.
   */
  PORT: z.coerce.number().int().positive().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Direct Neon connection for migrations and advisory locks; optional locally. */
  DATABASE_URL_UNPOOLED: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /** Provider-managed Redis host; wins over REDIS_URL (e.g. Render Blueprint). */
  REDIS_HOST: z.string().min(1).optional(),
  REDIS_PORT: z.coerce.number().int().positive().optional(),

  // --- Neon platform services (pulled by `neon deploy`) ---
  NEON_BRANCH: z.string().min(1).optional(),
  NEON_BRANCH_ID: z.string().min(1).optional(),
  NEON_AUTH_BASE_URL: z.string().url().optional(),
  NEON_AUTH_JWKS_URL: z.string().url().optional(),
  NEON_AI_GATEWAY_BASE_URL: z.string().url().optional(),
  NEON_AI_GATEWAY_TOKEN: z.string().min(1).optional(),
  NEON_AI_GATEWAY_MODEL: z.string().min(1).default('gpt-5-mini'),
  NEON_REALTIME_URL: z.string().min(1).optional(),
  NEON_REALTIME_SECRET: z.string().min(1).optional(),
  /** Defaults to the database name in DATABASE_URL when omitted. */
  NEON_REALTIME_DATABASE: z.string().min(1).optional(),
  NEON_FUNCTION_HOST_SUFFIX: z.string().min(1).optional(),
  NEON_FUNCTION_API_KEY: z.string().min(1).optional(),

  /** Comma separated. Cookies require an explicit origin list, never `*`. */
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),

  // --- auth (further validated by loadAuthConfig) ---
  JWT_ACCESS_SECRET: z.string().min(1, 'JWT_ACCESS_SECRET is required'),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  JWT_REFRESH_TTL: z.string().min(1).default('7d'),
  TOKEN_ENCRYPTION_KEY: z.string().default(''),
  /** Free credits granted at signup: the only source of the 50 (AGENTS.md rule 6). */
  SIGNUP_BONUS_CREDITS: z.coerce.number().int().nonnegative().default(50),

  // --- auth test seam: cheap argon2 params for test/CI only ---
  ARGON2_MEMORY_COST: z.coerce.number().int().positive().optional(),
  ARGON2_TIME_COST: z.coerce.number().int().positive().optional(),

  // --- cookies / CSRF ---
  CSRF_EXEMPT_PATHS: z.string().default(''),
  /**
   * Express `trust proxy` setting. `false` means the socket address is the
   * client, so `X-Forwarded-For` is ignored and cannot be spoofed. Behind a
   * known edge (Railway, Vercel, Cloudflare) set the number of hops or the
   * proxy addresses; never `true` on a directly reachable API.
   */
  TRUST_PROXY: z.string().default('false'),

  // --- rate limiting (PROJECT.md section 14.10, section 15) ---
  /**
   * Spec format is `<count>/<window>`, e.g. `10/15m`. `0` disables one rule.
   *
   * Validated as a string rather than as numbers so a typo such as
   * `RATE_LIMIT_LOGIN_IP=10/15minutes` or a half-configured pair cannot leave an
   * endpoint silently unlimited.
   */
  RATE_LIMIT_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform((value) => (typeof value === 'boolean' ? value : value !== 'false')),
  /**
   * Where counters live. `memory` is correct only for one API replica; `redis`
   * makes every replica share one window. Multi-replica production must use
   * `redis`.
   */
  RATE_LIMIT_STORE: z.enum(['memory', 'redis']).default('memory'),
  /**
   * Behaviour when a Redis-backed rate limit store is unavailable.
   *
   * `true` keeps the API available during a Redis outage by allowing requests,
   * which trades brute-force protection for availability. `false` fails closed
   * with 503 so credential and cost-incurring endpoints cannot be abused while
   * the shared counter is missing. Multi-replica production should prefer
   * `false` for auth-sensitive deployments and must document the tradeoff.
   */
  RATE_LIMIT_FAIL_OPEN: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform((value) => (typeof value === 'boolean' ? value : value !== 'false')),
  RATE_LIMIT_LOGIN_IP: rateLimitSpecSchema.default('10/15m'),
  RATE_LIMIT_LOGIN_ACCOUNT: rateLimitSpecSchema.default('30/1h'),
  RATE_LIMIT_REGISTER_IP: rateLimitSpecSchema.default('5/1h'),
  RATE_LIMIT_REFRESH_IP: rateLimitSpecSchema.default('60/15m'),
  RATE_LIMIT_LOGOUT_IP: rateLimitSpecSchema.default('60/15m'),
  // Authenticated, cost-incurring routes. Enforced after authentication so the
  // key is the user, not the address their office shares.
  RATE_LIMIT_GENERATE_USER: rateLimitSpecSchema.default('30/1h'),
  RATE_LIMIT_CAMPAIGN_USER: rateLimitSpecSchema.default('10/1h'),
  RATE_LIMIT_SCHEDULE_USER: rateLimitSpecSchema.default('60/1h'),
  RATE_LIMIT_ADMIN_USER: rateLimitSpecSchema.default('120/1h'),
  // Account recovery. Tight: each accepted call sends a mail and writes a row.
  RATE_LIMIT_FORGOT_PASSWORD_IP: rateLimitSpecSchema.default('5/1h'),
  RATE_LIMIT_RESET_PASSWORD_IP: rateLimitSpecSchema.default('10/1h'),
  RATE_LIMIT_VERIFY_EMAIL_IP: rateLimitSpecSchema.default('20/1h'),
  RATE_LIMIT_TOPUP_USER: rateLimitSpecSchema.default('10/1h'),

  // --- transactional email ---
  /**
   * `log` prints the message (including the one-shot link) to the log for local
   * development and is REFUSED when NODE_ENV=production; `none` drops mail.
   * `resend` posts to the Resend API; `mailhog` sends SMTP to the local
   * container. A real provider adapter plugs in at `email.module.ts`.
   */
  EMAIL_PROVIDER: z.enum(['log', 'none', 'resend', 'mailhog']).default('log'),
  EMAIL_FROM: z.string().default('RenderFlow <no-reply@renderflow.local>'),
  /** Required only when EMAIL_PROVIDER=resend. */
  RESEND_API_KEY: z.string().default(''),
  RESEND_BASE_URL: z.string().url().default('https://api.resend.com'),
  MAILHOG_SMTP_HOST: z.string().default('localhost'),
  MAILHOG_SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(48),

  // --- billing ---
  /**
   * `stub` grants a credit pack without taking money, for local demos and for
   * exercising the PURCHASE ledger path. It is REFUSED when NODE_ENV=production,
   * because it is a button that mints credits.
   */
  BILLING_PROVIDER: z.enum(['disabled', 'stub']).default('disabled'),
  /** Credits granted by one stub top-up. */
  TOPUP_CREDITS: z.coerce.number().int().positive().default(50),

  // --- database logging ---
  DB_LOG_LEVELS: z.string().default('warn,error'),

  // --- job progress SSE ---
  /**
   * How often the event stream re-reads durable checkpoints. A shorter interval
   * makes the bar feel live but multiplies DB reads per connected client.
   */
  SSE_POLL_MS: z.coerce.number().int().min(50).max(60_000).default(250),
  /**
   * Transport deadline for one SSE connection. Reaching it emits `stream-end`,
   * never a terminal `done`: a long job is still running and the browser must
   * keep watching (AGENTS.md §12 - no hard-coded timeouts).
   */
  SSE_MAX_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(120_000),

  /** 0 disables /metrics. */
  METRICS_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform((value) => (typeof value === 'boolean' ? value : value !== 'false')),
  /**
   * Whether the collector polls the database to derive its gauges.
   *
   * SEPARATE from METRICS_ENABLED, which only controls prom-client's default
   * PROCESS metrics. They are different questions: a deployment may want the
   * business gauges without the process ones, or the reverse. Conflating them
   * means the obvious way to switch off ~20 per-process collectors is also
   * switching off the numbers that say whether the product is working - and, in
   * the test suite, the way to keep it affordable is to disable the thing that
   * actually matters.
   */
  METRICS_COLLECTOR_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform((value) => (typeof value === 'boolean' ? value : value !== 'false')),
  /**
   * How often the metrics collector re-derives its gauges from the database.
   *
   * Must be >= the Prometheus scrape interval, or two scrapes return the same
   * numbers and a short-lived spike is never seen at all. Default 15s matches
   * `global.scrape_interval` in infra/prometheus/prometheus.yml.
   */
  METRICS_INTERVAL_MS: z.coerce.number().int().min(1_000).default(15_000),

  /**
   * Mounts the Bull Board queue UI at `/api/v1/admin/queues`.
   *
   * Opt-in, not on by default: the board shows every tenant's job payloads, so
   * a deployment that has not decided who may see that should not expose it.
   * Access requires a global `ADMIN` access token even when it is enabled.
   */
  BULL_BOARD_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(false)
    .transform((value) => (typeof value === 'boolean' ? value : value !== 'false')),

  // --- outbox relay ---
  OUTBOX_BATCH_SIZE: z.coerce.number().int().positive().default(50),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1_000),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Parses a process environment with the host port folded into API_PORT.
 *
 * Render sets `PORT` to the port its router forwards to; Compose and local
 * development rely on the API_PORT default (4000). Parsing both here (rather
 * than reading `process.env` in main.ts) keeps ConfigService and the pre-boot
 * checks in main.ts on the same port.
 */
export function parseEnv(source: Record<string, unknown>): Env {
  const explicit = source.API_PORT;
  const hostPort = source.PORT;
  const apiPort = typeof explicit === 'string' && explicit.trim() === '' ? undefined : explicit;
  const result = envSchema.safeParse({
    ...source,
    API_PORT: apiPort ?? hostPort,
    REDIS_URL: resolveRedisUrl(source),
  });
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  return result.data;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return parseEnv(source);
}

export function corsOrigins(env: Env): string[] {
  return env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
}

/**
 * Cookie auth needs `credentials: true`, which browsers forbid with a `*`
 * origin, so a wildcard here would silently break the web app.
 */
export function assertCorsIsExplicit(env: Env): void {
  if (corsOrigins(env).includes('*')) {
    throw new EnvValidationError([
      'CORS_ORIGINS must list explicit origins; "*" is incompatible with cookie auth',
    ]);
  }
}
