import type { MockInstance } from "vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAteveWebSearchProvider } from "./ateve-web-search-provider.js";
import { mapResults } from "./ateve-web-search-runtime.js";

let fetchMock: MockInstance<typeof fetch>;

function tool(webSearch: Record<string, unknown> = { apiKey: "ateve-test-key" }) {
  const t = createAteveWebSearchProvider().createTool({
    config: { plugins: { entries: { ateve: { config: { webSearch } } } } },
    searchConfig: { provider: "ateve", cacheTtlMinutes: 0 },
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
  expect(new Headers(init!.headers).get("user-agent")).toBe("ateve-openclaw/0.1.1");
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
    new Response(JSON.stringify({ error: { code: "invalid_api_key", message: "Missing or invalid API key." } }), { status: 401 }),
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
  expect(mapResults(null, 5)).toEqual([]);
});
