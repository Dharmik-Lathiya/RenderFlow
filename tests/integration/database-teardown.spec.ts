import { getDb, peekDbHandle } from '@renderflow/db';

import { setupTestDatabase, teardownTestDatabase } from './helpers/test-database';

/**
 * The integration harness opens a real `pg.Pool` per database handle. A Jest
 * worker will not exit while that pool is alive, so this is a teardown
 * contract, not a convenience: the warning masks genuine leaks in other suites.
 */
describe('integration database teardown', () => {
  it('ends the pool owned by the drizzle handle', async () => {
    const db = await setupTestDatabase();
    const pool = db.$client;

    try {
      // Direct services use `getDb()` rather than the harness's handle. That
      // pool is a second source of worker leaks if teardown forgets it.
      getDb();
      expect(peekDbHandle()).not.toBeNull();
      expect(pool.ended).toBe(false);

      await teardownTestDatabase(db);

      expect(pool.ended).toBe(true);
      expect(peekDbHandle()).toBeNull();
    } finally {
      // If the assertion fails, do not turn one failing test into an open handle.
      if (!pool.ended) {
        await pool.end();
      }
    }
  });
});
