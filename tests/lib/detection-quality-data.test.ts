import { describe, it, expect, afterEach, vi } from "vitest";
import { fetchDetectionQuality } from "@/lib/detection-quality-data";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import { DATA_CACHE_TAG } from "@/lib/upstream";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchDetectionQuality", () => {
  it("returns the bundled fixture offline without any network request", async () => {
    // Offline pages are prerendered with no request context and no API,
    // so this path must not build a URL or fetch anything.
    vi.stubEnv("API_MODE", "offline");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchDetectionQuality();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(data.contract.passes).toBe(true);
    expect(data.contract.reasons).toEqual([]);
    expect(Object.keys(data.by_anomaly_type).length).toBeGreaterThan(0);
    expect(data.total_flags).toBe(476);
  });

  it("reads the API directly online, cached under the shared tag", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", "http://api.test");
    const body = loadDetectionQualityFixture();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchDetectionQuality();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/insights/detection-quality");
    expect(init.next).toEqual({ tags: [DATA_CACHE_TAG] });
    expect(data.total_flags).toBe(476);
  });

  it("falls back to the bundled fixture when the API fails", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const data = await fetchDetectionQuality();

    expect(data).toEqual(loadDetectionQualityFixture());
  });
});
