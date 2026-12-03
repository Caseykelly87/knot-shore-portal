# Multi-stage build for the knot-shore-portal Next.js application.
#
# Stage 1 (deps): install all npm packages including dev dependencies.
# Stage 2 (builder): produce the Next.js standalone output bundle.
# Stage 3 (runtime): minimal Node 22 alpine image with only the runtime
# bundle and a non-root user.
#
# API_MODE is a build argument (offline by default):
#   docker build -t knot-shore-portal .
#   docker build --build-arg API_MODE=online -t knot-shore-portal:online .

FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The mode is fixed at build time. Both modes prerender the dashboard, the
# store and department indexes and drilldowns, exceptions and detection
# quality: offline from the fixtures, online from the API (from the
# fixtures, kept for five minutes, if the API cannot be reached). Online
# pages are then served from the cache, rendered again hourly and whenever
# /api/revalidate is called.
# Build the image in the mode you will run it in.
ARG API_MODE=offline
ENV API_MODE=${API_MODE}
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22-alpine
WORKDIR /app
# Repeated so the image runs in the mode it was built in; the ARG does not
# carry over from the builder stage.
ARG API_MODE=offline
ENV API_MODE=${API_MODE}
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

# Use 127.0.0.1 rather than localhost — Node may resolve "localhost" to ::1 (IPv6)
# while the server binds to 0.0.0.0 (IPv4 only), which makes the healthcheck fail
# intermittently. The orchestration repo's docker/portal.Dockerfile already does this.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD wget --quiet --tries=1 --spider http://127.0.0.1:${PORT}/api/health || exit 1

CMD ["node", "server.js"]
