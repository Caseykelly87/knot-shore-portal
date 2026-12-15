import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * True when the Authorization header is `Bearer <secret>`. Both sides are
 * hashed first, so timingSafeEqual compares equal lengths and the time
 * taken does not depend on how much of the token matches.
 */
export function isBearerAuthorized(header: string | null, secret: string): boolean {
  const match = header?.match(/^Bearer (.+)$/);
  if (!match) return false;
  return timingSafeEqual(digest(match[1]), digest(secret));
}
