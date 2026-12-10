import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import manifest from "@/fixtures/api-snapshots/manifest.json";
import {
  validateDashboardSummary,
  validateDepartmentSummary,
  validateDepartmentsSummary,
  validateExceptionsSummary,
  validateStoreSummary,
  validateStoresSummary,
} from "@/lib/summary-validate";
import { exceptionsApiPath } from "@/lib/exceptions-query";

/**
 * Opt-in check against a running economic-data-api, for example the
 * platform's acceptance stack:
 *
 *   LIVE_API_BASE_URL=http://127.0.0.1:8000 pnpm vitest run tests/contract/live-api-schema.test.ts
 *
 * Every summary request the pages make (the requests in the snapshot
 * manifest, plus the exceptions page's paged and filtered requests) must
 * answer 200 with exactly the fields the committed
 * OpenAPI document gives its response schema, a served_from the portal
 * knows, and a body the portal's runtime checks accept. The figures are
 * not compared here: the platform compares a fresh snapshot export from
 * the same API with the manifest byte for byte.
 * Skipped when the variable is not set, so CI does not need an API.
 */

const API = process.env.LIVE_API_BASE_URL?.replace(/\/+$/, "");

interface OpenApi {
  paths: Record<string, { get: { responses: Record<string, { content: Record<string, { schema: { $ref: string } }> }> } }>;
  components: { schemas: Record<string, { properties: Record<string, unknown> }> };
}

const openapi = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../openapi/economic-data-api.json"), "utf8"),
) as OpenApi;

/** The response schema's field names for a concrete request path. */
function fieldsFor(request: string): string[] {
  const pathname = request.split("?")[0];
  const template = Object.keys(openapi.paths).find((p) =>
    new RegExp(`^${p.replace(/\{[^}]+\}/g, "[^/]+")}$`).test(pathname),
  );
  if (!template) throw new Error(`${request} is not in the OpenAPI document`);
  const ref = openapi.paths[template].get.responses["200"].content["application/json"].schema.$ref;
  const schema = openapi.components.schemas[ref.split("/").pop()!];
  return Object.keys(schema.properties).sort();
}

function validatorFor(request: string): (body: unknown) => void {
  if (request === "/summary/dashboard") return validateDashboardSummary;
  if (request === "/summary/stores") return validateStoresSummary;
  if (request.startsWith("/summary/stores/")) return validateStoreSummary;
  if (request === "/summary/departments") return validateDepartmentsSummary;
  if (request.startsWith("/summary/departments/")) return validateDepartmentSummary;
  if (request.split("?")[0] === "/summary/exceptions") return validateExceptionsSummary;
  throw new Error(`no runtime check for ${request}`);
}

/** The exceptions page's own requests: a later page, and each filter the API takes. */
const EXCEPTIONS_VIEWS = [
  { page: 1 },
  { page: 2 },
  { page: 1, severity: "critical" as const },
  { page: 1, ruleId: "gross_margin_band" },
  { page: 1, storeId: 1 },
  { page: 1, ruleId: "no_such_rule" },
];

const REQUESTS = [...manifest.files.map((f) => f.request), ...EXCEPTIONS_VIEWS.map(exceptionsApiPath)];

describe.skipIf(!API)("the live API's summaries against the portal's schema", () => {
  it.each(REQUESTS)("%s", async (request) => {
    const res = await fetch(`${API}${request}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual(fieldsFor(request));
    expect(["mart", "landing", "fixture"]).toContain(body.served_from);
    expect(() => validatorFor(request)(body)).not.toThrow();
  }, 30_000);
});

describe.skipIf(!API)("the live API's exceptions filters", () => {
  it.each(EXCEPTIONS_VIEWS.filter((v) => v.page === 1 && Object.keys(v).length > 1))(
    "answers %j with matching flags only, and the window's counts unchanged",
    async (view) => {
      const all = await (await fetch(`${API}${exceptionsApiPath({ page: 1 })}`)).json();
      const res = await fetch(`${API}${exceptionsApiPath(view)}`);
      expect(res.status).toBe(200);
      const body = await res.json();
      for (const item of body.items) {
        if ("severity" in view) expect(item.severity_level).toBe(view.severity);
        if ("ruleId" in view) expect(item.rule_id).toBe(view.ruleId);
        if ("storeId" in view) expect(item.store_id).toBe(view.storeId);
      }
      expect(body.severity_counts).toEqual(all.severity_counts);
      expect(body.rule_ids).toEqual(all.rule_ids);
      expect(body.store_ids).toEqual(all.store_ids);
    },
    30_000,
  );
});
