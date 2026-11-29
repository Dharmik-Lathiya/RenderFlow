import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import type { Job } from '@renderflow/api-client';

import { stubResponse } from '../../../../test/setup';

import {
  JobProgressView,
  STREAM_ERROR_NOTICE,
  useJobProgress,
  type JobProgress,
} from './job-progress';

/**
 * The progress view.
 *
 * A festival job runs PLAN -> SCRIPT -> IMAGE and, when it includes a reel,
 * RENDER. It never runs VOICE. Showing the default five-stage list made the bar
 * stop at 60% on a finished poster and implied a stage had been skipped.
 */

function progress(
  kind: string,
  stage: string,
  completedStages: string[],
  overrides: Partial<Job> = {},
): JobProgress {
  const job: Job = {
    id: 'j1',
    postId: 'p1',
    kind,
    status: 'PROCESSING',
    stage,
    creditsReserved: 6,
    refunded: false,
    captured: false,
    error: null,
    completedStages,
    createdAt: '2026-11-01T00:00:00.000Z',
    finishedAt: null,
    ...overrides,
  };

  return { job, stage, completed: completedStages, connecting: false, streamError: null };
}

type Listener = (event: Event) => void;

/** A controllable EventSource: jsdom has none, and a real one would be a network test. */
class StubEventSource {
  static instances: StubEventSource[] = [];

  readonly listeners = new Map<string, Set<Listener>>();
  readonly close = jest.fn(() => {
    this.closed = true;
  });
  closed = false;

  constructor(
    readonly url: string,
    readonly options?: EventSourceInit,
  ) {
    StubEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (typeof listener !== 'function') {
      return;
    }
    const forType = this.listeners.get(type) ?? new Set<Listener>();
    forType.add(listener);
    this.listeners.set(type, forType);
  }

  emit(type: string, data?: string): void {
    const event = Object.assign(new Event(type), data === undefined ? {} : { data });
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function onlySource(): StubEventSource {
  const source = StubEventSource.instances[0];
  if (source === undefined) {
    throw new Error('expected one EventSource');
  }
  return source;
}

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: 'j1',
    postId: 'p1',
    kind: 'CAPTION',
    status: 'PROCESSING',
    stage: 'PLAN',
    creditsReserved: 6,
    refunded: false,
    captured: false,
    error: null,
    completedStages: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    finishedAt: null,
    ...overrides,
  };
}

describe('JobProgressView', () => {
  it('shows only the stages a festival poster will run', () => {
    render(<JobProgressView progress={progress('FESTIVAL_IMAGE', 'SCRIPT', ['PLAN'])} />);

    expect(screen.getByText('plan')).toBeInTheDocument();
    expect(screen.getByText('script')).toBeInTheDocument();
    expect(screen.getByText('image')).toBeInTheDocument();
    expect(screen.queryByText('voice')).not.toBeInTheDocument();
    expect(screen.queryByText('render')).not.toBeInTheDocument();

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');
  });

  it('adds RENDER but still omits VOICE for a festival reel', () => {
    render(<JobProgressView progress={progress('FESTIVAL_REEL', 'IMAGE', ['PLAN', 'SCRIPT'])} />);

    expect(screen.getByText('render')).toBeInTheDocument();
    expect(screen.queryByText('voice')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '4');
  });

  it('keeps the five-stage pipeline for an ordinary reel', () => {
    render(<JobProgressView progress={progress('REEL', 'VOICE', ['PLAN', 'SCRIPT', 'IMAGE'])} />);

    expect(screen.getByText('voice')).toBeInTheDocument();
    expect(screen.getByText('render')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '5');
  });

  it('treats CANCELLED as terminal in the view, not just in the hook', () => {
    const cancelled = progress('CAPTION', 'PLAN', [], { status: 'CANCELLED' });

    render(<JobProgressView progress={cancelled} onCancel={jest.fn()} />);

    expect(screen.getByText('CANCELLED')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    expect(screen.getByText('Generation cancelled')).toBeInTheDocument();
    expect(screen.queryByText(/running,/)).not.toBeInTheDocument();
  });

  it('announces a server-stream failure without echoing its details', () => {
    const failed = progress('CAPTION', 'PLAN', [], { status: 'PROCESSING' });

    render(
      <JobProgressView
        progress={{ ...failed, streamError: STREAM_ERROR_NOTICE }}
        onCancel={jest.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(STREAM_ERROR_NOTICE);
    expect(screen.queryByText(/database/i)).not.toBeInTheDocument();
  });
});

describe('useJobProgress lifecycle', () => {
  const originalEventSource = globalThis.EventSource;
  const originalFetch = globalThis.fetch;
  let fetchMock: jest.Mock;
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.useFakeTimers();
    StubEventSource.instances = [];
    globalThis.EventSource = StubEventSource as unknown as typeof EventSource;
    fetchMock = jest.fn(() => Promise.resolve(stubResponse(200, job())));
    globalThis.fetch = fetchMock;
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0, staleTime: 0 },
        mutations: { retry: false },
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    globalThis.EventSource = originalEventSource;
    globalThis.fetch = originalFetch;
    queryClient.clear();
  });

  const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  async function startFallbackPoll(): Promise<{
    source: StubEventSource;
    unmount: () => void;
  }> {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();
    act(() => {
      source.emit('error');
    });
    await act(async () => {
      // One poll tick. Fake timers keep this deterministic; no wall-clock wait.
      jest.advanceTimersByTime(2_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    return { source, unmount: hook.unmount };
  }

  it('stops the fallback poll when the stream reconnects', async () => {
    const { source, unmount } = await startFallbackPoll();

    act(() => {
      source.emit('open');
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // A later drop must be able to start the backstop again. Stopping it on
    // `open` may not turn a flaky connection into a permanent single source.
    act(() => {
      source.emit('error');
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    unmount();
  });

  it('stops the fallback poll when a valid checkpoint arrives', async () => {
    const { source, unmount } = await startFallbackPoll();

    act(() => {
      source.emit('progress', JSON.stringify(job({ status: 'PROCESSING' })));
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('surfaces a server error frame without echoing its internals', async () => {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();

    act(() => {
      source.emit('error', JSON.stringify({ message: 'database password leaked' }));
    });

    expect(hook.result.current.streamError).toBe(STREAM_ERROR_NOTICE);
    expect(hook.result.current.streamError).not.toContain('password');

    // The frame also preserves the existing fallback behavior.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      source.emit('progress', JSON.stringify(job({ status: 'PROCESSING' })));
    });
    expect(hook.result.current.streamError).toBeNull();

    hook.unmount();
  });

  it('does not report a native transport error as a server failure', () => {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });

    act(() => {
      onlySource().emit('error');
    });

    expect(hook.result.current.streamError).toBeNull();
    hook.unmount();
  });

  it('refreshes both wallet queries when a reserved job starts being watched', () => {
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['me'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['credits'] });
    hook.unmount();
  });

  it('refreshes both wallet queries when the job settles', () => {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();
    // Spy after mount so the reserve-time refresh is not part of this assertion.
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

    act(() => {
      source.emit('progress', JSON.stringify(job({ status: 'COMPLETED' })));
    });

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['me'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['credits'] });
    hook.unmount();
  });

  it('does not refresh balances for a nonterminal checkpoint', () => {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

    act(() => {
      source.emit('progress', JSON.stringify(job({ status: 'PROCESSING' })));
    });

    expect(invalidate).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('stops the fallback poll when a terminal checkpoint arrives', async () => {
    const { result } = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();
    act(() => {
      source.emit('error');
    });
    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      source.emit(
        'progress',
        JSON.stringify(job({ status: 'COMPLETED', completedStages: ['PLAN'] })),
      );
    });

    expect(result.current.job?.status).toBe('COMPLETED');
    expect(source.close).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops polling and closes the stream when the server sends done', async () => {
    const { source } = await startFallbackPoll();

    act(() => {
      source.emit('done', JSON.stringify({ status: 'COMPLETED' }));
    });

    expect(source.close).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps watching when the server ends the stream for its timeout', async () => {
    const { source } = await startFallbackPoll();

    act(() => {
      source.emit('stream-end', JSON.stringify({ reason: 'timeout' }));
    });

    expect(source.close).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('starts polling on a timeout even when no earlier error started it', async () => {
    const hook = renderHook(() => useJobProgress('j1'), { wrapper });
    const source = onlySource();

    act(() => {
      source.emit('stream-end', JSON.stringify({ reason: 'timeout' }));
    });
    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(source.closed).toBe(false);
    hook.unmount();
  });

  it('does not treat an ambiguous done frame as a terminal job', async () => {
    const { source } = await startFallbackPoll();

    act(() => {
      source.emit('done', JSON.stringify({ reason: 'client-closed' }));
    });

    expect(source.close).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('clears an active poll and closes the stream when the hook unmounts', async () => {
    const { source, unmount } = await startFallbackPoll();
    expect(source.closed).toBe(false);

    unmount();

    expect(source.close).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(6_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ignores an unparseable progress frame instead of casting it into job state', () => {
    const { result } = renderHook(() => useJobProgress('j1'), { wrapper });

    act(() => {
      onlySource().emit('progress', JSON.stringify({ not: 'a job' }));
    });

    expect(result.current.job).toBeNull();
  });

  it('drops the old checkpoints when regeneration returns a new job id', () => {
    const { result, rerender } = renderHook(({ id }) => useJobProgress(id), {
      initialProps: { id: 'j1' },
      wrapper,
    });

    act(() => {
      onlySource().emit(
        'progress',
        JSON.stringify(job({ id: 'j1', completedStages: ['PLAN', 'SCRIPT'] })),
      );
    });
    expect(result.current.completed).toEqual(['PLAN', 'SCRIPT']);

    rerender({ id: 'j2' });

    expect(result.current.job).toBeNull();
    expect(result.current.completed).toEqual([]);
    expect(StubEventSource.instances).toHaveLength(2);
    expect(StubEventSource.instances[1]?.url).toContain('j2');

    act(() => {
      StubEventSource.instances[1]?.emit(
        'progress',
        JSON.stringify(job({ id: 'j2', completedStages: ['PLAN'] })),
      );
    });
    expect(result.current.completed).toEqual(['PLAN']);
  });
});
