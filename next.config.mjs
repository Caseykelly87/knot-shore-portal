/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The app uses no next/image. With the optimizer off, /_next/image has
  // nothing to optimize, which keeps the image-optimization advisories in
  // audit-allowlist.json out of reach.
  images: { unoptimized: true },
  experimental: {
    // Externalize: pino-pretty ships a worker-thread transport that webpack rewriting
    // breaks, and prom-client relies on a singleton Registry whose module identity
    // gets duplicated under Next's per-route bundle splitting (which causes metrics
    // to be registered against two separate Registry instances). Keep both at the
    // Node module level rather than letting webpack bundle them.
    serverComponentsExternalPackages: ["pino", "pino-pretty", "prom-client"],
  },
};

export default nextConfig;
