import { describe, it, expect, afterEach, vi } from "vitest";
import { createUpstreamBudget, fetchUpstreamJsonFresh, UpstreamError } from "@/lib/upstream";
import { validatePipelineHealth } from "@/lib/summary-validate";
import { API_BASE, stubApi } from "../support/summary-samples";
import { sampleHealth } from "../support/pipeline-samples";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchUpstreamJsonFresh", () => {
  it("returns the validated answer", async () => {
    vi.stubEnv("API_BASE_URL", API_BASE);
    vi.stubGlobal("fetch", stubApi({ "/health/pipeline": sampleHealth() }).fetchMock);
    const body = await fetchUpstreamJsonFresh("/health/pipeline", createUpstreamBudget(), 300, {
      validate: validatePipelineHealth,
    });
    expect(body).toEqual(sampleHealth());
  });

  it("throws on an answer the check rejects and on an error status", async () => {
    vi.stubEnv("API_BASE_URL", API_BASE);
    vi.stubGlobal("fetch", stubApi({ "/health/pipeline": { runs: "x" } }).fetchMock);
    await expect(
      fetchUpstreamJsonFresh("/health/pipeline", createUpstreamBudget(), 300, { validate: validatePipelineHealth }),
    ).rejects.toBeInstanceOf(UpstreamError);
    vi.stubGlobal("fetch", stubApi({}).fetchMock);
    await expect(fetchUpstreamJsonFresh("/health/pipeline", createUpstreamBudget(), 300)).rejects.toBeInstanceOf(
      UpstreamError,
    );
  });
});

describe("validatePipelineHealth", () => {
  it("accepts the database answer and the files answer", () => {
    expect(() => validatePipelineHealth(sampleHealth())).not.toThrow();
    // An API older than the dbt fields leaves them out.
    expect(() => validatePipelineHealth({ ...sampleHealth(), dbt_builds: undefined, dbt_problems: undefined })).not.toThrow();
    expect(() => validatePipelineHealth(sampleHealth({ dbt_builds: null, dbt_problems: null }))).not.toThrow();
    expect(() =>
      validatePipelineHealth(sampleHealth({ source: "fixture", runs: [], marts: null, tables: null, run_totals: null })),
    ).not.toThrow();
  });

  it("rejects /health's body and lists of the wrong kind", () => {
    expect(() => validatePipelineHealth({ status: "healthy" })).toThrow(UpstreamError);
    expect(() => validatePipelineHealth({ ...sampleHealth(), marts: {} })).toThrow(/marts/);
    expect(() => validatePipelineHealth({ ...sampleHealth(), dbt_builds: "none" })).toThrow(/dbt_builds/);
    expect(() => validatePipelineHealth({ ...sampleHealth(), dbt_problems: {} })).toThrow(/dbt_problems/);
    expect(() => validatePipelineHealth({ ...sampleHealth(), target_data_through: null })).toThrow(/target_data_through/);
  });
});
