/** A page-level message when the API refused or failed. */
export function TriageProblem({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className="space-y-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="triage-problem">
      <p>{message}</p>
      {children}
    </div>
  );
}
