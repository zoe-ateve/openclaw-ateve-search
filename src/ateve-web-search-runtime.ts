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
const ATEVE_MAX_QUERY_LENGTH = 2000;
const ATEVE_MAX_DOMAINS = 300;
const DOCS = "https://docs.ateve.ai/search/search-api-guide";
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
  if (!apiKey) {
    return {
      error: "missing_ateve_api_key",
      message: `web_search (ateve) needs an Ateve API key. Set ATEVE_API_KEY in the Gateway environment, or configure ${ATEVE_CREDENTIAL_PATH}.`,
      docs: DOCS,
    };
  }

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

  const cacheKey = buildSearchCacheKey(["ateve", apiKey.length, query, resolvedCount, freshness, JSON.stringify(include), JSON.stringify(exclude)]);
  // The API key is deliberately not part of the readable cache key; hash it in.
  const scopedKey = buildSearchCacheKey([cacheKey, await hashKey(apiKey)]);
  const cacheTtlMs = resolveSearchCacheTtlMs(searchConfig);
  const cached = readCachedSearchPayload(scopedKey, cacheTtlMs);
  if (cached) return cached;

  const start = Date.now();
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    "User-Agent": "ateve-openclaw/0.1.2",
    Authorization: `Bearer ${apiKey}`,
  };
  let safeError: Error | undefined;
  const results = await withTrustedWebSearchEndpoint(
    {
      url: ATEVE_SEARCH_ENDPOINT,
      timeoutSeconds: resolveSearchTimeoutSeconds(searchConfig),
      signal,
      init: { method: "POST", headers, body: JSON.stringify(body) },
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
