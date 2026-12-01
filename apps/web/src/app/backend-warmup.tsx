'use client';

import { useEffect } from 'react';

import { useApi } from '../lib/providers';

/**
 * Pings the API as soon as the landing page mounts.
 *
 * RenderFlow's demo/staging backend can be cold; waking it on first paint makes
 * the next auth action (login/register) hit a warm process instead of paying the
 * cold-start latency. The request is best-effort and intentionally silent: a
 * failed warmup must never block or degrade the public landing page.
 */
export function BackendWarmup() {
  const api = useApi();

  useEffect(() => {
    void api.transport.health.live().catch(() => undefined);
  }, [api]);

  return null;
}
