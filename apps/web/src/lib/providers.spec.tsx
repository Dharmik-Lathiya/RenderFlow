import { useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';

import { createQueryClient, useApi, Providers } from './providers';
import { createTestQueryClient, renderWithProviders, stubApi } from '../test/harness';

/**
 * Production QueryClient defaults live in `createQueryClient`, which `Providers`
 * uses. The test has to exercise that factory's policy rather than a look-alike
 * QueryClient built in the spec.
 */
function FailingBalanceQuery() {
  const api = useApi();
  const query = useQuery({
    queryKey: ['credits'],
    queryFn: () => api.credits.balance(),
  });

  return <span>{query.isError ? 'failed' : 'loading'}</span>;
}

function LiveBalanceQuery() {
  const api = useApi();
  const query = useQuery({
    queryKey: ['credits'],
    queryFn: () => api.credits.balance(),
  });

  return <span>{query.data?.wallet.available ?? 'loading'}</span>;
}

describe('QueryClient defaults', () => {
  it('shares cache timing and focus behavior with production', () => {
    const production = createQueryClient().getDefaultOptions();
    const harness = createTestQueryClient().getDefaultOptions();

    expect(harness.queries?.staleTime).toBe(production.queries?.staleTime);
    expect(harness.queries?.staleTime).toBe(15_000);
    expect(harness.queries?.refetchOnWindowFocus).toBe(production.queries?.refetchOnWindowFocus);
    expect(harness.queries?.refetchOnWindowFocus).toBe(false);
  });

  it('keeps test clients deterministic without changing production retries', () => {
    const production = createQueryClient().getDefaultOptions();
    const harness = createTestQueryClient().getDefaultOptions();

    expect(harness.queries?.retry).toBe(false);
    expect(harness.queries?.gcTime).toBe(0);
    expect(harness.mutations?.retry).toBe(false);
    expect(typeof production.queries?.retry).toBe('function');
    expect(production.mutations?.retry).toBe(false);
  });

  it('does not refetch a test query on window focus', async () => {
    const { client, calls } = stubApi({
      'GET /credits': { body: { wallet: { available: 50, reserved: 0 } } },
    });

    renderWithProviders(<LiveBalanceQuery />, client);
    expect(await screen.findByText('50')).toBeInTheDocument();
    expect(calls).toHaveLength(1);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(calls).toHaveLength(1);
  });
});

describe('Providers retry policy', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not retry a 402 insufficient-credits response', async () => {
    const { client, calls } = stubApi({
      'GET /credits': {
        status: 402,
        body: { code: 'INSUFFICIENT_CREDITS', message: 'not enough credits' },
      },
    });

    render(
      <Providers client={client}>
        <FailingBalanceQuery />
      </Providers>,
    );

    await act(async () => {
      // Flush the first query and its error, all in fake time.
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(calls).toHaveLength(1);

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });

    // A 402 is a pricing decision, not a transient failure: asking twice would
    // duplicate an upsell path and still produce two failed requests.
    expect(calls).toHaveLength(1);
  });
});
