import { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "./api.js";
import { registerListVehicles } from "./tools/list-vehicles.js";
import { registerGetVehicleStatus } from "./tools/get-vehicle-status.js";
import { registerSetLockState } from "./tools/set-lock-state.js";
import { registerControlClimate } from "./tools/control-climate.js";
import { registerControlCharging } from "./tools/control-charging.js";
import { registerActuateTrunk } from "./tools/actuate-trunk.js";
import { registerLocateVehicle } from "./tools/locate-vehicle.js";
import { registerSendNavigation } from "./tools/send-navigation.js";
import { registerControlWindows } from "./tools/control-windows.js";
import { registerQueryVehicleField } from "./tools/query-vehicle-field.js";

export function createServer(api: FleetApiClient): McpServer {
  const server = new McpServer(
    {
      name: "tesla-mcp-server",
      version: "1.0.0",
    },
    {
      capabilities: { logging: {} },
      instructions:
        "Tesla vehicle control server. 10 tools for reading status and sending commands to Tesla vehicles via Fleet API.\n\n" +
        "Key behaviors:\n" +
        "- All command tools auto-wake the vehicle if asleep. No need to wake manually.\n" +
        "- If the account has one car, vehicle_tag can be omitted from all tools.\n" +
        "- If multiple cars, call list_vehicles first to get VINs, then pass vehicle_tag.\n" +
        "- For status, get_vehicle_status with default summary (~400 tokens) covers most questions.\n" +
        "- For niche data (tire pressure, seat heaters), use query_vehicle_field.\n" +
        "- Temperatures in all tools are Fahrenheit.\n\n" +
        "Not supported in v1: sentry mode, valet mode, PIN to drive, speed limits, media controls, " +
        "seat heaters (writable), charging schedules, remote start, HomeLink, software updates. " +
        "If asked, explain the feature is not yet available.",
    }
  );

  registerListVehicles(server, api);
  registerGetVehicleStatus(server, api);
  registerSetLockState(server, api);
  registerControlClimate(server, api);
  registerControlCharging(server, api);
  registerActuateTrunk(server, api);
  registerLocateVehicle(server, api);
  registerSendNavigation(server, api);
  registerControlWindows(server, api);
  registerQueryVehicleField(server, api);

  return server;
}
