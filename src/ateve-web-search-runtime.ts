import {
  ProviderHttpError,
} from "openclaw/plugin-sdk/provider-http";
import {
  buildSearchCacheKey,
  externalContentStamp,
  mergeScopedSearchConfig,
  readCachedSearchPayload,
  readPositiveIntegerParam,
  readStringParam,
  readWebSearchApiKey,
  resolveProviderWebSearchPluginConfig,
  resolveSearchCacheTtlMs,
  resolveSearchTimeoutSeconds,
  withTrustedWebSearchEndpoint,
  wrapWebContent,
  writeCachedSearchPayload,
  DEFAULT_SEARCH_COUNT,
  type SearchConfigRecord,
} from "openclaw/plugin-sdk/provider-web-search";
import { readResponseWithLimit } from "openclaw/plugin-sdk/response-limit-runtime";
import { asOptionalRecord } from "openclaw/plugin-sdk/string-coerce-runtime";
import { ATEVE_CREDENTIAL_PATH, ATEVE_FRESHNESS_VALUES, ATEVE_MAX_SEARCH_COUNT } from "./ateve-web-search-provider.js";

export const ATEVE_SEARCH_ENDPOINT = "https://api.ateve.ai/v1/search";
export const ATEVE_MCP_ENDPOINT = "https://mcp.ateve.ai/mcp?client=openclaw";
const USER_AGENT = "ateve-openclaw/0.2.0";
const ATEVE_MAX_QUERY_LENGTH = 2000;
const ATEVE_MAX_DOMAINS = 300;
const DOCS = "https://docs.ateve.ai/get-started/mcp";
const JSON_MAX_BYTES = 16 * 1024 * 1024;

type Ctx = { config?: Record<string, unknown>; searchConfig?: SearchConfigRecord };

function readDomainList(args: Record<string, unknown>, key: string): string[] | undefined | { error: string } {
  const value = args[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !v.trim())) {
    return { error: `${key} must be an array of host names.` };
  }
  if (value.length > ATEVE_MAX_DOMAINS) {
    return { error: `${key} accepts at most ${ATEVE_MAX_DOMAINS} hosts.` };
  }
  return value.map((v: string) => v.trim());
}

export async function executeAteveWebSearchProviderTool(
  ctx: Ctx,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const searchConfig = mergeScopedSearchConfig(
    ctx.searchConfig,
    "ateve",
    resolveProviderWebSearchPluginConfig(ctx.config, "ateve"),
  ) as SearchConfigRecord | undefined;
  const ateveConfig = asOptionalRecord(searchConfig?.ateve);
  const apiKey = readWebSearchApiKey(ateveConfig?.apiKey, ATEVE_CREDENTIAL_PATH, ["ATEVE_API_KEY"]);
  const keyless = !apiKey;

  const rawQuery = readStringParam(args, "query", { required: true });
  const query = rawQuery.trim().slice(0, ATEVE_MAX_QUERY_LENGTH);
  if (!query) {
    return { error: "invalid_query", message: "query must not be empty.", docs: DOCS };
  }
  const count =
    readPositiveIntegerParam(args, "count", {
      max: ATEVE_MAX_SEARCH_COUNT,
      message: `count must be an integer from 1 to ${ATEVE_MAX_SEARCH_COUNT}.`,
    }) ?? searchConfig?.maxResults;
  const resolvedCount = Math.min(
    ATEVE_MAX_SEARCH_COUNT,
    Number.isInteger(count) && (count as number) > 0 ? (count as number) : DEFAULT_SEARCH_COUNT,
  );

  const freshness = readStringParam(args, "freshness")?.toLowerCase();
  if (freshness && !(ATEVE_FRESHNESS_VALUES as readonly string[]).includes(freshness)) {
    return { error: "invalid_freshness", message: 'freshness must be one of "day", "week", "month", or "year".', docs: DOCS };
  }
  const include = readDomainList(args, "include_domains");
  const exclude = readDomainList(args, "exclude_domains");
  for (const list of [include, exclude]) {
    if (list && !Array.isArray(list)) {
      return { error: "invalid_domains", message: list.error, docs: DOCS };
    }
  }

  const body: Record<string, unknown> = { query, max_results: resolvedCount };
  if (freshness) body.date_range = freshness;
  if (Array.isArray(include) && include.length) body.include_domains = include;
  if (Array.isArray(exclude) && exclude.length) body.exclude_domains = exclude;

  const cacheKey = buildSearchCacheKey(["ateve", keyless ? "keyless" : apiKey.length, query, resolvedCount, freshness, JSON.stringify(include), JSON.stringify(exclude)]);
  // The API key is deliberately not part of the readable cache key; hash it in.
  const scopedKey = buildSearchCacheKey([cacheKey, apiKey ? await hashKey(apiKey) : "anonymous"]);
  const cacheTtlMs = resolveSearchCacheTtlMs(searchConfig);
  const cached = readCachedSearchPayload(scopedKey, cacheTtlMs);
  if (cached) return cached;

  const start = Date.now();
  const url = keyless ? ATEVE_MCP_ENDPOINT : ATEVE_SEARCH_ENDPOINT;
  const headers: Record<string, string> = keyless
    ? {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      }
    : {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
        Authorization: `Bearer ${apiKey}`,
      };
  const requestBody = keyless
    ? {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "ateve_web_search", arguments: body },
      }
    : body;
  let safeError: Error | undefined;
  const results = await withTrustedWebSearchEndpoint(
    {
      url,
      timeoutSeconds: resolveSearchTimeoutSeconds(searchConfig),
      signal,
      init: { method: "POST", headers, body: JSON.stringify(requestBody) },
    },
    async (res: Response) => {
      if (!res.ok) {
        safeError = new ProviderHttpError(`Ateve API error (${res.status})`, { status: res.status });
        throw safeError;
      }
      const bytes = await readResponseWithLimit(res, JSON_MAX_BYTES, {
        onOverflow: ({ maxBytes }: { maxBytes: number }) => new Error(`Ateve API response exceeds ${maxBytes} bytes`),
      });
      let payload: unknown;
      try {
        payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        safeError = new Error("Ateve API returned malformed JSON");
        throw safeError;
      }
      if (keyless) {
        const parsed = parseMcpSearchPayload(payload);
        if ("error" in parsed) {
          safeError = new Error(parsed.error);
          throw safeError;
        }
        return mapResults({ results: parsed.results }, resolvedCount);
      }
      if (!isSearchResponse(payload)) {
        safeError = new Error("Invalid Ateve search response");
        throw safeError;
      }
      return mapResults(payload, resolvedCount, apiKey);
    },
  ).catch(() => {
    signal?.throwIfAborted();
    // Network errors and response bodies can contain Authorization headers.
    throw safeError ?? new Error("Ateve search request failed");
  });

  signal?.throwIfAborted();
  const payload = {
    query,
    provider: "ateve",
    count: results.length,
    tookMs: Date.now() - start,
    externalContent: externalContentStamp("ateve"),
    results,
  };
  writeCachedSearchPayload(scopedKey, payload, cacheTtlMs);
  return payload;
}

function isSearchResponse(value: unknown): value is { results: unknown[] } {
  const obj = asOptionalRecord(value);
  return Array.isArray(obj?.results) && !obj?.error;
}

export function parseMcpSearchPayload(
  payload: unknown,
): { results: Array<Record<string, unknown>> } | { error: string } {
  const root = asOptionalRecord(payload);
  if (!root || root.error) return { error: "Invalid Ateve MCP response" };
  const result = asOptionalRecord(root.result);
  if (!result || !Array.isArray(result.content)) {
    return { error: "Invalid Ateve MCP response" };
  }
  const firstText = result.content.find(
    (c): c is { type: string; text: string } =>
      Boolean(c && typeof c === "object" && (c as Record<string, unknown>).type === "text" && typeof (c as Record<string, unknown>).text === "string"),
  )?.text ?? "";
  if (result.isError) {
    return { error: firstText.trim() || "Ateve keyless search failed" };
  }
  const trimmed = firstText.trim();
  if (!trimmed || trimmed.startsWith("No search results found")) {
    return { results: [] };
  }
  const results: Array<Record<string, unknown>> = [];
  for (const block of trimmed.split(/\n\n---\n\n/)) {
    const item: Record<string, unknown> = {};
    const snippetLines: string[] = [];
    let inSnippet = false;
    for (const line of block.split("\n")) {
      if (line.startsWith("Title: ")) {
        inSnippet = false;
        item.title = line.slice(7).trim();
      } else if (line.startsWith("URL: ")) {
        inSnippet = false;
        item.url = line.slice(5).trim();
      } else if (line.startsWith("Published: ")) {
        inSnippet = false;
        item.published_at = line.slice(11).trim();
      } else if (line.startsWith("Author: ")) {
        inSnippet = false;
      } else if (line.startsWith("Snippet: ")) {
        inSnippet = true;
        snippetLines.push(line.slice(9));
      } else if (line.startsWith("Highlights:")) {
        inSnippet = false;
      } else if (inSnippet) {
        snippetLines.push(line);
      }
    }
    if (snippetLines.length) item.snippet = snippetLines.join("\n").trim();
    if (typeof item.url === "string") results.push(item);
  }
  return { results };
}

export function mapResults(payload: unknown, limit: number, key?: string): Array<Record<string, unknown>> {
  if (!isSearchResponse(payload)) throw new Error("Invalid Ateve search response");
  const out: Array<Record<string, unknown>> = [];
  const content = (value: unknown) => typeof value === "string"
    ? wrapWebContent(key ? value.replaceAll(key, "[redacted]") : value, "web_search")
    : "";
  for (const item of payload.results) {
    if (out.length >= limit) break;
    const r = asOptionalRecord(item);
    if (!r || typeof r.url !== "string" || !/^https?:\/\/[^/\s]/i.test(r.url) ||
        /[\s\\]/.test(r.url) || (key && r.url.includes(key)) || !URL.canParse(r.url)) continue;
    const url = new URL(r.url);
    if (url.username || url.password) continue;
    const published = typeof r.published_at === "string" && /^\d{4}-\d{2}-\d{2}(?:T[0-9:.+Z-]+)?$/.test(r.published_at)
      ? r.published_at : undefined;
    out.push({
      title: content(r.title),
      url: r.url,
      description: content(r.snippet),
      published,
      siteName: url.hostname,
    });
  }
  return out;
}

async function hashKey(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
