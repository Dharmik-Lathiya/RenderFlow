/**
 * Generation idempotency keys belong to one intent, not to one user.
 *
 * The API enforces one job per (user, key). A key derived only from a random
 * nonce is fine for double-clicks but lets a second, legitimate generation on
 * the same post collide with the first if the nonce is reused. Binding the key
 * to the post and the requested output makes two different intents two
 * different jobs while a retry of the same intent stays a replay.
 */
export function generateIntentKey(postId: string, type: string, nonce: string): string {
  return `${postId}:${type}:${nonce}`;
}
