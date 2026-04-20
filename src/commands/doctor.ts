import { existsSync } from "node:fs";
import { request } from "undici";
import { loadConfig, loadTokens, getConfigPath } from "../config.js";
import { getFleetApiBase, TokenManager } from "../auth.js";
import { FleetApiClient } from "../api.js";

interface Check {
  name: string;
  status: "pass" | "fail" | "warn";
  detail: string;
}

export async function runDoctor(): Promise<void> {
  const checks: Check[] = [];

  // 1. Config file
  try {
    const config = loadConfig();
    checks.push({ name: "Config file", status: "pass", detail: getConfigPath() });

    // 2. Client secret env var
    const secret = process.env[config.auth.clientSecretEnv];
    if (secret) {
      checks.push({
        name: "Client secret",
        status: "pass",
        detail: `${config.auth.clientSecretEnv} is set`,
      });
    } else {
      checks.push({
        name: "Client secret",
        status: "fail",
        detail: `${config.auth.clientSecretEnv} is not set in environment`,
      });
    }

    // 3. Private key
    if (existsSync(config.paths.privateKey)) {
      checks.push({
        name: "Private key",
        status: "pass",
        detail: config.paths.privateKey,
      });
    } else {
      checks.push({
        name: "Private key",
        status: "fail",
        detail: `Not found at ${config.paths.privateKey}. Run \`tesla-mcp-server pair\`.`,
      });
    }

    // 4. Tokens
    const tokens = loadTokens(config.paths.tokenStore);
    if (tokens) {
      const expired = Date.now() >= tokens.expiresAt;
      checks.push({
        name: "Tokens",
        status: expired ? "warn" : "pass",
        detail: expired
          ? "Access token expired (will refresh on next use)"
          : `Valid until ${new Date(tokens.expiresAt).toISOString()}`,
      });

      // 5. API connectivity
      try {
        const tokenManager = new TokenManager(config, tokens);
        const api = new FleetApiClient(config, tokenManager, null);
        const vehicles = await api.listVehicles();
        checks.push({
          name: "API connectivity",
          status: "pass",
          detail: `${vehicles.length} vehicle(s) found`,
        });

        for (const v of vehicles) {
          checks.push({
            name: `Vehicle: ${v.displayName}`,
            status: v.state === "online" ? "pass" : "warn",
            detail: `VIN: ${v.vin}, State: ${v.state}`,
          });
        }
      } catch (err) {
        checks.push({
          name: "API connectivity",
          status: "fail",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      checks.push({
        name: "Tokens",
        status: "fail",
        detail: `No tokens found at ${config.paths.tokenStore}. Run \`tesla-mcp-server login\`.`,
      });
    }

    // 6. Public key hosting check
    const pkUrl = `https://${config.auth.publicKeyDomain}/.well-known/appspecific/com.tesla.3p.public-key.pem`;
    try {
      const { statusCode } = await request(pkUrl, {
        method: "GET",
        headersTimeout: 5000,
        bodyTimeout: 5000,
      });
      if (statusCode === 200) {
        checks.push({
          name: "Public key hosted",
          status: "pass",
          detail: pkUrl,
        });
      } else {
        checks.push({
          name: "Public key hosted",
          status: "fail",
          detail: `${pkUrl} returned ${statusCode}`,
        });
      }
    } catch {
      checks.push({
        name: "Public key hosted",
        status: "warn",
        detail: `Could not reach ${pkUrl}`,
      });
    }
  } catch (err) {
    checks.push({
      name: "Config file",
      status: "fail",
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  // Print results
  console.log("\n=== Tesla MCP Server Doctor ===\n");
  for (const check of checks) {
    const icon = check.status === "pass" ? "[OK]" : check.status === "warn" ? "[!!]" : "[XX]";
    console.log(`  ${icon} ${check.name}: ${check.detail}`);
  }

  const failCount = checks.filter((c) => c.status === "fail").length;
  console.log(
    failCount === 0
      ? "\nAll checks passed."
      : `\n${failCount} check(s) failed. Fix the issues above and re-run.`
  );
}
