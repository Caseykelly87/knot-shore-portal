import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE_UPSTREAM_BUDGET_MS, getApiMode } from "@/lib/api-mode";

// Shown while the exceptions page renders. The page renders on each
// request, and after an idle spell that request is the one that wakes the
// API, so it can wait up to PAGE_UPSTREAM_BUDGET_MS. The layout follows
// the page: header, context note, three summary cards, then the filters
// beside the table.
export default function Loading() {
  const waitSeconds = Math.round(PAGE_UPSTREAM_BUDGET_MS / 1000);
  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6" aria-busy="true">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Exceptions</h1>
        <Skeleton className="h-5 w-96 max-w-full" />
        <Skeleton className="h-4 w-56" />
      </header>

      <p role="status" data-testid="exceptions-loading" className="text-sm text-muted-foreground">
        Loading the exceptions.
        {getApiMode() === "online"
          ? ` After a quiet spell the API can take up to ${waitSeconds} seconds to start.`
          : null}
      </p>

      <Skeleton className="h-20 w-full max-w-4xl" />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i}>
            <CardHeader>
              <Skeleton className="h-5 w-32" />
            </CardHeader>
            <CardContent className="space-y-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-4 w-40" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader>
            <Skeleton className="h-5 w-24" />
          </CardHeader>
          <CardContent className="space-y-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="lg:col-span-3 space-y-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
