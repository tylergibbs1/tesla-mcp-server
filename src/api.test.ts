import { describe, it, expect, vi, beforeEach } from "vitest";
import { FleetApiClient } from "./api.js";
import type { TeslaConfig } from "./types.js";
import type { TokenManager } from "./auth.js";

// Mock undici
vi.mock("undici", () => ({
  request: vi.fn(),
}));

function makeConfig(overrides?: Partial<TeslaConfig>): TeslaConfig {
  return {
    auth: {
      clientId: "test-client",
      clientSecretEnv: "TESLA_SECRET",
      region: "na",
      publicKeyDomain: "example.com",
    },
    paths: {
      privateKey: "/tmp/key.pem",
      tokenStore: "/tmp/tokens.json",
    },
    proxy: { bind: "127.0.0.1:4443" },
    defaults: { defaultVehicleTag: "" },
    ...overrides,
  };
}

function makeTokenManager(): TokenManager {
  return {
    getAccessToken: vi.fn().mockResolvedValue("test-token"),
    hasTokens: vi.fn().mockReturnValue(true),
  } as unknown as TokenManager;
}

describe("FleetApiClient.resolveVehicleTag", () => {
  let mockRequest: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const undici = await import("undici");
    mockRequest = undici.request as unknown as ReturnType<typeof vi.fn>;
  });

  it("returns explicit tag when provided", async () => {
    const api = new FleetApiClient(makeConfig(), makeTokenManager(), null);
    const tag = await api.resolveVehicleTag("MY-VIN");
    expect(tag).toBe("MY-VIN");
  });

  it("returns default vehicle tag from config", async () => {
    const config = makeConfig({
      defaults: { defaultVehicleTag: "default-vin" },
    });
    const api = new FleetApiClient(config, makeTokenManager(), null);
    const tag = await api.resolveVehicleTag();
    expect(tag).toBe("default-vin");
  });

  it("returns single vehicle ID when only one car on account", async () => {
    mockRequest.mockResolvedValueOnce({
      statusCode: 200,
      body: {
        json: () =>
          Promise.resolve({
            response: [
              {
                id: 12345,
                vehicle_id: 67890,
                vin: "5YJ3E1EA1PF000001",
                display_name: "Red Model 3",
                state: "online",
              },
            ],
          }),
      },
    });

    const api = new FleetApiClient(makeConfig(), makeTokenManager(), null);
    const tag = await api.resolveVehicleTag();
    expect(tag).toBe("12345");
  });

  it("throws when multiple vehicles and no tag given", async () => {
    mockRequest.mockResolvedValueOnce({
      statusCode: 200,
      body: {
        json: () =>
          Promise.resolve({
            response: [
              { id: 1, vehicle_id: 1, vin: "VIN1", display_name: "Car 1", state: "online" },
              { id: 2, vehicle_id: 2, vin: "VIN2", display_name: "Car 2", state: "asleep" },
            ],
          }),
      },
    });

    const api = new FleetApiClient(makeConfig(), makeTokenManager(), null);
    await expect(api.resolveVehicleTag()).rejects.toThrow("Multiple vehicles");
  });

  it("throws when no vehicles on account", async () => {
    mockRequest.mockResolvedValueOnce({
      statusCode: 200,
      body: {
        json: () => Promise.resolve({ response: [] }),
      },
    });

    const api = new FleetApiClient(makeConfig(), makeTokenManager(), null);
    await expect(api.resolveVehicleTag()).rejects.toThrow("No vehicles");
  });
});
