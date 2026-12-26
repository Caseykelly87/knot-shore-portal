import Link from "next/link";
import { requireSessionToken } from "@/lib/auth/session";
import { SIGN_IN_PATH } from "@/lib/auth/config";
import { TriageApiError, listExceptions, type TriagedExceptions } from "@/lib/triage-api";
import { triageErrorMessage } from "@/lib/triage-messages";
import { TRIAGE_PAGE_SIZE, parseTriageQuery } from "@/lib/triage-query";
import { formatCount } from "@/lib/formatters";
import { TriageFilters } from "@/components/triage/TriageFilters";
import { TriagePager } from "@/components/triage/TriagePager";
import { TriageProblem } from "@/components/triage/TriageProblem";
import { TriageTable } from "@/components/triage/TriageTable";
import { WorkspaceLine } from "@/components/triage/WorkspaceLine";
import { DemoSignUp } from "@/app/triage/_components/DemoSignUp";
import { demoCapacityAction, reportDemoCleanupFailure, startDemoAction } from "@/app/triage/actions";

// A render that wakes the API may wait for it to start (lib/triage-api.ts).
export const maxDuration = 30;

interface TriageListPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** The workspace's flags with their triage state, filtered and paged in the URL. */
export default async function TriageListPage({ searchParams }: TriageListPageProps) {
  const query = parseTriageQuery((await searchParams) ?? {});
  const token = await requireSessionToken();

  let data: TriagedExceptions | null = null;
  let failure: TriageApiError | null = null;
  try {
    data = await listExceptions(token, query);
  } catch (err) {
    failure = err instanceof TriageApiError ? err : new TriageApiError(0, "error", "unexpected failure");
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Triage</h1>
        {data ? (
          <>
            <p className="text-muted-foreground">{formatCount(data.total)} flags match.</p>
            <WorkspaceLine workspace={data.workspace} />
          </>
        ) : null}
      </header>

      {failure?.code === "no_workspace" ? (
        <>
          <TriageProblem message={triageErrorMessage("no_workspace")} />
          <DemoSignUp
            startDemo={startDemoAction}
            checkCapacity={demoCapacityAction}
            reportCleanupFailure={reportDemoCleanupFailure}
          />
        </>
      ) : failure?.code === "unauthorized" ? (
        <TriageProblem message={triageErrorMessage("unauthorized")}>
          <Link href={SIGN_IN_PATH} className="underline underline-offset-2">
            Sign in
          </Link>
        </TriageProblem>
      ) : failure ? (
        <TriageProblem message={triageErrorMessage(failure.code, failure.retryAfterSeconds)} />
      ) : null}

      {data && (
        <>
          <TriageFilters query={query} />
          <TriageTable items={data.items} />
          <TriagePager query={query} total={data.total} pageSize={TRIAGE_PAGE_SIZE} shown={data.items.length} />
        </>
      )}
    </div>
  );
}
