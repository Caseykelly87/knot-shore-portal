/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // The app uses no next/image. With the optimizer off, /_next/image has
  // nothing to optimize, which keeps the image-optimization advisories in
  // audit-allowlist.json out of reach.
  images: { unoptimized: true },
  // Externalize: pino-pretty ships a worker-thread transport that bundling
  // breaks, and prom-client relies on a singleton Registry whose module
  // identity would be duplicated across per-route bundles (which registers
  // metrics against separate Registry instances). Keep all three at the
  // Node module level rather than letting the bundler include them.
  serverExternalPackages: ["pino", "pino-pretty", "prom-client"],
};

export default nextConfig;
