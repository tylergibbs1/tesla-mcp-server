import { readFileSync, writeFileSync, chmodSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { homedir } from "node:os";
import TOML from "toml";
import type { TeslaConfig, TokenData, Region } from "./types.js";

const CONFIG_DIR = resolve(homedir(), ".config", "tesla-mcp");
const CONFIG_PATH = resolve(CONFIG_DIR, "config.toml");
const DEFAULT_TOKEN_PATH = resolve(CONFIG_DIR, "tokens.json");
const DEFAULT_KEY_PATH = resolve(CONFIG_DIR, "private-key.pem");

function expandHome(p: string): string {
  return p.startsWith("~") ? resolve(homedir(), p.slice(2)) : p;
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
}

export function getConfigDir(): string {
  return CONFIG_DIR;
}

export function getConfigPath(): string {
  return CONFIG_PATH;
}

export function loadConfig(): TeslaConfig {
  ensureDir(CONFIG_DIR);

  if (!existsSync(CONFIG_PATH)) {
    throw new Error(
      `Config file not found at ${CONFIG_PATH}. Run \`tesla-mcp-server login\` to set up.`
    );
  }

  const raw = readFileSync(CONFIG_PATH, "utf-8");
  const parsed = TOML.parse(raw) as Record<string, Record<string, unknown>>;

  const auth = parsed["auth"] ?? {};
  const paths = parsed["paths"] ?? {};
  const proxy = parsed["proxy"] ?? {};
  const defaults = parsed["defaults"] ?? {};

  const region = (auth["region"] as string) ?? "na";
  if (region !== "na" && region !== "eu" && region !== "cn") {
    throw new Error(`Invalid region "${region}". Must be na, eu, or cn.`);
  }

  return {
    auth: {
      clientId: requireString(auth, "client_id", "auth.client_id"),
      clientSecretEnv: (auth["client_secret_env"] as string) ?? "TESLA_CLIENT_SECRET",
      region: region as Region,
      publicKeyDomain: requireString(auth, "public_key_domain", "auth.public_key_domain"),
    },
    paths: {
      privateKey: expandHome((paths["private_key"] as string) ?? DEFAULT_KEY_PATH),
      tokenStore: expandHome((paths["token_store"] as string) ?? DEFAULT_TOKEN_PATH),
    },
    proxy: {
      bind: (proxy["bind"] as string) ?? "127.0.0.1:4443",
    },
    defaults: {
      defaultVehicleTag: (defaults["default_vehicle_tag"] as string) ?? "",
    },
  };
}

function requireString(
  obj: Record<string, unknown>,
  key: string,
  label: string
): string {
  const val = obj[key];
  if (typeof val !== "string" || val.length === 0) {
    throw new Error(`Missing required config value: ${label}`);
  }
  return val;
}

export function loadTokens(tokenPath: string): TokenData | null {
  if (!existsSync(tokenPath)) return null;
  const raw = readFileSync(tokenPath, "utf-8");
  const data = JSON.parse(raw) as Record<string, unknown>;
  if (
    typeof data["accessToken"] !== "string" ||
    typeof data["refreshToken"] !== "string" ||
    typeof data["expiresAt"] !== "number"
  ) {
    return null;
  }
  return data as unknown as TokenData;
}

export function saveTokens(tokenPath: string, tokens: TokenData): void {
  ensureDir(dirname(tokenPath));
  writeFileSync(tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  chmodSync(tokenPath, 0o600);
}

export function writeDefaultConfig(opts: {
  clientId: string;
  clientSecretEnv: string;
  region: Region;
  publicKeyDomain: string;
}): void {
  ensureDir(CONFIG_DIR);
  const content = `[auth]
client_id = "${opts.clientId}"
client_secret_env = "${opts.clientSecretEnv}"
region = "${opts.region}"
public_key_domain = "${opts.publicKeyDomain}"

[paths]
private_key = "${DEFAULT_KEY_PATH}"
token_store = "${DEFAULT_TOKEN_PATH}"

[proxy]
bind = "127.0.0.1:4443"

[defaults]
default_vehicle_tag = ""
`;
  writeFileSync(CONFIG_PATH, content, { mode: 0o600 });
}
