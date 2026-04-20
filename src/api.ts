import { request, Agent } from "undici";
import type { TokenManager } from "./auth.js";
import type { TeslaConfig, VehicleData, VehicleListEntry, VehicleState } from "./types.js";
import { getFleetApiBase } from "./auth.js";

/** Milliseconds to wait between wake-up polls. */
const WAKE_POLL_INTERVAL = 2000;
/** Maximum time to wait for a vehicle to come online after waking. */
const WAKE_TIMEOUT = 30_000;

export class FleetApiClient {
  private readonly baseUrl: string;
  private readonly proxyDispatcher: Agent | undefined;

  constructor(
    private readonly config: TeslaConfig,
    private readonly tokenManager: TokenManager,
    private readonly proxyBaseUrl: string | null
  ) {
    this.baseUrl = getFleetApiBase(config);

    if (this.proxyBaseUrl) {
      // The signing proxy runs on localhost with a self-signed TLS cert.
      // Node v25+ ignores the `ca` connect option for self-signed certs,
      // so we pin to localhost and skip server cert verification for this
      // loopback-only connection.
      this.proxyDispatcher = new Agent({
        connect: { rejectUnauthorized: false, servername: "localhost" },
      });
    }
  }

  async listVehicles(): Promise<VehicleListEntry[]> {
    const data = await this.get<{ response: RawVehicle[] }>("/api/1/vehicles");
    return data.response.map((v) => ({
      id: v.id,
      vehicleId: v.vehicle_id,
      vin: v.vin,
      displayName: v.display_name,
      state: v.state as VehicleState,
    }));
  }

  async getVehicleData(
    vehicleTag: string,
    endpoints?: string
  ): Promise<VehicleData> {
    const query = endpoints ? `?endpoints=${encodeURIComponent(endpoints)}` : "";
    const data = await this.get<{ response: VehicleData }>(
      `/api/1/vehicles/${vehicleTag}/vehicle_data${query}`
    );
    return data.response;
  }

  async wakeUp(vehicleTag: string): Promise<void> {
    await this.post(`/api/1/vehicles/${vehicleTag}/wake_up`, {});
    const deadline = Date.now() + WAKE_TIMEOUT;
    while (Date.now() < deadline) {
      const vehicles = await this.listVehicles();
      const v = vehicles.find(
        (v) => v.vin === vehicleTag || String(v.id) === vehicleTag
      );
      if (v?.state === "online") return;
      await sleep(WAKE_POLL_INTERVAL);
    }
    throw new Error(`Vehicle ${vehicleTag} did not wake within ${WAKE_TIMEOUT / 1000}s.`);
  }

  async ensureAwake(vehicleTag: string): Promise<void> {
    const vehicles = await this.listVehicles();
    const v = vehicles.find(
      (v) => v.vin === vehicleTag || String(v.id) === vehicleTag
    );
    if (!v) {
      const available = vehicles.map((v) => `${v.displayName} (VIN: ${v.vin}, ID: ${v.id})`).join(", ");
      throw new Error(
        `Vehicle "${vehicleTag}" not found. Available vehicles: ${available || "none"}. ` +
        `Use list_vehicles to see all vehicles on this account.`
      );
    }
    if (v.state === "online") return;
    await this.wakeUp(vehicleTag);
  }

  async sendCommand(
    vehicleTag: string,
    command: string,
    body: Record<string, unknown> = {}
  ): Promise<CommandResult> {
    await this.ensureAwake(vehicleTag);

    if (this.proxyBaseUrl) {
      return this.postViaProxy(vehicleTag, command, body);
    }
    // Fallback: direct (works for some commands that don't require signing)
    const data = await this.post<{ response: CommandResult }>(
      `/api/1/vehicles/${vehicleTag}/command/${command}`,
      body
    );
    return data.response;
  }

  private async postViaProxy(
    vehicleTag: string,
    command: string,
    body: Record<string, unknown>
  ): Promise<CommandResult> {
    const token = await this.tokenManager.getAccessToken();
    const url = `${this.proxyBaseUrl}/api/1/vehicles/${vehicleTag}/command/${command}`;

    const { statusCode, body: respBody } = await request(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      dispatcher: this.proxyDispatcher,
    });

    const json = (await respBody.json()) as Record<string, unknown>;

    if (statusCode === 422) {
      const errMsg = (json["error"] as string) ?? "";
      if (errMsg.includes("not_paired") || errMsg.includes("unsigned")) {
        const pairingUrl = `https://tesla.com/_ak/${this.config.auth.publicKeyDomain}`;
        throw new Error(
          `Virtual key not paired to this vehicle. Open this link on your phone with the Tesla app installed to pair: ${pairingUrl}`
        );
      }
    }

    if (statusCode >= 400) {
      throw new Error(
        `Command ${command} failed (${statusCode}): ${JSON.stringify(json)}`
      );
    }

    const resp = json["response"] as CommandResult | undefined;
    return resp ?? { result: true, reason: "" };
  }

  /** Resolve a vehicle tag, defaulting to the single car on the account or the configured default. */
  async resolveVehicleTag(tag?: string): Promise<string> {
    if (tag) return tag;

    if (this.config.defaults.defaultVehicleTag) {
      return this.config.defaults.defaultVehicleTag;
    }

    const vehicles = await this.listVehicles();
    if (vehicles.length === 0) {
      throw new Error("No vehicles found on this Tesla account.");
    }
    if (vehicles.length === 1) {
      return vehicles[0].vin;
    }
    throw new Error(
      `Multiple vehicles found. Specify vehicle_tag. Available: ${vehicles
        .map((v) => `${v.displayName} (${v.vin})`)
        .join(", ")}`
    );
  }

  private async get<T>(path: string): Promise<T> {
    const token = await this.tokenManager.getAccessToken();
    const { statusCode, body } = await request(`${this.baseUrl}${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });

    const json = (await body.json()) as Record<string, unknown>;

    if (statusCode === 429) {
      throw new Error("Tesla API rate limit reached. Please wait before retrying.");
    }
    if (statusCode >= 400) {
      throw new Error(
        `Fleet API GET ${path} failed (${statusCode}): ${JSON.stringify(json)}`
      );
    }
    return json as T;
  }

  private async post<T>(path: string, data: unknown): Promise<T> {
    const token = await this.tokenManager.getAccessToken();
    const { statusCode, body } = await request(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });

    const json = (await body.json()) as Record<string, unknown>;

    if (statusCode === 429) {
      throw new Error("Tesla API rate limit reached. Please wait before retrying.");
    }
    if (statusCode >= 400) {
      throw new Error(
        `Fleet API POST ${path} failed (${statusCode}): ${JSON.stringify(json)}`
      );
    }
    return json as T;
  }
}

interface RawVehicle {
  id: number;
  vehicle_id: number;
  vin: string;
  display_name: string;
  state: string;
  [key: string]: unknown;
}

export interface CommandResult {
  result: boolean;
  reason: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
