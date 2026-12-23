// Minimal ambient types for OpenClaw SDK subpaths that ship without .d.ts files.
declare module "openclaw/plugin-sdk/provider-web-search-contract" {
  export type WebSearchProviderPlugin = {
    id: string;
    createTool: (ctx: { config?: Record<string, unknown>; searchConfig?: Record<string, unknown> }) => {
      description: string;
      parameters: Record<string, unknown>;
      execute: (args: Record<string, unknown>, context?: { signal?: AbortSignal }) => Promise<unknown>;
    } | null;
    [key: string]: unknown;
  };
  export function createWebSearchProviderContractFields(options: Record<string, unknown>): Record<string, unknown>;
}
declare module "openclaw/plugin-sdk/provider-web-search" {
  export type SearchConfigRecord = Record<string, any>;
  export const DEFAULT_SEARCH_COUNT: number;
  export function buildSearchCacheKey(parts: unknown[]): string;
  export function externalContentStamp(provider: string): Record<string, unknown>;
  export function mergeScopedSearchConfig(base: unknown, scope: string, plugin: unknown): unknown;
  export function readCachedSearchPayload(key: string, ttlMs: number): Record<string, unknown> | undefined;
  export function readPositiveIntegerParam(args: Record<string, unknown>, key: string, opts?: Record<string, unknown>): number | undefined;
  export function readStringParam(args: Record<string, unknown>, key: string, opts?: { required?: boolean }): string;
  export function readWebSearchApiKey(value: unknown, path: string, envVars: string[]): string | undefined;
  export function resolveProviderWebSearchPluginConfig(config: unknown, id: string): unknown;
  export function resolveSearchCacheTtlMs(config: unknown): number;
  export function resolveSearchTimeoutSeconds(config: unknown): number;
  export function withTrustedWebSearchEndpoint<T>(opts: Record<string, unknown>, fn: (res: Response) => Promise<T>): Promise<T>;
  export function wrapWebContent(text: string, source?: string): string;
  export function writeCachedSearchPayload(key: string, payload: unknown, ttlMs: number): void;
}
declare module "openclaw/plugin-sdk/provider-http" {
  export class ProviderHttpError extends Error { constructor(message: string, opts?: { status?: number }); }
  export function readProviderResponseErrorText(res: Response, limit: number, headers: Record<string, string>, signal?: AbortSignal): Promise<string>;
}
declare module "openclaw/plugin-sdk/response-limit-runtime" {
  export function readResponseWithLimit(res: Response, max: number, opts: { onOverflow: (info: { maxBytes: number }) => Error }): Promise<Uint8Array>;
}
declare module "openclaw/plugin-sdk/string-coerce-runtime" {
  export function asOptionalRecord(value: unknown): Record<string, any> | undefined;
}
