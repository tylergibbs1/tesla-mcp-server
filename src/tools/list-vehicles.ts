import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";

export function registerListVehicles(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "list_vehicles",
    {
      title: "List Vehicles",
      description:
        "List all Tesla vehicles on the account with display name, VIN, and state (online, asleep, offline). " +
        "Use this first when the user has multiple vehicles to get the VIN for other tools. " +
        "For detailed status of a single vehicle, use get_vehicle_status instead.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      const vehicles = await api.listVehicles();

      if (vehicles.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No vehicles found on this Tesla account." }],
        };
      }

      const lines = vehicles.map(
        (v) => `${v.displayName} | VIN: ${v.vin} | State: ${v.state}`
      );

      return {
        content: [{ type: "text" as const, text: lines.join("\n") }],
      };
    }
  );
}
