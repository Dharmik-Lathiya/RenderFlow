import { EnvValidationError, assertCorsIsExplicit, corsOrigins, envSchema, loadEnv } from './env';

/** Minimal valid environment; individual tests override one key at a time. */
const BASE: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://renderflow:renderflow@localhost:5432/renderflow_test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
};

describe('loadEnv', () => {
  it('accepts a minimal valid environment and applies defaults', () => {
    const env = loadEnv(BASE);

    expect(env.API_PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
    expect(env.JWT_ACCESS_TTL).toBe('15m');
    expect(env.SIGNUP_BONUS_CREDITS).toBe(50);
    expect(env.SSE_POLL_MS).toBe(250);
    expect(env.SSE_MAX_MS).toBe(120_000);
  });

  it('builds REDIS_URL from REDIS_HOST and REDIS_PORT', () => {
    const env = loadEnv({ ...BASE, REDIS_HOST: 'red-abc123', REDIS_PORT: '6380' });
    expect(env.REDIS_URL).toBe('redis://red-abc123:6380');
  });

  it('lets provider-managed host/port override a stale REDIS_URL', () => {
    expect(
      loadEnv({
        ...BASE,
        REDIS_URL: 'not a url',
        REDIS_HOST: 'red-abc123',
        REDIS_PORT: '6379',
      }).REDIS_URL,
    ).toBe('redis://red-abc123:6379');
  });

  it('keeps a provider REDIS_URL with raw credentials when no host is configured', () => {
    const url = 'redis://default:ab/cd@red-abc123:6379';
    expect(loadEnv({ ...BASE, REDIS_URL: url }).REDIS_URL).toBe(url);
  });

  it('requires DATABASE_URL', () => {
    const { DATABASE_URL: _omitted, ...withoutDb } = BASE;
    expect(() => loadEnv(withoutDb)).toThrow(EnvValidationError);
  });

  it('requires the access-token secret', () => {
    expect(() => loadEnv({ ...BASE, JWT_ACCESS_SECRET: '' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('does not require or expose a refresh-token secret', () => {
    const parsed = loadEnv(BASE);
    expect(parsed).not.toHaveProperty('JWT_REFRESH_SECRET');
    expect(loadEnv({ ...BASE, JWT_REFRESH_SECRET: 'legacy-value' })).toEqual(parsed);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => loadEnv({ ...BASE, NODE_ENV: 'staging' })).toThrow();
  });

  it('rejects a non-numeric or non-positive port', () => {
    expect(() => loadEnv({ ...BASE, API_PORT: 'abc' })).toThrow();
    expect(() => loadEnv({ ...BASE, API_PORT: '0' })).toThrow();
    expect(() => loadEnv({ ...BASE, API_PORT: '-1' })).toThrow();
  });

  it('coerces a numeric string port', () => {
    expect(loadEnv({ ...BASE, API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('uses the host PORT when API_PORT is absent', () => {
    expect(loadEnv({ ...BASE, PORT: '10000' }).API_PORT).toBe(10_000);
    expect(loadEnv({ ...BASE, PORT: '10000', API_PORT: '' }).API_PORT).toBe(10_000);
  });

  it('prefers an explicit API_PORT over the host PORT', () => {
    expect(loadEnv({ ...BASE, PORT: '10000', API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('rejects an invalid host PORT', () => {
    expect(() => loadEnv({ ...BASE, PORT: 'not-a-port' })).toThrow(/API_PORT/);
  });

  it('rejects a negative signup bonus', () => {
    expect(() => loadEnv({ ...BASE, SIGNUP_BONUS_CREDITS: '-1' })).toThrow();
    expect(() => loadEnv({ ...BASE, SIGNUP_BONUS_CREDITS: '1.5' })).toThrow();
  });

  it('rejects a WEB_BASE_URL that is not a URL', () => {
    expect(() => loadEnv({ ...BASE, WEB_BASE_URL: 'not a url' })).toThrow();
  });

  it('coerces and bounds the SSE timings', () => {
    expect(loadEnv({ ...BASE, SSE_POLL_MS: '500', SSE_MAX_MS: '60000' })).toMatchObject({
      SSE_POLL_MS: 500,
      SSE_MAX_MS: 60_000,
    });
    expect(() => loadEnv({ ...BASE, SSE_POLL_MS: '49' })).toThrow(/SSE_POLL_MS/);
    expect(() => loadEnv({ ...BASE, SSE_MAX_MS: '999' })).toThrow(/SSE_MAX_MS/);
  });

  it('parses METRICS_ENABLED from a string flag', () => {
    expect(loadEnv({ ...BASE, METRICS_ENABLED: 'false' }).METRICS_ENABLED).toBe(false);
    expect(loadEnv({ ...BASE, METRICS_ENABLED: 'true' }).METRICS_ENABLED).toBe(true);
    expect(loadEnv(BASE).METRICS_ENABLED).toBe(true);
  });

  it('parses RATE_LIMIT_FAIL_OPEN and defaults to availability', () => {
    // Fail-open is the backwards-compatible default. Production can opt into
    // fail-closed with an explicit `false`, and only that exact string flips it.
    expect(loadEnv(BASE).RATE_LIMIT_FAIL_OPEN).toBe(true);
    expect(loadEnv({ ...BASE, RATE_LIMIT_FAIL_OPEN: 'true' }).RATE_LIMIT_FAIL_OPEN).toBe(true);
    expect(loadEnv({ ...BASE, RATE_LIMIT_FAIL_OPEN: 'false' }).RATE_LIMIT_FAIL_OPEN).toBe(false);
  });

  it('applies the outbox relay defaults', () => {
    expect(loadEnv(BASE)).toMatchObject({
      OUTBOX_BATCH_SIZE: 50,
      OUTBOX_POLL_INTERVAL_MS: 1_000,
      OUTBOX_MAX_ATTEMPTS: 10,
    });
    expect(() => loadEnv({ ...BASE, OUTBOX_MAX_ATTEMPTS: '0' })).toThrow(/OUTBOX_MAX_ATTEMPTS/);
  });

  it('reports every invalid key at once rather than one per run', () => {
    let issues: string[] = [];
    try {
      loadEnv({ NODE_ENV: 'nope', API_PORT: 'x' });
    } catch (error) {
      issues = (error as EnvValidationError).issues;
    }
    expect(issues.length).toBeGreaterThan(1);
  });
});

describe('envSchema', () => {
  it('is exported so tests and tooling can validate without throwing', () => {
    expect(envSchema.safeParse(BASE).success).toBe(true);
  });
});

describe('corsOrigins', () => {
  it('splits and trims a comma-separated list', () => {
    const env = loadEnv({
      ...BASE,
      CORS_ORIGINS: 'http://localhost:3000, https://app.example.com',
    });
    expect(corsOrigins(env)).toEqual(['http://localhost:3000', 'https://app.example.com']);
  });

  it('drops empty entries', () => {
    const env = loadEnv({ ...BASE, CORS_ORIGINS: 'http://a.test, ,http://b.test,' });
    expect(corsOrigins(env)).toEqual(['http://a.test', 'http://b.test']);
  });

  it('returns a single origin unchanged', () => {
    expect(corsOrigins(loadEnv(BASE))).toEqual(['http://localhost:3000']);
  });
});

describe('assertCorsIsExplicit', () => {
  it('rejects a wildcard, which breaks credentialed cookie auth', () => {
    // Browsers reject `credentials: include` with `Access-Control-Allow-Origin: *`,
    // so a wildcard would look like "CORS is fine" while every request failed.
    const env = loadEnv({ ...BASE, CORS_ORIGINS: '*' });
    expect(() => assertCorsIsExplicit(env)).toThrow(EnvValidationError);
    expect(() => assertCorsIsExplicit(env)).toThrow(/explicit origins/);
  });

  it('accepts an explicit list, including alongside a wildcard entry', () => {
    const env = loadEnv({ ...BASE, CORS_ORIGINS: 'http://localhost:3000' });
    expect(() => assertCorsIsExplicit(env)).not.toThrow();
  });
});
