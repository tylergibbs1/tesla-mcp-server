import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { saveTokens, loadTokens } from "./config.js";
import type { TokenData } from "./types.js";

describe("token storage", () => {
  const testDir = resolve(tmpdir(), `tesla-mcp-test-${Date.now()}`);
  const tokenPath = resolve(testDir, "tokens.json");

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it("saves and loads tokens", () => {
    const tokens: TokenData = {
      accessToken: "access-123",
      refreshToken: "refresh-456",
      expiresAt: Date.now() + 3600 * 1000,
    };

    saveTokens(tokenPath, tokens);
    const loaded = loadTokens(tokenPath);

    expect(loaded).toEqual(tokens);
  });

  it("returns null for missing token file", () => {
    expect(loadTokens(resolve(testDir, "nonexistent.json"))).toBeNull();
  });

  it("returns null for malformed token file", () => {
    writeFileSync(resolve(testDir, "bad.json"), '{"foo": "bar"}');
    expect(loadTokens(resolve(testDir, "bad.json"))).toBeNull();
  });

  it("sets restrictive permissions on token file", () => {
    const tokens: TokenData = {
      accessToken: "a",
      refreshToken: "b",
      expiresAt: 0,
    };

    saveTokens(tokenPath, tokens);

    const stat = statSync(tokenPath);
    // 0o600 = owner read/write only
    const mode = stat.mode & 0o777;
    expect(mode).toBe(0o600);
  });
});
