import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ValidationFailedError } from '@renderflow/common';
import type { Response } from 'express';

import { CurrentUser, type AuthenticatedUser } from '../auth/auth.guard';
import type { Env } from '../config/env';
import { RATE_LIMIT_RULES, RateLimitByUser } from '../ratelimit/rate-limit.guard';
import { JobsService, generateSchema } from './jobs.service';

const uuidParam = new ParseUUIDPipe({ version: '4' });

@ApiTags('jobs')
@Controller()
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // Bounds a retry loop before it can reserve credits in a loop. Keyed on the
  // authenticated user, which is why this guard runs after AuthGuard.
  @RateLimitByUser(RATE_LIMIT_RULES.GENERATE_USER)
  @Post('posts/:postId/generate')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Create a generation job; reserves credits in the same transaction',
  })
  async generate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', uuidParam) postId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationFailedError(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            issue.path.length > 0 ? issue.path.join('.') : '(body)',
            issue.message,
          ]),
        ),
      );
    }

    // 202 rather than 201: the work has not happened yet, and nothing has been
    // created synchronously that the caller could wait for.
    return this.jobs.generate(user.id, postId, parsed.data, idempotencyKey);
  }

  @RateLimitByUser(RATE_LIMIT_RULES.GENERATE_USER)
  @Post('jobs/:jobId/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel an unfinished job; refunds its reservation exactly once',
  })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('jobId', uuidParam) jobId: string) {
    return this.jobs.cancel(user.id, jobId);
  }

  @Get('jobs/:jobId')
  @ApiOperation({ summary: 'Job status and completed stages' })
  get(@CurrentUser() user: AuthenticatedUser, @Param('jobId', uuidParam) jobId: string) {
    return this.jobs.get(user.id, jobId);
  }

  /**
   * Live progress.
   *
   * Polls the durable record (`job_checkpoints`) rather than subscribing to an
   * in-process bus, so it survives an API restart and works across instances:
   * the checkpoints are the truth, and a client that reconnects gets the full
   * history rather than only what it happened to be connected for.
   */
  @Get('jobs/:jobId/events')
  @ApiOperation({ summary: 'Server-sent progress events for a job' })
  async events(
    @CurrentUser() user: AuthenticatedUser,
    @Param('jobId', uuidParam) jobId: string,
    @Res() response: Response,
  ): Promise<void> {
    // Authorise BEFORE writing any bytes, so a caller who may not see the job
    // gets a normal 403 rather than a 200 stream of errors.
    await this.jobs.progress(user.id, jobId);

    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const pollMs = this.config.get('SSE_POLL_MS', { infer: true });
    const maxMs = this.config.get('SSE_MAX_MS', { infer: true });
    const deadline = Date.now() + maxMs;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const stop = (): void => {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    // `writableEnded` stays false when the peer aborts. Without `close`, a
    // navigated-away tab leaves this loop querying Postgres until the deadline.
    response.once('close', stop);

    const send = (event: string, data: unknown): void => {
      if (stopped || response.writableEnded || response.destroyed) {
        return;
      }
      response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let lastFingerprint = '';

    const tick = async (): Promise<void> => {
      timer = null;

      if (stopped || response.writableEnded || response.destroyed) {
        stop();
        return;
      }

      // A transport deadline is NOT job completion. `done` is reserved for a
      // settled job, so a browser receiving `stream-end` keeps watching.
      if (Date.now() > deadline) {
        send('stream-end', { reason: 'timeout' });
        response.end();
        stop();
        return;
      }

      try {
        const view = await this.jobs.progress(user.id, jobId);
        if (stopped || response.destroyed) {
          stop();
          return;
        }

        // Only emit on change: a stream of identical events would be noise, and
        // an idle client should not be paying for a JSON payload every tick.
        const fingerprint = `${view.status}:${view.stage}:${view.completedStages.join(',')}`;

        if (fingerprint !== lastFingerprint) {
          lastFingerprint = fingerprint;
          send('progress', view);
        }

        const settled = await this.jobs.isSettled(user.id, jobId);
        if (stopped || response.destroyed) {
          stop();
          return;
        }

        if (settled) {
          send('done', { status: view.status });
          response.end();
          stop();
          return;
        }
      } catch (error) {
        send('error', { message: error instanceof Error ? error.message : 'unknown' });
        response.end();
        stop();
        return;
      }

      timer = setTimeout(() => void tick(), pollMs);
      timer.unref();
    };

    await tick();
  }
}
