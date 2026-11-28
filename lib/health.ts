/**
 * Helpers for the portal's /api/health route.
 *
 * The upstream API's health body includes the directory it reads its
 * parquet files from. That is useful on the API's own host and
 * meaningless, or worse, a leak of the host's directory layout, once it
 * is relayed by a public portal. stripPathFields removes every key that
 * ends in `_path`, at any depth, and leaves the rest of the body as is.
 */

export function stripPathFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripPathFields);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (key.endsWith("_path")) continue;
      out[key] = stripPathFields(inner);
    }
    return out;
  }
  return value;
}
