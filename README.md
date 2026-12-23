# Ateve Search for OpenClaw

Real-time web search provider plugin for [OpenClaw](https://github.com/openclaw/openclaw), powered by the [Ateve Search API](https://docs.ateve.ai/search/search-api-guide).

- **1,000 free Search API requests/day** — get an API key at [ateve.ai/keys](https://ateve.ai/keys) ([pricing](https://ateve.ai/pricing))
- **Built for AI agents** — ranked web results with titles, URLs, clean snippets, and publication timestamps
- **Native filtering** — supports time freshness (`day`, `week`, `month`, `year`) and domain allow/block lists (`include_domains`, `exclude_domains`)

## Example Search Result

When your OpenClaw agent runs `web_search` with Ateve:

```json
{
  "query": "OpenClaw plugin SDK web search provider",
  "provider": "ateve",
  "count": 3,
  "tookMs": 284,
  "results": [
    {
      "title": "Web Search Tools — OpenClaw Docs",
      "url": "https://docs.openclaw.ai/tools/web",
      "description": "Configure web_search providers, API keys, freshness filters, and plugin extensions in OpenClaw.",
      "published": "2026-12-10T00:00:00Z",
      "siteName": "docs.openclaw.ai"
    }
  ]
}
```

## Quick Start

### 1. Install from ClawHub

```bash
openclaw plugins install clawhub:@zoe-ateve/openclaw-ateve-search
openclaw gateway restart
```

> Also available on ClawHub at [clawhub.ai/zoe-ateve/plugins/ateve](https://clawhub.ai/zoe-ateve/plugins/ateve).

### 2. Add your Ateve API key

Create a free key (1,000 requests/day) at **[ateve.ai/keys](https://ateve.ai/keys)** and add it to `~/.openclaw/.env`:

```env
ATEVE_API_KEY=your-ateve-api-key
```

Or configure it interactively:

```bash
openclaw configure --section web
```

### 3. Select Ateve (optional if no other search key is set)

If you have multiple web search providers configured, set Ateve explicitly in your OpenClaw config:

```json5
{
  tools: {
    web: {
      search: {
        provider: "ateve",
      },
    },
  },
}
```

Verify the plugin is active:

```bash
openclaw plugins inspect ateve --runtime --json
```

## Tool Parameters

| Parameter | Type | Description |
| --- | --- | --- |
| `query` | `string` (required) | Search query string (up to 2,000 characters) |
| `count` | `integer` | Number of results to return (`1`–`100`) |
| `freshness` | `string` | Time filter: `"day"`, `"week"`, `"month"`, or `"year"` |
| `include_domains` | `string[]` | Restrict results to specific hostnames (e.g. `["docs.openclaw.ai"]`) |
| `exclude_domains` | `string[]` | Exclude results from specific hostnames |

## Privacy & Security

- Each search sends only the query, optional filters, and your `ATEVE_API_KEY` to `https://api.ateve.ai/v1/search` via OpenClaw's guarded web-search fetch.
- Requests send `User-Agent: ateve-openclaw/0.1.1` for integration attribution. No user/device identifiers, telemetry calls, shell commands, or local file reads.
- Returned titles and snippets are wrapped with OpenClaw's untrusted external content boundary.

## Development

Requires Node 24.16+ (24.x) or Node 26.1+.

```bash
npm install
npm run typecheck && npm test && npm run build
```

To test a local tarball before publishing:

```bash
npm pack
openclaw plugins install npm-pack:./zoe-ateve-openclaw-ateve-search-0.1.1.tgz --force --accept-capabilities
```

MIT licensed.
