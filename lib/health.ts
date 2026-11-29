/**
 * Helpers for the portal's /api/health route.
 *
 * The API's /health carries no filesystem paths, but versions before
 * the per-file report included the directory the parquet files were
 * read from. A public portal relaying such a body would publish the
 * host's directory layout, so stripPathFields removes every key that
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
