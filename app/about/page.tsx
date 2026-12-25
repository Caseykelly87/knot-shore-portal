import Link from "next/link";
import { formatIsoDate } from "@/lib/formatters";
import { API_BUNDLED_CHAIN, ETL_CANONICAL_CHAIN, LIVE_CHAIN_SINCE } from "@/lib/about/platform-facts";
import { describeChain, SNAPSHOT_CHAIN } from "@/lib/about/chain";

export const metadata = {
  title: "About: Knot Shore Portal",
  description: "Documentation hub for the Knot Shore Grocery analytics platform.",
};

const REPOS = [
  {
    href: "https://github.com/Caseykelly87/Knot-shore-grocery-simulation-engine",
    name: "knot-shore-grocery-simulation-engine",
    description:
      "Synthetic data generator. Writes byte-reproducible daily store and department data with injected anomalies and a log of each one.",
  },
  {
    href: "https://github.com/Caseykelly87/economic-data-etl",
    name: "economic-data-etl",
    description:
      "Validation, canonical files and detection. Checks the sim output, loads the Postgres landing tables, writes the canonical parquet files, builds the dbt marts the API serves, runs nine rules with thresholds derived from clean store-days, and scores the rules that can be scored.",
  },
  {
    href: "https://github.com/Caseykelly87/economic-data-api",
    name: "economic-data-api",
    description:
      "FastAPI service for the grocery data and the macro series. Summaries are one statement against a dbt mart in Postgres, with bundled files served only when the database is unreachable, and /health says which.",
  },
  {
    href: "https://github.com/Caseykelly87/knot-shore-portal",
    name: "knot-shore-portal",
    description:
      "Next.js 16 portal: the dashboards and this documentation hub. Runs against captured JSON fixtures (offline) or the API (online).",
  },
  {
    href: "https://github.com/Caseykelly87/knot-shore-platform",
    name: "knot-shore-platform",
    description:
      "Orchestration repo. Brings the four service repos together as Git submodules and runs the full pipeline locally with `docker compose up`. Also holds the daily job that loads the hosted database.",
  },
];

const PAGES = [
  {
    href: "/about/architecture",
    title: "Architecture",
    description:
      "Platform-wide overview: what the platform does, how the repositories fit together, what it optimizes for and what it leaves out.",
    available: true,
  },
  {
    href: "/about/decisions",
    title: "Decisions",
    description:
      "Architectural decisions made during the platform build, with rationale, cost, and revisit conditions for each.",
    available: true,
  },
  {
    href: "/about/lessons",
    title: "Lessons",
    description:
      "Bugs, gotchas and surprises from the build: what happened, how it was handled and what it taught.",
    available: true,
  },
  {
    href: "/about/sim-engine",
    title: "Simulation engine",
    description:
      "The synthetic data generator: keyed random streams, the margin and inflation model, injected anomalies, commands.",
    available: true,
  },
  {
    href: "/about/etl",
    title: "ETL",
    description:
      "The pipelines: data quality checks, the canonical files, detection rules and how their thresholds were set, what the evaluation measures, the macro pipeline.",
    available: true,
  },
  {
    href: "/about/api",
    title: "API",
    description:
      "The service layer: per-file data sources, health, endpoints, status codes, schemas, observability.",
    available: true,
  },
  {
    href: "/about/portal",
    title: "Portal",
    description:
      "The Next.js application: server-component data flow, what the portal computes, URL-synced state, charts.",
    available: true,
  },
  {
    href: "/about/detection-quality",
    title: "Detection quality",
    description:
      "Which rules can be scored against the injected anomalies and how they do, what the other rules flag, and the limits of the measurement.",
    available: true,
  },
  {
    href: "/about/operations",
    title: "Operations",
    description:
      "What a production deployment would need beyond what is built: storage, scheduling, auth, caching, alerting, deploys, data quality, detection calibration.",
    available: true,
  },
];

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">About</h1>
        <p className="text-lg text-muted-foreground">
          Documentation for the analytics platform behind Knot Shore Grocery, a fictional chain:
          what it is, how it&apos;s structured, and the reasoning behind specific choices.
        </p>
      </header>

      <section className="space-y-4">
        <p data-testid="portfolio-intro">
          Knot Shore is a fictional grocery chain. This is a portfolio project built to learn and
          demonstrate data engineering and analytics engineering: a simulator generates daily
          sales, a pipeline validates and loads them, and this portal reports on the result. All
          of the data is generated by the simulator.
        </p>
        <p data-testid="no-sign-in-note">
          <strong>No sign-in, by design, on the public pages.</strong> A portal like this would
          normally sit behind a company login. The dashboards, drilldowns, exceptions and these
          pages stay open: the project is about the data pipeline and the analytics, the data is
          synthetic, and an open site lets a reviewer see everything without an account. The one
          signed-in part is exception triage at <code className="bg-muted px-1 rounded">/triage</code>,
          where a user acknowledges flags, sets their status and keeps notes, with every change
          recorded. Sign-in there is by username and password only, and a visitor can try it in a
          24 hour demo sandbox without making an account of their own. It lives on
          its own path so the public pages stay cached and set no cookie (see{" "}
          <Link
            href="/about/decisions#signed-in-triage-on-its-own-path"
            className="underline hover:text-foreground"
          >
            Decisions
          </Link>
          ).
        </p>
        <p>
          This section is the engineering perspective on the platform. It covers what the
          platform is and how the pieces fit together, but the focus is on the choices behind
          the code: what was decided, what was rejected, what the trade-offs are, and what
          didn&apos;t work the first time.
        </p>
        <p>
          The platform is an end-to-end retail analytics stack for a fictional grocery chain on
          the Missouri side of the St. Louis area. It generates synthetic store and department
          data, validates it and runs anomaly detection in an ETL, serves the result through an
          API, and shows it in this portal.
        </p>
        <p data-testid="chain-as-data">
          The chain is data, not code: a chain file in the simulator lists each store&apos;s
          profile, size and opening date, and a separate places file gives its name and street.
          This portal shows the live chain, {API_BUNDLED_CHAIN}, which the live database has held
          since {formatIsoDate(LIVE_CHAIN_SINCE)}. Its offline copy, the frozen 2024 to 2025
          window, holds {describeChain(SNAPSHOT_CHAIN)} It adds two more each year through 2030.
          The original stores remain as the {ETL_CANONICAL_CHAIN} chain, which the ETL keeps as
          its regression baseline.
        </p>
        <p>
          Each page below covers a different scope. Start with{" "}
          <Link href="/about/architecture" className="underline hover:text-foreground">
            Architecture
          </Link>{" "}
          for the platform-wide picture; visit{" "}
          <Link href="/about/decisions" className="underline hover:text-foreground">
            Decisions
          </Link>{" "}
          for the reasoning behind specific choices and{" "}
          <Link href="/about/lessons" className="underline hover:text-foreground">
            Lessons
          </Link>{" "}
          for what went sideways during the build; pick a per-layer page for repo-level depth.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Pages</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {PAGES.map((page) => (
            <PageCard key={page.href} {...page} />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Repositories</h2>
        <p className="text-sm text-muted-foreground">
          The platform spans five repositories. The four service repos build the data path
          end-to-end; the orchestration repo runs all four together as the full-stack technical
          demo.
        </p>
        <ul className="space-y-3">
          {REPOS.map((repo) => (
            <li key={repo.href} className="text-sm">
              <a
                href={repo.href}
                target="_blank"
                rel="noreferrer"
                className="font-mono font-semibold underline hover:text-foreground transition-colors"
              >
                {repo.name}
              </a>
              <span className="text-muted-foreground">: {repo.description}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          The Vercel deployment at{" "}
          <a
            href="https://knotshore.caseykelly.dev"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            knotshore.caseykelly.dev
          </a>{" "}
          runs in online mode against the API on Google Cloud Run, which reads a Neon Postgres
          database that a daily job in the orchestration repo loads. The same repo runs the four
          services together on one machine with Docker Compose.
        </p>
      </section>

      <section className="space-y-4" id="how-this-was-built">
        <h2 className="text-2xl font-semibold tracking-tight">How this was built</h2>
        <p>
          I built this project with AI coding assistance. I set the direction, made the design
          decisions and am responsible for the result.
        </p>
      </section>
    </article>
  );
}

interface PageCardProps {
  href: string;
  title: string;
  description: string;
  available: boolean;
}

function PageCard({ href, title, description, available }: PageCardProps) {
  if (!available) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-card/50 p-5 space-y-2 opacity-60">
        <h3 className="font-semibold flex items-center gap-2">
          {title}
          <span className="text-xs font-normal text-muted-foreground">(coming soon)</span>
        </h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    );
  }

  return (
    <Link
      href={href}
      className="rounded-lg border border-border bg-card p-5 space-y-2 hover:border-foreground/20 hover:bg-accent transition-colors block"
    >
      <h3 className="font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
    </Link>
  );
}
