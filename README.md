# Ateve Search for OpenClaw

Web search provider plugin for [OpenClaw](https://github.com/openclaw/openclaw), backed by the
[Ateve Search API](https://docs.ateve.ai/search/search-api-guide) (ranked results with titles, URLs and snippets).
Maintained by the Ateve team. Ateve's free tier includes 1,000 Search API requests per day ([pricing](https://ateve.ai/pricing)).

## Install

```bash
npm install && npm run build && npm pack
openclaw plugins install npm-pack:./zoe-ateve-openclaw-ateve-search-0.1.0.tgz
```

This package is not published to npm or ClawHub. Create a key at <https://ateve.ai/keys>, then either export
`ATEVE_API_KEY` in the Gateway environment or set `plugins.entries.ateve.config.webSearch.apiKey`.
Select it explicitly:

```json5
{ tools: { web: { search: { provider: "ateve" } } } }
```

It is opt-in: it sorts after the bundled providers for auto-detection and does not change existing provider order or fallbacks.

## Tool parameters

`query`, `count` (1-100), `freshness` (`day|week|month|year`), `include_domains`, `exclude_domains`.

## Disclosure

Each search sends the query and your API key to `https://api.ateve.ai/v1/search` through OpenClaw's guarded web-search fetch.
No telemetry, shell commands, background processes or file reads. Results are marked as untrusted external content.

## Development

```bash
npm install
npm run typecheck && npm test && npm run build
```

Tests mock `fetch`; no live API calls are made. The SDK subpaths used here ship without type declarations, so minimal
ambient types live in `src/sdk-modules.d.ts`.

MIT licensed.
