import 'reflect-metadata';

import { createGracefulShutdown } from '@renderflow/common';
import { createLogger, toShutdownLogger } from '@renderflow/observability';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { configureAuthLogger } from './auth/auth.service';
import { configureExceptionLogger } from './common/all-exceptions.filter';
import { OPENAPI_JSON_PATH, setupOpenApi } from './common/openapi';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { AdminService } from './admin/admin.service';
import { assertCorsIsExplicit, corsOrigins, loadEnv } from './config/env';
import { assertBillingIsSafe } from './credits/billing';
import { assertEmailTransportIsSafe } from './email/email';
import { loadAuthConfig } from './auth/auth.config';
import { createNestLoggerAdapter } from './logger/nest-logger';
import { mountBullBoard } from './metrics/bull-board';

/** Routes served at the root, not under /api/v1 (orchestrator + Prometheus). */
const UNVERSIONED_ROUTES = [
  { path: 'health/live', method: RequestMethod.GET },
  { path: 'health/ready', method: RequestMethod.GET },
  { path: 'metrics', method: RequestMethod.GET },
  // The OpenAPI document describes the API as a whole, so it sits outside the
  // version prefix alongside the probes rather than at /api/v1/docs-json.
  { path: OPENAPI_JSON_PATH, method: RequestMethod.GET },
];

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  assertCorsIsExplicit(env);
  // Refuse to boot into production with a transport that writes one-shot reset
  // tokens to the log stream.
  assertEmailTransportIsSafe({ nodeEnv: env.NODE_ENV, provider: env.EMAIL_PROVIDER });
  // And refuse to ship a top-up button that mints credits without a payment.
  assertBillingIsSafe({ nodeEnv: env.NODE_ENV, provider: env.BILLING_PROVIDER });
  // Validates secret strength and TTL formats before the server accepts traffic.
  const authConfig = loadAuthConfig(process.env);

  const logger = createLogger({ service: 'api', level: env.LOG_LEVEL });
  configureExceptionLogger(logger);
  configureAuthLogger(logger);

  const shutdown = createGracefulShutdown({ name: 'api', logger: toShutdownLogger(logger) });
  shutdown.install();

  const app = await NestFactory.create(AppModule, {
    logger: createNestLoggerAdapter(logger),
  });

  app.setGlobalPrefix('api/v1', { exclude: UNVERSIONED_ROUTES });

  // Trust proxy controls how Express resolves the client IP from X-Forwarded-For.
  // `false` (default) means the socket address is the client — safe for a
  // directly reachable server. Behind Railway / Vercel / Cloudflare set the
  // number of trusted hops (e.g. "1") or the proxy CIDR; never use `true` on an
  // internet-facing host as it lets any caller spoof their IP and bypass rate
  // limiting.
  const trustProxy = env.TRUST_PROXY;
  if (trustProxy !== 'false') {
    // NestJS wraps Express; `getHttpAdapter().getInstance()` is the raw Express app.
    const expressApp = app.getHttpAdapter().getInstance() as {
      set(key: string, value: unknown): void;
    };
    // A numeric string means "trust N hops"; anything else is passed as-is
    // (CIDR, hostname, etc.).
    const parsed = Number(trustProxy);
    expressApp.set('trust proxy', Number.isFinite(parsed) ? parsed : trustProxy);
  }

  // Security headers for every response (PROJECT.md Phase 10). CSP is disabled
  // because the only HTML this process serves is Swagger UI and Bull Board, both
  // of which use inline assets; the API itself returns JSON. Everything else
  // helmet sets - nosniff, frameguard, HSTS, referrer policy - applies.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  // Required for the httpOnly auth cookies to be readable by AuthGuard.
  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigins(env),
    // Required for cookies; browsers reject credentialed requests with a wildcard.
    credentials: true,
  });

  // Built before listen so the document reflects the fully-wired route table.
  setupOpenApi(app, { mountUi: env.NODE_ENV !== 'production' });

  // Bull Board is mounted AFTER cookieParser (it reads the session cookie) and
  // before listen. Its router bypasses Nest guards, so `mountBullBoard` carries
  // its own admin check - see the comment in that file.
  if (env.BULL_BOARD_ENABLED) {
    const admin = app.get(AdminService);
    const board = await mountBullBoard(
      app,
      authConfig,
      {
        record: (access) => admin.recordQueueBoardAccess(access),
      },
      undefined,
      process.env,
    );
    shutdown.registerDrain('bull-board', () => board.close());
  }

  await app.listen(env.API_PORT);

  // Registered after listen() so the drain cannot run before there is a server
  // to close. LIFO order means HTTP stops accepting before anything else drains.
  shutdown.registerDrain('http-server', async () => {
    await app.close();
  });

  logger.info(
    { app: 'api', port: env.API_PORT, env: env.NODE_ENV, pid: process.pid },
    'api listening',
  );
}

bootstrap().catch((error: unknown) => {
  // Nothing is listening yet, so there is no logger; use stderr directly.
  process.stderr.write(`[api] failed to start: ${String(error)}\n`);
  process.exit(1);
});
