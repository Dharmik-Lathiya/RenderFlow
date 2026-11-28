import { LIVE_ACTIVE_POLL_MS, LIVE_IDLE_POLL_MS, pollWhileChanging } from './live-status';

const TERMINAL = new Set(['PUBLISHED', 'FAILED']);
const ACTIVE = new Set(['PUBLISHING']);

const row = (status: string): { status: string } => ({ status });

describe('pollWhileChanging', () => {
  it('does not poll before data arrives or when there are no rows', () => {
    expect(pollWhileChanging(undefined, TERMINAL, ACTIVE)).toBe(false);
    expect(pollWhileChanging([], TERMINAL, ACTIVE)).toBe(false);
  });

  it('stops once every row is terminal', () => {
    expect(pollWhileChanging([row('PUBLISHED'), row('FAILED')], TERMINAL, ACTIVE)).toBe(false);
  });

  it('polls quickly while a worker owns a row', () => {
    expect(pollWhileChanging([row('SCHEDULED'), row('PUBLISHING')], TERMINAL, ACTIVE)).toBe(
      LIVE_ACTIVE_POLL_MS,
    );
  });

  it('polls slowly while rows are only waiting for their due time', () => {
    expect(pollWhileChanging([row('SCHEDULED')], TERMINAL, ACTIVE)).toBe(LIVE_IDLE_POLL_MS);
  });
});
