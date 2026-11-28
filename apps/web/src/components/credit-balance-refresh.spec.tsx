import { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { useJobProgress } from '../app/posts/[postId]/job-progress';
import { Providers } from '../lib/providers';
import { stubApi } from '../test/harness';

import { Shell } from './shell';

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

type Listener = (event: Event) => void;

/** Only the terminal frame matters here; no network or real EventSource. */
class StubEventSource {
  static current: StubEventSource | null = null;

  private readonly listeners = new Map<string, Set<Listener>>();

  constructor() {
    StubEventSource.current = this;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (typeof listener !== 'function') {
      return;
    }
    const forType = this.listeners.get(type) ?? new Set<Listener>();
    forType.add(listener);
    this.listeners.set(type, forType);
  }

  close(): void {
    StubEventSource.current = null;
  }

  emit(type: string, data: string): void {
    const event = Object.assign(new Event(type), { data });
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function Watcher({ jobId }: { jobId: string | null }): ReactNode {
  const progress = useJobProgress(jobId);
  return <span data-testid="job-status">{progress.job?.status ?? 'waiting'}</span>;
}

/**
 * Reservation happens in the API response; capture happens in the worker.
 * The shell reads `['me']` while the festival studio reads `['credits']`, and a
 * user who stays on the page must see both transitions without a reload.
 */
describe('credit balance refresh during generation', () => {
  const originalEventSource = globalThis.EventSource;

  afterEach(() => {
    globalThis.EventSource = originalEventSource;
    StubEventSource.current = null;
  });

  it('shows reserve then settlement without a page reload', async () => {
    globalThis.EventSource = StubEventSource as unknown as typeof EventSource;

    const wallets = [
      { available: 50, reserved: 0 },
      { available: 20, reserved: 30 },
      { available: 20, reserved: 0 },
    ];
    let meCalls = 0;
    const { client } = stubApi({
      'GET /auth/me': () => {
        const wallet = wallets[Math.min(meCalls, wallets.length - 1)];
        meCalls += 1;
        return {
          body: {
            user: { id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace', role: 'OWNER' },
            // The stub is sequential; falling back to the last wallet keeps the
            // response valid if React refetches once more than expected.
            wallet: wallet ?? wallets[2] ?? { available: 20, reserved: 0 },
          },
        };
      },
      'GET /workspaces': { body: [] },
      'GET /notifications/unread-count': { body: { count: 0 } },
    });

    // The same injected instances must survive `rerender`: a new QueryClient
    // would discard the cached wallet and this would not model a live page.
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0, staleTime: 0 },
        mutations: { retry: false },
      },
    });
    const tree = (jobId: string | null): ReactNode => (
      <Providers client={client} queryClient={queryClient}>
        <Shell>
          <Watcher jobId={jobId} />
        </Shell>
      </Providers>
    );

    const view = render(tree(null));

    // Before generation: the query is active and populated, so a later
    // invalidate has something to refetch.
    expect(await screen.findByText('50 credits')).toBeInTheDocument();
    expect(screen.getByText('0 reserved by running work')).toBeInTheDocument();

    // The API reserved credits and handed back a job id. Starting to watch the
    // job must refresh both wallet queries without a page reload.
    view.rerender(tree('j1'));
    expect(await screen.findByText('30 reserved by running work')).toBeInTheDocument();

    act(() => {
      StubEventSource.current?.emit(
        'progress',
        JSON.stringify({
          id: 'j1',
          postId: 'p1',
          kind: 'CAPTION',
          status: 'COMPLETED',
          stage: 'PLAN',
          creditsReserved: 30,
          refunded: false,
          captured: true,
          error: null,
          completedStages: ['PLAN'],
          createdAt: '2026-11-28T00:00:00.000Z',
          finishedAt: '2026-11-28T00:01:00.000Z',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('0 reserved by running work')).toBeInTheDocument();
    });
    expect(screen.getByText('20 credits')).toBeInTheDocument();
    expect(screen.getByTestId('job-status')).toHaveTextContent('COMPLETED');

    queryClient.clear();
    view.unmount();
  });
});
