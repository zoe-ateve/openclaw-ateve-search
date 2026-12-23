import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createAteveWebSearchProvider } from "./src/ateve-web-search-provider.js";

export default definePluginEntry({
  id: "ateve",
  name: "Ateve Search",
  description: "Ateve web search provider for web_search",
  register(api) {
    // The SDK ships no type declarations for the provider-web-search subpaths, so the
    // provider type is declared locally (src/sdk-modules.d.ts). The host validates the shape.
    api.registerWebSearchProvider(createAteveWebSearchProvider() as never);
  },
});
