/**
 * Environment for the integration suites.
 *
 * Kept in its own module because `AppModule` validates `process.env` at import
 * time: any file that imports it must have set these values first, and ES module
 * imports are hoisted. Importing `./env` before `app.module` is therefore the
 * only way to guarantee ordering.
 */

export const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? '',
  REDIS_URL: 'redis://localhost:6379',
  // AssetsService refuses to boot without credentials. Nothing in the suite
  // uploads to S3, so these only satisfy configuration validation; a real
  // MinIO is not part of the integration job.
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESS_KEY: 'renderflow-test',
  S3_SECRET_KEY: 'renderflow-test-secret',
  S3_BUCKET: 'renderflow-assets',
  CORS_ORIGINS: 'http://localhost:3000',
  WEB_BASE_URL: 'http://localhost:3000',
  // 60+ chars, which is what the config's minimum-length rule enforces.
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-definitely-long-enough-0001',
  JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-definitely-long-enough-0002',
  JWT_ACCESS_TTL: '15m',
  JWT_REFRESH_TTL: '7d',
  SIGNUP_BONUS_CREDITS: '50',
  // Cheap argon2 so the suite is not dominated by hashing (~50ms each otherwise).
  ARGON2_MEMORY_COST: '8',
  ARGON2_TIME_COST: '1',
  // Both OFF by default, for COST rather than correctness.
  //
  // The suite boots an application per describe block. Leaving prom-client's
  // process metrics on means ~20 collectors per registry for the whole run, and
  // leaving the collector on means every one of those applications polls the
  // database every 15 seconds.
  //
  // The two switches are deliberately separate. `METRICS_ENABLED` only governs
  // the process metrics; `METRICS_COLLECTOR_ENABLED` governs the business gauges.
  // Conflating them would make the obvious way to switch off twenty per-process
  // collectors also switch off the numbers that say whether the product works.
  // `metrics-endpoint.spec.ts` opts the collector back in through
  // `TestAppOptions.env`, and `metrics-collector.spec.ts` exercises it directly.
  METRICS_ENABLED: 'false',
  METRICS_COLLECTOR_ENABLED: 'false',

  /**
   * Rate limits, relaxed for the suite.
   *
   * The shipped defaults are deliberately tight (5 registrations per hour per
   * IP), and this suite makes ~30 registrations from one address - it would be
   * testing the limiter, not the code. `rate-limit.spec.ts` covers the limits
   * themselves by booting apps with explicit low values, and asserts separately
   * that the shipped defaults still admit a realistic burst.
   *
   * Set generously rather than to a round number so an accidental interaction
   * with a limit still shows up as a failure instead of being masked.
   */
  RATE_LIMIT_LOGIN_IP: '1000/15m',
  RATE_LIMIT_LOGIN_ACCOUNT: '1000/1h',
  RATE_LIMIT_REGISTER_IP: '1000/1h',
  RATE_LIMIT_REFRESH_IP: '1000/15m',
  RATE_LIMIT_LOGOUT_IP: '1000/15m',
  RATE_LIMIT_TOPUP_USER: '1000/1h',
};

export const UNIQUE_PASSWORD = 'IntegrationPass123';

/**
 * Applied as a side effect of importing this module.
 *
 * This file deliberately has NO imports: ES module imports are evaluated in
 * source order, so its body runs before any later import in the importing file.
 * That is what guarantees `process.env` satisfies `envSchema` before
 * `AppModule` is evaluated (it calls `ConfigModule.forRoot({ validate })` at
 * module scope, which would otherwise throw).
 */
Object.assign(process.env, TEST_ENV);

/**
 * Quiets the app's own structured logs during the suite.
 *
 * A 20-way concurrency test logs 20 registrations, and with pino at `info` that
 * noise buries real failures. `LOG_LEVEL` above is the default; set
 * `RENDERFLOW_TEST_LOGS=1` to see them when debugging a failing suite.
 */
if (process.env.RENDERFLOW_TEST_LOGS !== '1') {
  process.env.LOG_LEVEL = 'silent';
}

/** Cookie names, mirrored from apps/api/src/auth/auth.config.ts. */
export const ACCESS_COOKIE = 'rf_access';
export const REFRESH_COOKIE = 'rf_refresh';
export const CSRF_COOKIE_NAME = 'rf_csrf';
export const CSRF_HEADER = 'x-csrf-token';
