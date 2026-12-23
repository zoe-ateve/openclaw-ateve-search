# Ateve Search for OpenClaw

> Find two official Python sources that explain how Python 3.13 can run without the GIL. Search only python.org.

**Example search results** · Illustrative snippets. Live results may vary.

1. [What’s New In Python 3.13](https://docs.python.org/3.13/whatsnew/3.13.html)

   Python 3.13 introduces an experimental free-threaded build. The standard build still uses the GIL.
2. [PEP 703 – Making the Global Interpreter Lock Optional in CPython](https://peps.python.org/pep-0703/)

   The proposal explains how CPython can keep objects safe when multiple threads run in parallel.

**[1,000 free Search API requests per day](https://ateve.ai/pricing)** · [Get your API key](https://ateve.ai/keys)

## Install from ClawHub on OpenClaw 2026.12.18 or later

Save the key as `ATEVE_API_KEY` in your OpenClaw Gateway environment. Keep it out of chat and shell history.

Review the [plugin’s web search capability](https://clawhub.ai/zoe-ateve/plugins/ateve), then install it and select Ateve as your search provider.

```sh
openclaw plugins install @zoe-ateve/openclaw-ateve-search --accept-capabilities
openclaw config set tools.web.search.provider ateve
```

If the Gateway is running, run `openclaw gateway restart`. Start a new chat and try the question above. To check that the plugin loaded, run `openclaw plugins inspect ateve --runtime --json` and look for `loaded`.

## Refine a search

With more than one provider available, the explicit selection above keeps your choice predictable. Each domain list accepts up to 300 entries. Ask OpenClaw to return up to 100 results, restrict or exclude domains, or filter by the past day, week, month or year. For example, ask “Find three posts from the past month on blog.python.org and link to each one.”

## What gets sent

Each uncached search sends the query, search options and API key to `https://api.ateve.ai/v1/search`. The User-Agent identifies the plugin and version. The plugin sends no separate analytics requests. Treat search results as untrusted web content.

[Source code](https://github.com/zoe-ateve/openclaw-ateve-search) · [Search API guide](https://docs.ateve.ai/search/search-api-guide) · MIT

## Development

Requires Node 24.16+ (24.x) or Node 26.1+.

```bash
npm ci
npm run typecheck && npm test && npm run build
```
