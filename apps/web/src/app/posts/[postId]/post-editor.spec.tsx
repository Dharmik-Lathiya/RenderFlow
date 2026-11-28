import { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';

import { Providers } from '../../../lib/providers';
import { stubApi, type StubRequest } from '../../../test/harness';

import { PostEditor } from './post-editor';

const POST_ID = '00000000-0000-4000-8000-000000000001';

function publish(status: string): Record<string, unknown> {
  return {
    id: 'pub1',
    postId: POST_ID,
    socialAccountId: 'acc1',
    platform: 'X',
    status,
    scheduledFor: '2026-11-28T12:00:00.000Z',
    externalPostId: null,
    externalUrl: null,
    error: null,
  };
}

function renderEditor(publishes: (request: StubRequest) => { body: unknown }): {
  calls: { method: string; url: string; body: unknown }[];
  unmount: () => void;
} {
  const { client, calls } = stubApi({
    'GET /workspaces': {
      body: [{ id: 'w1', name: 'Studio', role: 'OWNER' }],
    },
    'GET /posts/{postId}': {
      body: {
        id: POST_ID,
        campaignId: 'c1',
        brandId: 'b1',
        type: 'POSTER',
        caption: 'Launch day',
        hashtags: '#launch',
        status: 'SCHEDULED',
        scheduledAt: '2026-11-28T12:00:00.000Z',
        version: 1,
      },
    },
    'GET /posts/{postId}/publishes': publishes,
    'GET /posts/{postId}/assets': { body: [] },
    'GET /social-accounts': { body: [] },
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  });

  const ui: ReactElement = (
    <Providers client={client} queryClient={queryClient}>
      <PostEditor postId={POST_ID} />
    </Providers>
  );
  const view = render(ui);
  return {
    calls,
    unmount: () => {
      queryClient.clear();
      view.unmount();
    },
  };
}

/**
 * Scheduling is a request; publishing is a worker job. The history badge must
 * follow the worker, not freeze at whatever status the request returned.
 */
describe('PostEditor publish history', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows worker transitions and stops polling once the job is terminal', async () => {
    let publishCalls = 0;
    const view = renderEditor(() => {
      publishCalls += 1;
      return { body: [publish(publishCalls === 1 ? 'QUEUED' : 'PUBLISHED')] };
    });

    expect(await screen.findByText('QUEUED')).toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5_000);
    });
    expect(await screen.findByText('PUBLISHED')).toBeInTheDocument();

    const settledCalls = publishCalls;
    expect(settledCalls).toBeGreaterThan(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(publishCalls).toBe(settledCalls);

    view.unmount();
  });

  it('polls slowly while a job is only scheduled', async () => {
    let publishCalls = 0;
    const view = renderEditor(() => {
      publishCalls += 1;
      return { body: [publish('SCHEDULED')] };
    });

    // The post header is also SCHEDULED, so assert on the publish row's badge
    // rather than a text query that would match both.
    expect((await screen.findAllByText('SCHEDULED')).length).toBeGreaterThan(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5_000);
    });
    expect(publishCalls).toBe(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(25_000);
    });
    await waitFor(() => {
      expect(publishCalls).toBe(2);
    });

    view.unmount();
  });
});
