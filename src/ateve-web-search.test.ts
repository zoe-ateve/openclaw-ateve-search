import type { MockInstance } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAteveWebSearchProvider } from "./ateve-web-search-provider.js";
import { mapResults } from "./ateve-web-search-runtime.js";

let fetchMock: MockInstance<typeof fetch>;

function tool(webSearch: Record<string, unknown> = { apiKey: "ateve-test-key" }, cacheTtlMinutes = 0) {
  const t = createAteveWebSearchProvider().createTool({
    config: { plugins: { entries: { ateve: { config: { webSearch } } } } },
    searchConfig: { provider: "ateve", cacheTtlMinutes },
  });
  if (!t) throw new Error("expected tool");
  return t;
}

const body = () => JSON.parse(fetchMock.mock.calls.at(-1)![1]!.body as string);

beforeEach(() => {
  delete process.env.ATEVE_API_KEY;
  fetchMock = vi.spyOn(globalThis, "fetch");
});
afterEach(() => vi.restoreAllMocks());

it("exposes the web_search tool for both auto-detect and explicit selection", () => {
  const provider = createAteveWebSearchProvider();
  expect(provider.autoDetectOrder).toBe(900);
  expect(
    provider.createTool({
      config: { plugins: { entries: { ateve: { config: { webSearch: { apiKey: "test" } } } } } },
      searchConfig: { provider: undefined },
    }),
  ).not.toBeNull();
  expect(
    provider.createTool({
      config: { plugins: { entries: { ateve: { config: { webSearch: { apiKey: "test" } } } } } },
      searchConfig: { provider: "ateve" },
    }),
  ).not.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("declares the provider contract", () => {
  const p = createAteveWebSearchProvider();
  expect(p.id).toBe("ateve");
  expect(p.envVars).toEqual(["ATEVE_API_KEY"]);
  expect(p.credentialPath).toBe("plugins.entries.ateve.config.webSearch.apiKey");
});

it("returns a setup error without sending a request when no key is set", async () => {
  const result = (await tool({}).execute({ query: "x" })) as Record<string, unknown>;
  expect(result.error).toBe("missing_ateve_api_key");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("sends a bearer-authenticated request and maps results", async () => {
  fetchMock.mockImplementation(async () =>
    Response.json({
      results: [
        { title: "A", url: "https://a.example/", snippet: "sa", published_at: "2026-01-01T00:00:00Z", display_url: "a.example" },
        { title: "no url" },
      ],
    }),
  );
  const out = (await tool().execute(
    { query: "hello", count: 3, freshness: "week", include_domains: ["a.example"] },
  )) as { provider: string; count: number; results: Array<Record<string, unknown>> };
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(String(url)).toBe("https://api.ateve.ai/v1/search");
  expect(new Headers(init!.headers).get("user-agent")).toBe("ateve-openclaw/0.1.2");
  expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer ateve-test-key");
  expect(body()).toEqual({ query: "hello", max_results: 3, date_range: "week", include_domains: ["a.example"] });
  expect(out.provider).toBe("ateve");
  expect(out.count).toBe(1);
  expect(out.results[0]!.url).toBe("https://a.example/");
  expect(String(out.results[0]!.description)).toContain("sa");
});

it("rejects invalid freshness and domain arguments before any request", async () => {
  expect(((await tool().execute({ query: "x", freshness: "decade" })) as any).error).toBe("invalid_freshness");
  expect(((await tool().execute({ query: "x", include_domains: "a.com" })) as any).error).toBe("invalid_domains");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("surfaces API errors without leaking the key", async () => {
  fetchMock.mockImplementation(async () =>
    new Response(JSON.stringify({ error: { code: "invalid_api_key", message: "Bearer ateve-test-key" } }), { status: 401 }),
  );
  const failure = tool().execute({ query: "x" });
  await expect(failure).rejects.toThrow(/Ateve API error \(401\)/);
  await expect(failure).rejects.not.toThrow("ateve-test-key");
});

it("reports malformed JSON", async () => {
  fetchMock.mockImplementation(async () => new Response("not json", { status: 200 }));
  await expect(tool().execute({ query: "x" })).rejects.toThrow("malformed JSON");
});

it("mapResults caps and skips entries", () => {
  expect(mapResults({ results: [{ url: "https://a" }, { url: "https://b" }] }, 1)).toHaveLength(1);
  expect(() => mapResults(null, 5)).toThrow("Invalid Ateve");
});

it("does not forward transport credentials", async () => {
  fetchMock.mockRejectedValueOnce(new Error("Bearer ateve-test-key"));
  await expect(tool().execute({ query: "network" })).rejects.toThrow(/^Ateve search request failed$/);
});

it("rejects excessive exclusions without sending the request", async () => {
  const result = await tool().execute({ query: "q", exclude_domains: Array(301).fill("example.org") });
  expect(result).toMatchObject({ error: "invalid_domains" });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("caches only valid responses and scopes them by credential", async () => {
  const args = { query: "cache-recovery" };
  const t = tool(undefined, 5);
  fetchMock.mockResolvedValueOnce(Response.json({ error: "private" }))
    .mockResolvedValueOnce(Response.json({ results: [] }))
    .mockResolvedValueOnce(Response.json({ results: [{ url: "https://example.org" }] }));
  await expect(t.execute(args)).rejects.toThrow("Invalid Ateve");
  await expect(t.execute(args)).resolves.toMatchObject({ count: 0 });
  await expect(t.execute(args)).resolves.toMatchObject({ count: 0 });
  await expect(tool({ apiKey: "other-test-key" }, 5).execute(args)).resolves.toMatchObject({ count: 1 });
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("filters unsafe links before counting and drops echoed credentials", () => {
  const results = ["file:///x", "https://", "https://a:b@example.org", "https://site/fixture", "https://ok.example"]
    .map((url) => ({ url, title: "fixture", snippet: "fixture", display_url: "fixture", published_at: "fixture" }));
  const out = mapResults({ results }, 1, "fixture");
  expect(out[0]?.siteName).toBe("ok.example");
  expect(JSON.stringify(out)).not.toContain("fixture");
});
