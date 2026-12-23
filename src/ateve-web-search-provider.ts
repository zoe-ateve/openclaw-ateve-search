import { createLazyRuntimeModule } from "openclaw/plugin-sdk/lazy-runtime";
import {
  createWebSearchProviderContractFields,
  type WebSearchProviderPlugin,
} from "openclaw/plugin-sdk/provider-web-search-contract";

export const ATEVE_CREDENTIAL_PATH = "plugins.entries.ateve.config.webSearch.apiKey";
export const ATEVE_MAX_SEARCH_COUNT = 100;
export const ATEVE_FRESHNESS_VALUES = ["day", "week", "month", "year"] as const;

const loadRuntime = createLazyRuntimeModule(() => import("./ateve-web-search-runtime.js"));

const AteveSearchSchema = {
  type: "object",
  properties: {
    query: { type: "string", description: "Search query string." },
    count: {
      type: "integer",
      description: `Number of results to return (1-${ATEVE_MAX_SEARCH_COUNT}).`,
      minimum: 1,
      maximum: ATEVE_MAX_SEARCH_COUNT,
    },
    freshness: {
      type: "string",
      enum: [...ATEVE_FRESHNESS_VALUES],
      description: 'Filter by time: "day", "week", "month", or "year".',
    },
    include_domains: {
      type: "array",
      items: { type: "string" },
      description: "Only return results from these host names, for example openai.com.",
    },
    exclude_domains: {
      type: "array",
      items: { type: "string" },
      description: "Exclude results from these host names.",
    },
  },
  additionalProperties: false,
} satisfies Record<string, unknown>;

export function createAteveWebSearchProvider(): WebSearchProviderPlugin {
  return {
    id: "ateve",
    label: "Ateve Search",
    hint: "Ranked web results with source URLs and snippets",
    onboardingScopes: ["text-inference"],
    credentialLabel: "Ateve API key",
    envVars: ["ATEVE_API_KEY"],
    placeholder: "Ateve API key",
    signupUrl: "https://ateve.ai/keys",
    docsUrl: "https://docs.ateve.ai/search/search-api-guide",
    // Sort last and decline automatic selection even if a key is present.
    autoDetectOrder: 900,
    credentialPath: ATEVE_CREDENTIAL_PATH,
    ...createWebSearchProviderContractFields({
      credentialPath: ATEVE_CREDENTIAL_PATH,
      searchCredential: { type: "scoped", scopeId: "ateve" },
      configuredCredential: { pluginId: "ateve" },
      selectionPluginId: "ateve",
    }),
    createTool: (ctx) => ctx.searchConfig?.provider !== "ateve" ? null : ({
      description:
        "Search the web using Ateve. Returns ranked results with titles, source URLs and snippets. Supports time and domain filters.",
      parameters: AteveSearchSchema,
      execute: async (args, context) => {
        context?.signal?.throwIfAborted();
        const { executeAteveWebSearchProviderTool } = await loadRuntime();
        return await executeAteveWebSearchProviderTool(ctx, args, context?.signal);
      },
    }),
  };
}
