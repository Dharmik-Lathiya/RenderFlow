import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';

import type { AuthenticatedUser } from '../auth/auth.guard';
import type { Env } from '../config/env';

import { JobsController } from './jobs.controller';
import type { JobView, JobsService } from './jobs.service';

const USER: AuthenticatedUser = { id: 'u1', role: 'MEMBER' };
const JOB_ID = '00000000-0000-4000-8000-000000000001';

function view(status: string): JobView {
  return {
    id: JOB_ID,
    postId: '00000000-0000-4000-8000-000000000002',
    kind: 'REEL',
    status,
    stage: 'IMAGE',
    creditsReserved: 30,
    refunded: false,
    captured: false,
    error: null,
    completedStages: ['PLAN', 'SCRIPT'],
    createdAt: '2026-11-28T00:00:00.000Z',
    finishedAt: null,
  };
}

function config(overrides: Partial<Env> = {}): ConfigService<Env, true> {
  return new ConfigService<Env, true>({
    SSE_POLL_MS: 50,
    SSE_MAX_MS: 100,
    ...overrides,
  });
}

interface FakeResponse {
  readonly chunks: string[];
  readonly writeHead: jest.Mock;
  readonly write: jest.Mock;
  readonly end: jest.Mock;
  writableEnded: boolean;
  destroyed: boolean;
  close(): void;
  asResponse(): Response;
}

function fakeResponse(): FakeResponse {
  const chunks: string[] = [];
  const closeListeners: Array<() => void> = [];

  const response: FakeResponse = {
    chunks,
    writeHead: jest.fn(),
    write: jest.fn((chunk: string) => {
      chunks.push(chunk);
      return true;
    }),
    end: jest.fn(),
    writableEnded: false,
    destroyed: false,
    close(): void {
      this.destroyed = true;
      for (const listener of closeListeners) {
        listener();
      }
    },
    asResponse(): Response {
      return this as unknown as Response;
    },
  };

  // Express' `once` is typed for known events; the fake only needs `close`.
  Object.assign(response, {
    once: jest.fn((event: string, listener: () => void) => {
      if (event === 'close') {
        closeListeners.push(listener);
      }
    }),
  });

  return response;
}

describe('JobsController events', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends stream-end, not done, when an unfinished job hits the deadline', async () => {
    jest.useFakeTimers();
    const jobs = {
      progress: jest.fn().mockResolvedValue(view('PROCESSING')),
      isSettled: jest.fn().mockResolvedValue(false),
    };
    const response = fakeResponse();
    const controller = new JobsController(jobs as unknown as JobsService, config());

    await controller.events(USER, JOB_ID, response.asResponse());
    await jest.advanceTimersByTimeAsync(200);

    const body = response.chunks.join('');
    expect(body).toContain('event: progress');
    expect(body).toContain('event: stream-end');
    expect(body).toContain('"reason":"timeout"');
    expect(body).not.toContain('event: done');
    expect(response.end).toHaveBeenCalledTimes(1);
  });

  it('sends done only after the job is settled', async () => {
    jest.useFakeTimers();
    const jobs = {
      progress: jest
        .fn()
        .mockResolvedValueOnce(view('PROCESSING')) // authorisation read
        .mockResolvedValueOnce(view('PROCESSING')) // first tick
        .mockResolvedValue(view('COMPLETED')),
      isSettled: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    };
    const response = fakeResponse();
    const controller = new JobsController(jobs as unknown as JobsService, config());

    await controller.events(USER, JOB_ID, response.asResponse());
    await jest.advanceTimersByTimeAsync(200);

    const body = response.chunks.join('');
    expect(body).toContain('event: done');
    expect(body).toContain('"status":"COMPLETED"');
    expect(body).not.toContain('event: stream-end');
  });

  it('stops polling as soon as the peer disconnects', async () => {
    jest.useFakeTimers();
    const jobs = {
      progress: jest.fn().mockResolvedValue(view('PROCESSING')),
      isSettled: jest.fn().mockResolvedValue(false),
    };
    const response = fakeResponse();
    const controller = new JobsController(jobs as unknown as JobsService, config());
    await controller.events(USER, JOB_ID, response.asResponse());

    // Auth read + first tick. The timer for the next tick is now pending.
    expect(jobs.progress).toHaveBeenCalledTimes(2);
    response.close();
    await jest.advanceTimersByTimeAsync(500);

    expect(jobs.progress).toHaveBeenCalledTimes(2);
    expect(jobs.isSettled).toHaveBeenCalledTimes(1);
    expect(response.chunks.join('')).not.toContain('event: stream-end');
  });
});
