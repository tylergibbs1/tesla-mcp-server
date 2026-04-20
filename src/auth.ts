import { request } from "undici";
import type { TeslaConfig, TokenData } from "./types.js";
import { FLEET_API_REGIONS } from "./types.js";
import { loadTokens, saveTokens } from "./config.js";

const AUTH_BASE = "https://auth.tesla.com";
const TOKEN_ENDPOINT = `${AUTH_BASE}/oauth2/v3/token`;

/** Buffer in ms before actual expiry to trigger a refresh. */
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

export class TokenManager {
  private tokens: TokenData | null;
  private refreshing: Promise<TokenData> | null = null;

  constructor(
    private readonly config: TeslaConfig,
    tokens: TokenData | null
  ) {
    this.tokens = tokens;
  }

  async getAccessToken(): Promise<string> {
    if (this.tokens && Date.now() < this.tokens.expiresAt - REFRESH_BUFFER_MS) {
      return this.tokens.accessToken;
    }

    if (!this.tokens?.refreshToken) {
      throw new Error(
        "No refresh token available. Run `tesla-mcp-server login` to authenticate."
      );
    }

    // Deduplicate concurrent refresh attempts
    if (!this.refreshing) {
      this.refreshing = this.refresh(this.tokens.refreshToken);
    }

    try {
      this.tokens = await this.refreshing;
      return this.tokens.accessToken;
    } finally {
      this.refreshing = null;
    }
  }

  private async refresh(refreshToken: string): Promise<TokenData> {
    const clientSecret = process.env[this.config.auth.clientSecretEnv];
    if (!clientSecret) {
      throw new Error(
        `Environment variable ${this.config.auth.clientSecretEnv} is not set.`
      );
    }

    const { statusCode, body } = await request(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: this.config.auth.clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }).toString(),
    });

    const json = (await body.json()) as Record<string, unknown>;

    if (statusCode !== 200) {
      const errMsg = (json["error_description"] as string) ?? JSON.stringify(json);
      throw new Error(`Token refresh failed (${statusCode}): ${errMsg}`);
    }

    const tokens: TokenData = {
      accessToken: json["access_token"] as string,
      refreshToken: (json["refresh_token"] as string) ?? refreshToken,
      expiresAt: Date.now() + ((json["expires_in"] as number) ?? 3600) * 1000,
    };

    saveTokens(this.config.paths.tokenStore, tokens);
    return tokens;
  }

  hasTokens(): boolean {
    return this.tokens !== null;
  }
}

export function buildAuthorizeUrl(config: TeslaConfig, callbackPort: number): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.auth.clientId,
    redirect_uri: `http://localhost:${callbackPort}/callback`,
    scope: "openid offline_access vehicle_device_data vehicle_cmds vehicle_charging_cmds",
    state: crypto.randomUUID(),
  });
  return `${AUTH_BASE}/oauth2/v3/authorize?${params}`;
}

export async function exchangeCode(
  config: TeslaConfig,
  code: string,
  callbackPort: number
): Promise<TokenData> {
  const clientSecret = process.env[config.auth.clientSecretEnv];
  if (!clientSecret) {
    throw new Error(
      `Environment variable ${config.auth.clientSecretEnv} is not set.`
    );
  }

  const { statusCode, body } = await request(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.auth.clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: `http://localhost:${callbackPort}/callback`,
    }).toString(),
  });

  const json = (await body.json()) as Record<string, unknown>;

  if (statusCode !== 200) {
    const errMsg = (json["error_description"] as string) ?? JSON.stringify(json);
    throw new Error(`Token exchange failed (${statusCode}): ${errMsg}`);
  }

  return {
    accessToken: json["access_token"] as string,
    refreshToken: json["refresh_token"] as string,
    expiresAt: Date.now() + ((json["expires_in"] as number) ?? 3600) * 1000,
  };
}

export function getFleetApiBase(config: TeslaConfig): string {
  return FLEET_API_REGIONS[config.auth.region];
}
