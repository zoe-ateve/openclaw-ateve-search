# Ateve Search for OpenClaw

Web search provider plugin for [OpenClaw](https://github.com/openclaw/openclaw), backed by the
[Ateve Search API](https://docs.ateve.ai/search/search-api-guide) (ranked results with titles, URLs and snippets).
Maintained by the Ateve team. Ateve's free tier includes 1,000 Search API requests per day ([pricing](https://ateve.ai/pricing)).

## Install

Use Node 24.16+ (24.x) or Node 26.1+. Review the local package and its web search capability before granting consent.

```bash
npm ci && npm run build && npm pack
openclaw plugins install npm-pack:./zoe-ateve-openclaw-ateve-search-0.1.1.tgz --force --accept-capabilities
openclaw plugins inspect ateve --runtime --json
```

This package is not published to npm or ClawHub. Create a key at <https://ateve.ai/keys>, then either export
`ATEVE_API_KEY` in the Gateway environment or set `plugins.entries.ateve.config.webSearch.apiKey`.
Select it explicitly:

```json5
{ tools: { web: { search: { provider: "ateve" } } } }
```

An API key alone does not opt you in. Set `tools.web.search.provider` to `ateve` to enable the tool.

## Tool parameters

`query`, `count` (1-100), `freshness` (`day|week|month|year`), `include_domains`, `exclude_domains`.

## Disclosure

Each search sends the query and your API key to `https://api.ateve.ai/v1/search` through OpenClaw's guarded web-search fetch.
The User-Agent header (`ateve-openclaw/0.1.1`) identifies the integration and version. No separate telemetry requests, shell commands, background processes or file reads. Results are marked as untrusted external content.

## Development

```bash
npm install
npm run typecheck && npm test && npm run build
```

Tests mock `fetch`; no live API calls are made. The SDK subpaths used here ship without type declarations, so minimal
ambient types live in `src/sdk-modules.d.ts`.

MIT licensed.
