/** @jest-environment jsdom */

import { render, waitFor } from '@testing-library/react';

import { BackendWarmup } from './backend-warmup';
import { Providers } from '../lib/providers';

describe('BackendWarmup', () => {
  it('pings backend liveness on mount', async () => {
    const live = jest.fn().mockResolvedValue({ status: 'ok' });

    render(
      <Providers
        client={
          {
            transport: { health: { live, ready: jest.fn() } },
          } as never
        }
      >
        <BackendWarmup />
      </Providers>,
    );

    await waitFor(() => {
      expect(live).toHaveBeenCalledTimes(1);
    });
  });

  it('ignores warmup failures', async () => {
    const live = jest.fn().mockRejectedValue(new Error('cold start'));

    render(
      <Providers
        client={
          {
            transport: { health: { live, ready: jest.fn() } },
          } as never
        }
      >
        <BackendWarmup />
      </Providers>,
    );

    await waitFor(() => {
      expect(live).toHaveBeenCalledTimes(1);
    });
  });
});
