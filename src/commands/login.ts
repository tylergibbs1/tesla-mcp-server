import { createServer as createHttpServer } from "node:http";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import {
  loadConfig,
  saveTokens,
  writeDefaultConfig,
  getConfigPath,
} from "../config.js";
import { buildAuthorizeUrl, exchangeCode } from "../auth.js";
import type { Region } from "../types.js";
import { generateKeyPair } from "./pair.js";

const CALLBACK_PORT = 8787;

export async function runLogin(): Promise<void> {
  let config;

  try {
    config = loadConfig();
    console.log(`Using existing config at ${getConfigPath()}`);
  } catch {
    console.log("No config found. Let's set one up.\n");
    config = await interactiveSetup();
  }

  // Generate key pair if it doesn't exist
  if (!existsSync(config.paths.privateKey)) {
    console.log("\nGenerating EC key pair for signed commands...");
    generateKeyPair(config.paths.privateKey);
  }

  // Start OAuth flow
  const authorizeUrl = buildAuthorizeUrl(config, CALLBACK_PORT);
  console.log(`\nOpen this URL in your browser to authenticate:\n\n  ${authorizeUrl}\n`);
  console.log(`Waiting for callback on http://localhost:${CALLBACK_PORT}/callback ...\n`);

  const code = await waitForCallback();

  console.log("Exchanging authorization code for tokens...");
  const tokens = await exchangeCode(config, code, CALLBACK_PORT);
  saveTokens(config.paths.tokenStore, tokens);
  console.log(`\nTokens saved to ${config.paths.tokenStore}`);
  console.log("Login complete. Run `tesla-mcp-server pair` to set up virtual key pairing.");
}

function waitForCallback(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createHttpServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://localhost:${CALLBACK_PORT}`);

      if (url.pathname !== "/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");

      if (error) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(`<h1>Authentication Failed</h1><p>${error}</p>`);
        server.close();
        reject(new Error(`OAuth error: ${error}`));
        return;
      }

      if (!code) {
        res.writeHead(400, { "Content-Type": "text/html" });
        res.end("<h1>Missing authorization code</h1>");
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(
        "<h1>Authentication Successful</h1><p>You can close this window and return to the terminal.</p>"
      );
      server.close();
      resolve(code);
    });

    server.listen(CALLBACK_PORT, "127.0.0.1", () => {
      // Listening
    });

    server.on("error", (err) => {
      reject(
        new Error(
          `Could not start callback server on port ${CALLBACK_PORT}: ${err.message}`
        )
      );
    });
  });
}

async function interactiveSetup() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string): Promise<string> =>
    new Promise((resolve) => rl.question(q, resolve));

  const clientId = await ask("Tesla Fleet API client_id: ");
  const clientSecretEnv = await ask(
    "Environment variable name for client_secret [TESLA_CLIENT_SECRET]: "
  );
  const region = (await ask("Region (na/eu/cn) [na]: ")) || "na";
  const publicKeyDomain = await ask("Your public domain for the public key: ");

  rl.close();

  if (!clientId || !publicKeyDomain) {
    throw new Error("client_id and public_key_domain are required.");
  }

  writeDefaultConfig({
    clientId,
    clientSecretEnv: clientSecretEnv || "TESLA_CLIENT_SECRET",
    region: region as Region,
    publicKeyDomain,
  });

  console.log(`\nConfig written to ${getConfigPath()}`);
  return loadConfig();
}
