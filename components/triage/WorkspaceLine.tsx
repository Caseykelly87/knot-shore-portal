import type { TriageWorkspace } from "@/lib/triage-api";
import { formatTimestamp } from "@/lib/triage-format";

/** Which workspace the user is in and what their role lets them do. */
export function WorkspaceLine({ workspace }: { workspace: TriageWorkspace }) {
  const role =
    workspace.role === "analyst"
      ? "As an analyst you can acknowledge flags, change their status and add notes."
      : "As a viewer you can read flags, notes and history but not change them.";
  const where =
    workspace.kind === "demo"
      ? `You are in a demo sandbox${workspace.expires_at ? ` that ends ${formatTimestamp(workspace.expires_at)}` : ""}. Changes here touch only the sandbox.`
      : "You are in the main workspace.";
  return (
    <p className="text-sm text-muted-foreground" data-testid="triage-workspace">
      {where} {role}
    </p>
  );
}
