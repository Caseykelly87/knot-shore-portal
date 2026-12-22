// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as api from "@/lib/triage-api";
import { TriageApiError } from "@/lib/triage-api";

const KEY = { date: "2026-12-01", storeId: 3, ruleId: "revenue_band" };
const FLAG = {
  date: "2026-12-01",
  store_id: 3,
  store_name: "Shore 3",
  rule_id: "revenue_band",
  actual_value: 1,
  expected_low: 2,
  expected_high: 3,
  distance_from_band: 1,
  severity_score: 1,
  severity_level: "warning",
  status: "investigating",
  acknowledged_by: null,
  acknowledged_at: null,
  updated_by: "user_2",
  updated_at: "2026-12-02T10:00:00Z",
  version: 4,
  note_count: 0,
};

const fetchMock = vi.fn();
let savedBase: string | undefined;

beforeEach(() => {
  savedBase = process.env.API_BASE_URL;
  process.env.API_BASE_URL = "https://api.example.test/";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (savedBase === undefined) delete process.env.API_BASE_URL;
  else process.env.API_BASE_URL = savedBase;
});

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return { url: String(url), init: init as RequestInit & { headers: Record<string, string> } };
}

async function failure(promise: Promise<unknown>): Promise<TriageApiError> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(TriageApiError);
    return err as TriageApiError;
  }
  throw new Error("expected a TriageApiError");
}

describe("every call", () => {
  it("sends the session token as a bearer token, uncached, to the API base", async () => {
    fetchMock.mockResolvedValue(json(200, { user_id: "user_1", workspaces: [] }));
    await api.getMe("tok_abc");
    const { url, init } = lastCall();
    expect(url).toBe("https://api.example.test/triage/me");
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer tok_abc");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init).not.toHaveProperty("next");
  });

  it("builds each route's path and body", async () => {
    fetchMock.mockImplementation(async () => json(200, {}));
    await api.listExceptions("t", { page: 2, status: "resolved", severity: "critical" });
    expect(lastCall().url).toBe(
      "https://api.example.test/triage/exceptions?limit=50&offset=50&severity=critical&status=resolved",
    );
    await api.getException("t", KEY);
    expect(lastCall().url).toBe("https://api.example.test/triage/exceptions/2026-12-01/3/revenue_band");
    await api.acknowledge("t", KEY);
    expect(lastCall()).toMatchObject({
      url: "https://api.example.test/triage/exceptions/2026-12-01/3/revenue_band/acknowledge",
      init: { method: "POST", body: undefined },
    });
    await api.changeStatus("t", KEY, "resolved", 4);
    expect(lastCall()).toMatchObject({
      url: "https://api.example.test/triage/exceptions/2026-12-01/3/revenue_band/status",
      init: { method: "PUT", body: JSON.stringify({ status: "resolved", version: 4 }) },
    });
    expect(lastCall().init.headers["Content-Type"]).toBe("application/json");
    await api.addNote("t", KEY, "checked the till");
    expect(lastCall()).toMatchObject({
      url: "https://api.example.test/triage/exceptions/2026-12-01/3/revenue_band/notes",
      init: { method: "POST", body: JSON.stringify({ body: "checked the till" }) },
    });
    await api.listOrphans("t");
    expect(lastCall().url).toBe("https://api.example.test/triage/orphans");
    await api.startDemo("t");
    expect(lastCall()).toMatchObject({ url: "https://api.example.test/triage/demo", init: { method: "POST" } });
  });

  it("checks demo capacity with no Authorization header, uncached", async () => {
    fetchMock.mockResolvedValue(json(200, { available: true, seats_left: 12 }));
    await expect(api.demoCapacity()).resolves.toEqual({ available: true, seats_left: 12 });
    const { url, init } = lastCall();
    expect(url).toBe("https://api.example.test/triage/demo/capacity");
    expect(init.method).toBe("GET");
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("maps a refused or missing capacity answer like the other calls", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { detail: "off", code: "not_found" }));
    expect(await failure(api.demoCapacity())).toMatchObject({ status: 404, code: "not_found" });
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await failure(api.demoCapacity())).toMatchObject({ status: 0, code: "unreachable" });
  });

  it("returns the body of a 2xx, 201 included", async () => {
    fetchMock.mockResolvedValue(json(201, { note: { note_id: 1 }, exception: FLAG }));
    await expect(api.addNote("t", KEY, "x")).resolves.toMatchObject({ note: { note_id: 1 } });
  });
});

describe("errors", () => {
  it("maps 409 stale with the current state", async () => {
    fetchMock.mockResolvedValue(json(409, { detail: "changed", code: "stale", current: FLAG }));
    const err = await failure(api.changeStatus("t", KEY, "resolved", 2));
    expect(err).toMatchObject({ status: 409, code: "stale", detail: "changed", current: FLAG });
  });

  it("maps 409 limit_reached and already_member", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { detail: "x", code: "limit_reached" }));
    expect((await failure(api.addNote("t", KEY, "x"))).code).toBe("limit_reached");
    fetchMock.mockResolvedValueOnce(json(409, { detail: "x", code: "already_member" }));
    expect((await failure(api.startDemo("t"))).code).toBe("already_member");
  });

  it("maps 429 demo_full with Retry-After", async () => {
    fetchMock.mockResolvedValue(json(429, { detail: "full", code: "demo_full" }, { "Retry-After": "600" }));
    expect(await failure(api.startDemo("t"))).toMatchObject({ status: 429, code: "demo_full", retryAfterSeconds: 600 });
  });

  it("maps 403 forbidden", async () => {
    fetchMock.mockResolvedValue(json(403, { detail: "viewer", code: "forbidden" }));
    expect(await failure(api.acknowledge("t", KEY))).toMatchObject({ status: 403, code: "forbidden", current: null });
  });

  it("names the code from the status when the API sent none", async () => {
    const cases: Array<[number, string]> = [
      [401, "unauthorized"],
      [403, "forbidden"],
      [404, "not_found"],
      [422, "invalid"],
      [429, "demo_full"],
      [503, "busy"],
      [500, "error"],
    ];
    for (const [status, code] of cases) {
      fetchMock.mockResolvedValueOnce(new Response("plain text", { status }));
      expect(await failure(api.getMe("t"))).toMatchObject({ status, code, detail: `status ${status}` });
    }
  });

  it("ignores a code the API does not define", async () => {
    fetchMock.mockResolvedValue(json(404, { detail: "x", code: "made_up" }));
    expect((await failure(api.getMe("t"))).code).toBe("not_found");
  });

  it("reads an empty or bad Retry-After as none", async () => {
    fetchMock.mockResolvedValueOnce(json(503, { detail: "busy", code: "busy" }, { "Retry-After": "" }));
    expect((await failure(api.getMe("t"))).retryAfterSeconds).toBeNull();
    fetchMock.mockResolvedValueOnce(json(503, { detail: "busy", code: "busy" }, { "Retry-After": "soon" }));
    expect((await failure(api.getMe("t"))).retryAfterSeconds).toBeNull();
  });

  it("reports no answer as unreachable", async () => {
    fetchMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    expect(await failure(api.getMe("t"))).toMatchObject({ status: 0, code: "unreachable" });
    fetchMock.mockRejectedValue("not an error");
    expect((await failure(api.getMe("t"))).code).toBe("unreachable");
  });

  it("reports a 2xx that is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 200 }));
    expect(await failure(api.getMe("t"))).toMatchObject({ status: 200, code: "error" });
  });
});
