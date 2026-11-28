import { generateIntentKey } from './idempotency';

describe('generateIntentKey', () => {
  it('keeps retries of one intent on the same key', () => {
    expect(generateIntentKey('p1', 'POSTER', 'nonce')).toBe(
      generateIntentKey('p1', 'POSTER', 'nonce'),
    );
  });

  it('separates different posts, outputs and attempts', () => {
    const key = generateIntentKey('p1', 'POSTER', 'nonce');

    expect(generateIntentKey('p2', 'POSTER', 'nonce')).not.toBe(key);
    expect(generateIntentKey('p1', 'CAPTION', 'nonce')).not.toBe(key);
    expect(generateIntentKey('p1', 'POSTER', 'other')).not.toBe(key);
  });
});
