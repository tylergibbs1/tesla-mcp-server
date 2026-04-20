import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { getNestedValue } from "../util.js";

export function registerQueryVehicleField(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "query_vehicle_field",
    {
      title: "Query Vehicle Field",
      description:
        "Read a single field from the vehicle data by dotted path. Use for niche values not included in the get_vehicle_status summary.\n\n" +
        "For general status (battery, climate, location, lock state), use get_vehicle_status instead — it's more efficient. " +
        "This tool is for the long tail: tire pressures, individual seat heater levels, charge energy added, etc. Read-only.\n\n" +
        "Common paths: climate_state.seat_heater_left, vehicle_state.tpms_pressure_fl, " +
        "charge_state.charge_energy_added, vehicle_state.tpms_pressure_fr",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        field_path: z
          .string()
          .describe(
            'Dotted path into vehicle_data. Format: "section.field_name". ' +
            'Examples: "vehicle_state.tpms_pressure_fl", "climate_state.seat_heater_left", ' +
            '"charge_state.charge_energy_added". Use get_vehicle_status with detail=full to discover available paths.'
          ),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ vehicle_tag, field_path }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);

      // Determine which endpoint to request based on the top-level key
      const topKey = field_path.split(".")[0];
      const endpoints = topKey || "charge_state;climate_state;drive_state;vehicle_state;vehicle_config";

      const data = await api.getVehicleData(tag, endpoints);
      const value = getNestedValue(data, field_path);

      if (value === undefined) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Field "${field_path}" not found. Path format is "section.field" (e.g., "vehicle_state.tpms_pressure_fl"). ` +
                `Call get_vehicle_status with detail='full' and section='all' to see all available field names.`,
            },
          ],
          isError: true,
        };
      }

      const formatted =
        typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);

      return {
        content: [
          {
            type: "text" as const,
            text: `${field_path}: ${formatted}`,
          },
        ],
      };
    }
  );
}
