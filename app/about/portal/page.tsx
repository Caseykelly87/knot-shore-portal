import Link from "next/link";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";

export const metadata = {
  title: "Portal: Knot Shore Portal",
  description:
    "Architecture overview of the portal: server-component data flow, cached pages with on-demand revalidation, URL-synced state, offline/online routing.",
};

const PORTAL_DATA_FLOW_DIAGRAM = `
graph LR
  B[Browser request] --> SC["Server component<br/>app/(dashboard)/page.tsx"]
  SC --> F[fetchDashboardData]
  F --> MODE{API_MODE?}
  MODE -->|offline| FX[import a captured response<br/>fixtures/api-snapshots]
  MODE -->|online| DC[Next data cache<br/>tag knot-shore-data]
  DC -->|miss| UP[API /summary/*]
  UP -->|error or timeout| FX
  FX --> MAP[Summary mapper]
  UP --> MAP
  DC -->|hit| MAP
  MAP --> SC
  SC --> CC[Client components<br/>charts, KPI cards]
  CC --> HTML[Streamed HTML]
  HTML --> B
`;

export default function PortalPage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / Portal
        </p>
        <p className="text-sm text-muted-foreground">
          <a
            href="https://github.com/Caseykelly87/knot-shore-portal"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            View source on GitHub →
          </a>
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Portal</h1>
        <p className="text-lg text-muted-foreground">
          The Next.js 16 application you&apos;re reading right now: a dashboard, store and
          department indexes with a drilldown for each, an exceptions triage table, and this
          documentation hub.
        </p>
        <p className="text-sm text-muted-foreground">
          For the reasoning behind the choices this layer relies on, see the{" "}
          <Link href="/about/decisions" className="underline hover:text-foreground">
            Decisions
          </Link>{" "}
          page; for the bugs and surprises that shaped it, see{" "}
          <Link href="/about/lessons" className="underline hover:text-foreground">
            Lessons
          </Link>
          .
        </p>
      </header>

      <section className="space-y-4" id="role">
        <h2 className="text-2xl font-semibold tracking-tight">Role in the platform</h2>
        <p>
          The portal is the platform&apos;s user-facing surface: the dashboard at{" "}
          <code className="bg-muted px-1 rounded">/</code>, store and department indexes with a
          drilldown each, exception triage at{" "}
          <code className="bg-muted px-1 rounded">/exceptions</code>, and this{" "}
          <code className="bg-muted px-1 rounded">/about</code> hub.
        </p>
        <p>
          The exceptions page opens with a short note, because its rows are easy to misread:
          the simulator plants known faults on purpose (a department margin of 95% or below
          zero, a missing or repeated department row, department sales that do not add up) so
          the detection rules have something to catch. The note says so, links to the
          detection-quality figures, and gives the flags per 100 store-days, so a reader does
          not take a list of flags for a chain of broken stores.
        </p>
        <p>
          The portal can run in offline mode (against API responses captured as files) or online mode
          (against an upstream API). Both modes serve the same dashboards with the same shape;
          neither is a degraded fallback. A clone-and-run demo against fixtures looks the same
          as a deployment against an API, and every data page says which one it is showing.
          The public Vercel deployment runs online mode against the API on Google Cloud Run,
          and a page that cannot reach the API is built from the fixtures and says so; see{" "}
          <Link
            href="/about/decisions#online-mode-for-the-public-deployment-with-fixtures-as-fallback"
            className="underline hover:text-foreground"
          >
            Online mode for the public deployment, with fixtures as fallback
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="who">
        <h2 className="text-2xl font-semibold tracking-tight">Who would use this and how</h2>
        <p>
          The portal is designed for a small set of operator workflows. The shape of the UI
          serves these workflows specifically rather than building features no specific user
          would ask for.
        </p>
        <ul className="list-disc list-inside space-y-2 text-sm">
          <li>
            <strong>A store manager</strong> checks yesterday&apos;s exceptions for their
            store: a focused view filtered to one store, newest first, with the
            actual-vs-expected band visible on each flag.
          </li>
          <li>
            <strong>A regional manager</strong> reviews the network-wide exception trend:
            counts by day, severity mix, which stores are over-flagging this week. The
            dashboard&apos;s KPI cards and trend chart serve this read.
          </li>
          <li>
            <strong>An analyst</strong> investigates specific anomalies via the drilldown:
            click an exception, land on the store, look at year-over-year and the department
            mix for context.
          </li>
        </ul>
        <p>
          Several features are deliberately absent: no admin dashboard, no{" "}
          <Link
            href="/about/operations#authentication"
            className="underline hover:text-foreground"
          >
            user management
          </Link>
          , no notification preferences, no{" "}
          <Link
            href="/about/operations#authorization"
            className="underline hover:text-foreground"
          >
            annotations or saved views
          </Link>
          . Those features would be right for a different audience. For this
          triage-and-analysis tool, they are intentional non-features.
        </p>
      </section>

      <section className="space-y-4" id="data-flow">
        <h2 className="text-2xl font-semibold tracking-tight">Data flow</h2>
        <MermaidDiagram source={PORTAL_DATA_FLOW_DIAGRAM} id="portal-data-flow" title="Portal data flow, from fetcher to mapper to chart components" />
        <p>
          Pages are server components. They fetch data on the server (no client-side waterfalls,
          no auth tokens in the browser, fewer JS bytes shipped). Each fetcher checks{" "}
          <code className="bg-muted px-1 rounded">API_MODE</code>. In offline mode it imports
          the API&apos;s response for that page, captured as a file, so pages prerender at
          build time. In online mode it calls the API&apos;s summary endpoints directly, one or
          two requests per page, through Next&apos;s data cache (see{" "}
          <a href="#caching" className="underline hover:text-foreground">
            Cached pages and revalidation
          </a>
          ). Either answer goes through the same mapper into the page&apos;s view model and is
          passed as props to client components, which render the charts and interactive UI.
        </p>
        <p>
          The portal computes no business figure. Every flag, threshold and severity comes
          from the ETL through the API, and the detection-quality verdict is the API&apos;s.
          Every aggregate (KPI totals, labor and margin percentages, the comparison periods,
          store and department rankings, trade-area summaries) comes from the API&apos;s{" "}
          <code className="bg-muted px-1 rounded">/summary/*</code> endpoints, which in
          database mode read the warehouse&apos;s marts. Offline mode replays those same
          responses for the frozen 2024 to 2025 window, captured by the API&apos;s own export
          script with a manifest of SHA-256s, so the demo shows the API&apos;s figures rather
          than a second computation of them. The only arithmetic left here is the proportional
          change between two periods the API reports. See{" "}
          <Link
            href="/about/decisions#offline-mode-replays-captured-api-responses"
            className="underline hover:text-foreground"
          >
            Offline mode replays captured API responses
          </Link>
          .
        </p>
        <p>
          The mapper is always pure (no I/O, no side effects, deterministic input-to-output).
          The payload types it reads are generated from the API&apos;s OpenAPI document, so a
          field the API renames or makes nullable is a type error here. The loaders are
          server-only; the online
          paths have tests against hand-written API responses, including the number of requests
          each page makes, and the rest are exercised by rendering the page. See{" "}
          <Link
            href="/about/decisions#charts-as-client-components-pages-as-server-components"
            className="underline hover:text-foreground"
          >
            Charts as client components, pages as server components
          </Link>{" "}
          for the boundary rationale.
        </p>
      </section>

      <section className="space-y-4" id="caching">
        <h2 className="text-2xl font-semibold tracking-tight">Cached pages and revalidation</h2>
        <p>
          The live setup is designed around a daily pipeline: the data changes once a day, so
          a page should be rendered once a day, not on every visit. In online mode every API
          response a page is built from is cached by Next under one tag,{" "}
          <code className="bg-muted px-1 rounded">knot-shore-data</code>, and the dashboard,
          indexes and detection-quality pages are prerendered, as is the drilldown of every
          store and department in the captured responses. The exceptions page reads its view
          from the URL, so it renders on each request from the cached answer for that view.
          They stay cached
          until the daily job calls{" "}
          <code className="bg-muted px-1 rounded">POST /api/revalidate</code> with a shared
          secret; the next visit to each page then renders it again from the API. Repeat
          visits in between make no API calls, which matters for an API that scales to zero.
        </p>
        <p>
          The revalidate route asks the API&apos;s{" "}
          <code className="bg-muted px-1 rounded">/freshness</code> first and keeps the cache
          when the API is down, is serving its own fixtures, or is in the middle of a run.
          The reason is how revalidation works here: the route expires the tag at once, which
          drops the cached page, and the next request renders it in the foreground with nothing
          older to fall back on. I checked this on Next 14.2 with a stub API: when the render
          throws, the page answers 500 until the API returns. On Next 16 the route asks for the
          same behaviour with an expire time of zero.
        </p>
        <p>
          So the loaders never throw for an API failure. Each page load has a 20 second budget
          for the API across all its requests, and each request a 15 second timeout, long
          enough for the API and its database to start from zero after an idle spell. If the API
          fails or runs out of time, the page is built from the captured responses, says so, and
          is not kept: it is rendered from the API again on the first visit after 5 minutes,
          and at the next revalidation. What is cached is the validated result of each request,
          never the raw
          response, so a malformed answer or one the API served from its own fixtures is not
          kept either. After a successful revalidation the daily job must request each
          prerendered page and check that it says &quot;Live database&quot; with the new date,
          so the pages are rendered while the API is awake. An unknown store or department id is still a 404: online, a store must be in
          the API&apos;s store list and have a summary.
        </p>
        <p>
          Each data page shows its source (live database, API fixtures or portal fixtures),
          the latest business date in its data, and a stale badge when that date is more than
          two days before today in America/Chicago. The prerendered pages are rendered again at
          least hourly from the cached results, without calling the API, so the badge appears
          even if the pipeline stops. The line is rendered from the page&apos;s own data,
          which is what makes it reliable; the footer only shows the configured mode, because
          the root layout renders before the page has read anything. The same element carries
          the API&apos;s <code className="bg-muted px-1 rounded">served_from</code> (mart,
          landing tables or its files) in a{" "}
          <code className="bg-muted px-1 rounded">data-served-from</code> attribute for the
          platform&apos;s acceptance checks; it is not shown. See{" "}
          <Link
            href="/about/decisions#cached-pages-revalidated-by-the-pipeline"
            className="underline hover:text-foreground"
          >
            Cached pages revalidated by the pipeline
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="state">
        <h2 className="text-2xl font-semibold tracking-tight">URL-synced state</h2>
        <p>
          The exceptions page&apos;s filters and page number live in URL query parameters, not
          in component state. The server page reads them (
          <code className="bg-muted px-1 rounded">lib/exceptions-query.ts</code> turns them into
          the API query and back into links); the filter controls move the URL through a small
          hook (<code className="bg-muted px-1 rounded">lib/use-exceptions-filters.ts</code>)
          that calls <code className="bg-muted px-1 rounded">router.push</code>, and the pager is
          plain links.
        </p>
        <p>
          The benefits: shareable URLs (a link with{" "}
          <code className="bg-muted px-1 rounded">?severity=warning&amp;store=3</code>{" "}
          reproduces the same view); browser back and forward navigation restore prior filter
          state; page refresh preserves filters. These are small UX details that signal the
          difference between a quick demo and serious frontend work.
        </p>
        <p>
          The cost: every filter change is a server render, and a value the API would reject
          has to be dropped before it is sent, or a hand-edited URL would become an upstream
          failure. The trade is worth it for the URL-as-state behavior. See{" "}
          <Link
            href="/about/decisions#url-synced-filter-state"
            className="underline hover:text-foreground"
          >
            URL-synced filter state
          </Link>{" "}
          for the rejected alternatives.
        </p>
        <p>
          The filtering itself happens in the API. The page asks the API&apos;s exceptions
          summary for one page of 50 flags with the view&apos;s filters, and each view&apos;s
          answer is cached under the data tag. The API&apos;s severity counts and its lists of
          rules and stores cover the whole window, so the filter controls keep every option
          while the rows narrow. Offline, and when the API fails, the same query is answered
          in the same shape from the API&apos;s snapshot with every flag of its window put in
          from the bundled flag file, so a dated filter counts every flag in its range. A range
          outside the copy&apos;s dates is called unavailable, not zero. See{" "}
          <Link
            href="/about/decisions#server-side-filters-and-paging-for-exceptions"
            className="underline hover:text-foreground"
          >
            Server-side filters and paging for exceptions
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="loading-and-errors">
        <h2 className="text-2xl font-semibold tracking-tight">Loading and error states</h2>
        <p>
          Server components fetch data on the server, which means the user sees nothing in the
          browser until the first byte of the response arrives. On a fast connection that gap
          is sub-100ms; on a slow connection it can be seconds. A skeleton-loader pattern
          fills the visual gap and signals &quot;data is coming.&quot; Without one, the page
          is blank during the fetch, which is operationally indistinguishable from a broken
          page. The dashboard and the exceptions page have skeletons matching their eventual
          layout (KPI card outlines, chart rectangles, table rows). The store and department
          indexes render quickly enough without one. The two drilldowns have none on purpose:
          a loading boundary starts the response before the page can reject an unknown id, so
          an unknown store or department would come back as a 200. They are prerendered for
          every store and department, so a visitor gets a cached page and the missing skeleton
          rarely shows.
        </p>
        <p>
          A global <code className="bg-muted px-1 rounded">app/global-error.tsx</code>{" "}
          boundary catches unhandled exceptions in any route. It logs the actual error to the
          console with a <code className="bg-muted px-1 rounded">useEffect</code>-deferred{" "}
          <code className="bg-muted px-1 rounded">console.error</code>. The boundary
          originally went in to diagnose a Vercel deploy bug that surfaced only in production;
          local dev streamed dynamically and never hit the problematic path. Without the
          boundary, Vercel&apos;s logs showed only an opaque digest. With it, the error
          turned into a specific TypeError that pointed at the bug in seconds. The boundary
          stayed in place after the bug was fixed because that&apos;s exactly when this
          diagnostic is load-bearing, when something else is unexpectedly broken in
          production. The store and department drilldowns also have their own error
          boundaries: they answer 404 only when the id is not in the data and send any other
          failure, such as the upstream API being down, to the error boundary. Every error
          page&apos;s Try again button calls Next.js&apos;s{" "}
          <code className="bg-muted px-1 rounded">retry</code>, which asks the server for the
          page again; <code className="bg-muted px-1 rounded">reset</code> would only re-render
          the result that failed. Full story:{" "}
          <Link
            href="/about/lessons#the-vercel-deploy-bug-that-became-an-architectural-improvement"
            className="underline hover:text-foreground"
          >
            The Vercel deploy bug that became an architectural improvement
          </Link>
          .
        </p>
        <p>
          An unknown store or department id answers a real 404 with the not-found page. That
          holds because no <code className="bg-muted px-1 rounded">loading.tsx</code> sits on
          or above either drilldown, and a test checks it. Full story:{" "}
          <Link
            href="/about/lessons#the-streaming-bug-where-404-returned-200"
            className="underline hover:text-foreground"
          >
            The streaming bug where 404 returned 200
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="next-headers">
        <h2 className="text-2xl font-semibold tracking-tight">The next/headers boundary</h2>
        <p>
          Next.js refuses to bundle modules that import{" "}
          <code className="bg-muted px-1 rounded">next/headers</code> into client components.
          Any data layer that has both a server-only loader (one that imports{" "}
          <code className="bg-muted px-1 rounded">next/headers</code>,{" "}
          <code className="bg-muted px-1 rounded">next/cache</code> or the fixture set) and a
          pure utility importable from client components (filter applicators, shape
          transformers) must be split.
        </p>
        <p>
          The convention in this repo:{" "}
          <code className="bg-muted px-1 rounded">lib/exceptions-data.ts</code> contains the
          types, the shape transformer, and the filter applicator (importable everywhere);{" "}
          <code className="bg-muted px-1 rounded">lib/exceptions-data-server.ts</code> contains
          the fetcher (server-only). The{" "}
          <code className="bg-muted px-1 rounded">-server.ts</code> suffix is the marker;
          it&apos;s not enforced by tooling but it&apos;s the convention. The loaders no longer
          read request headers, but the split still holds: they import{" "}
          <code className="bg-muted px-1 rounded">next/cache</code> and the captured responses,
          neither of which belongs in a browser bundle.
        </p>
        <p>
          The story of how I found this split,{" "}
          <Link
            href="/about/lessons#the-next-headers-error-that-revealed-the-server-client-boundary"
            className="underline hover:text-foreground"
          >
            The next/headers error that revealed the server/client boundary
          </Link>
          , covers why the framework needs this partition at bundle time rather than runtime,
          and why the error message reads as a runtime mystery until that lands. The decision
          itself is documented at{" "}
          <Link
            href="/about/decisions#module-split-for-next-headers-boundary"
            className="underline hover:text-foreground"
          >
            Module split for next/headers boundary
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="code-organization">
        <h2 className="text-2xl font-semibold tracking-tight">Code organization</h2>
        <p>
          The Next.js App Router structure under{" "}
          <code className="bg-muted px-1 rounded">app/</code>: route segments are server
          components by default; client islands are explicitly marked.{" "}
          <code className="bg-muted px-1 rounded">app/api/*/route.ts</code> contains the
          portal-side route handlers that switch between offline (the captured row
          responses, paged and filtered the way the API does) and online (upstream proxy) based on{" "}
          <code className="bg-muted px-1 rounded">API_MODE</code>. They serve external
          callers; the pages do not use them. No bundled fixture is over 1 MB, so the offline{" "}
          <code className="bg-muted px-1 rounded">/api/store-metrics</code> and{" "}
          <code className="bg-muted px-1 rounded">/api/department-metrics</code> hold only
          the last 28 days of the 2024 to 2025 window (2025-12-04 to 2025-12-31: 672 store-day
          rows and 6,718 department rows). They answer only a range that starts inside that
          window, offline as on the fallback; an earlier range gets a 503 with the
          window&apos;s dates instead of an empty page. Their totals count the rows held, and
          every answer
          from the fixture, offline or as the fallback, says so in an{" "}
          <code className="bg-muted px-1 rounded">X-Fixture-Window</code> header. When the API
          cannot be reached, a route answers from its fixture only a date range the fixture
          holds every row of; for any other range it answers 503 with the fixture&apos;s last
          date, so an outage never reads as zero rows. A script
          regenerates them from the API&apos;s canonical files.{" "}
          <code className="bg-muted px-1 rounded">app/api/revalidate/route.ts</code> is the
          one route that writes: it clears the data cache tag.
        </p>
        <p>
          The per-page data layer lives under{" "}
          <code className="bg-muted px-1 rounded">lib/</code>: a pure mapper from the API&apos;s
          summary response (live or captured) to the view model, importable from anywhere, and
          a server-only loader. Shared pieces:{" "}
          <code className="bg-muted px-1 rounded">upstream.ts</code> (the cached, time-bounded
          API client), <code className="bg-muted px-1 rounded">page-data.ts</code> (source
          selection and fallback),{" "}
          <code className="bg-muted px-1 rounded">api-snapshots.ts</code> (the captured
          responses), <code className="bg-muted px-1 rounded">api-types.ts</code> (the
          generated payload types),{" "}
          <code className="bg-muted px-1 rounded">data-source-state.ts</code> (page freshness),{" "}
          <code className="bg-muted px-1 rounded">rule-catalog.ts</code> (rule ids, labels,
          units and descriptions), <code className="bg-muted px-1 rounded">anomaly-format.ts</code>{" "}
          and <code className="bg-muted px-1 rounded">proxy-route.ts</code>.
        </p>
        <p>
          Cross-route infrastructure also lives in{" "}
          <code className="bg-muted px-1 rounded">lib/</code>: a pino logger bound to the
          incoming <code className="bg-muted px-1 rounded">X-Request-ID</code>, a prom-client
          custom Registry cached on{" "}
          <code className="bg-muted px-1 rounded">globalThis.__portalMetrics</code> (because
          each route handler is its own webpack chunk; see{" "}
          <Link
            href="/about/lessons#the-prometheus-metrics-that-vanished-between-routes"
            className="underline hover:text-foreground"
          >
            The Prometheus metrics that vanished between routes
          </Link>
          ), and the mode-resolution helper that the route handlers branch on.
        </p>
        <p>
          UI components under <code className="bg-muted px-1 rounded">components/</code> are
          grouped by feature (dashboard, store-drilldown, exceptions, about) with shadcn
          primitives under <code className="bg-muted px-1 rounded">components/ui/</code>. The
          department list is hardcoded as a TypeScript constant in{" "}
          <code className="bg-muted px-1 rounded">lib/dim-departments.ts</code> rather than
          fetched through the API; see{" "}
          <Link
            href="/about/decisions#department-names-embedded-portal-side"
            className="underline hover:text-foreground"
          >
            Department names embedded portal-side
          </Link>{" "}
          for why 10 strings of stable reference data don&apos;t earn an API round-trip.
        </p>
      </section>

      <section className="space-y-4" id="charts">
        <h2 className="text-2xl font-semibold tracking-tight">Charts</h2>
        <p>
          Recharts, pinned to major version 2 (<code className="bg-muted px-1 rounded">^2.15.4</code>).
          Recharts 3 is a major release with breaking changes, and the chart components have no
          rendering tests (asserting against SVG internals is brittle), so a major upgrade
          would mean checking every chart by eye. That makes the pin part of the test
          strategy. An           afternoon was lost discovering this:{" "}
          <Link
            href="/about/lessons#the-recharts-v3-release-that-broke-everything-for-an-afternoon"
            className="underline hover:text-foreground"
          >
            The recharts v3 release that broke everything for an afternoon
          </Link>
          . Decision write-up:{" "}
          <Link
            href="/about/decisions#recharts-pinned-to-v2"
            className="underline hover:text-foreground"
          >
            Recharts pinned to v2
          </Link>
          .
        </p>
        <p>
          Chart components are always client components (use{" "}
          <code className="bg-muted px-1 rounded">&quot;use client&quot;</code> at the top)
          because recharts uses browser APIs. Data is shaped server-side and passed as props;
          the client component is responsible for rendering only.
        </p>
        <p>
          Axes and grid lines use the theme token{" "}
          <code className="bg-muted px-1 rounded">hsl(var(--muted-foreground))</code>; data
          series use the brand palette variables (for example{" "}
          <code className="bg-muted px-1 rounded">var(--brand-kelp-green)</code> for the
          current year and <code className="bg-muted px-1 rounded">var(--brand-sea-glass)</code>{" "}
          for the prior year). Colors that carry meaning, such as severity dots, are fixed so
          their meaning does not shift. Diagrams on these about pages use Mermaid, bundled as a
          dependency and rendered in strict mode.
        </p>
      </section>

      <section className="space-y-4" id="engineering-deferred">
        <h2 className="text-2xl font-semibold tracking-tight">Known small items</h2>
        <ul className="list-disc list-outside ml-5 space-y-3 text-sm">
          <li>
            <strong>
              <code className="bg-muted px-1 rounded">scripts/capture-fixtures.ts</code> assumes
              a JSON body.
            </strong>{" "}
            It calls <code className="bg-muted px-1 rounded">.json()</code> on every response,
            so an upstream error page in HTML fails with a parse error instead of showing the
            body. The in-process <code className="bg-muted px-1 rounded">regenerate_offline_fixtures.py</code>{" "}
            is the script used to refresh the fixtures.
          </li>
          <li>
            <strong>
              <code className="bg-muted px-1 rounded">pino-pretty</code> is loaded with{" "}
              <code className="bg-muted px-1 rounded">require()</code> and an inline
              eslint-disable
            </strong>{" "}
            so the dev-only transport is never bundled into production.
          </li>
          <li>
            <strong>Department names are a constant</strong> in{" "}
            <code className="bg-muted px-1 rounded">lib/dim-departments.ts</code>, matching the
            sim&apos;s ten departments.
          </li>
        </ul>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          The portal is tested with Vitest; the current count is whatever{" "}
          <code className="bg-muted px-1 rounded">pnpm vitest run</code> reports. Coverage
          centers on the mappers and loaders, run against hand-written API responses, and on
          the captured responses: each file must match its manifest entry, and the store and
          department ids and the warm list generated from them must be current. An opt-in test
          checks every summary a page requests against a running API&apos;s schema. Route handlers, the revalidate route, the online loaders
          (requests per page, time budget, fallback, not-found answers), the freshness line on
          every data page, the detection-quality page and keyboard access to the exceptions
          table have their own tests. Charts and most presentational components are not unit tested;
          they are checked by inspecting the pages.
        </p>
        <p>
          The split is deliberate: assertions on Recharts SVG output are brittle, so logic gets
          dense unit coverage and rendering gets visual review.
        </p>
      </section>
    </article>
  );
}
