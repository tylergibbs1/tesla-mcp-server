import { StdioServerTransport } from "@modelcontextprotocol/server";
import { loadConfig, loadTokens } from "../config.js";
import { TokenManager } from "../auth.js";
import { FleetApiClient } from "../api.js";
import { ProxyManager } from "../proxy.js";
import { createServer } from "../server.js";

export async function runServer(): Promise<void> {
  const config = loadConfig();
  const tokens = loadTokens(config.paths.tokenStore);

  if (!tokens) {
    console.error(
      "No tokens found. Run `tesla-mcp-server login` to authenticate first."
    );
    process.exit(1);
  }

  const tokenManager = new TokenManager(config, tokens);

  // Start the signing proxy
  const proxy = new ProxyManager(config);
  let proxyBaseUrl: string | null = null;

  try {
    await proxy.start();
    proxyBaseUrl = proxy.baseUrl;
    console.error("Signing proxy started.");
  } catch (err) {
    console.error(
      `Warning: Could not start signing proxy: ${err instanceof Error ? err.message : err}. ` +
        `Signed commands will not work. Data reads will still function.`
    );
  }

  const api = new FleetApiClient(config, tokenManager, proxyBaseUrl);
  const server = createServer(api);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Tesla MCP server running on stdio.");

  // Graceful shutdown
  const shutdown = () => {
    console.error("Shutting down...");
    proxy.stop();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
