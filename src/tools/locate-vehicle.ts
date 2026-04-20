import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

const LocateMethod = z.enum(["flash", "honk", "both"]);

export function registerLocateVehicle(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "locate_vehicle",
    {
      title: "Locate Vehicle",
      description:
        "Make the vehicle flash its lights, honk its horn, or both to help locate it in a parking lot. Auto-wakes the car if asleep.\n\n" +
        "For the vehicle's GPS coordinates, use get_vehicle_status with section='location' instead.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        method: LocateMethod.default("flash").describe(
          "flash: flash the headlights. honk: honk the horn briefly. both: flash and honk simultaneously."
        ),
      }),
      annotations: {
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, method }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);
      const actions: string[] = [];

      if (method === "flash" || method === "both") {
        await api.sendCommand(tag, "flash_lights");
        actions.push("flashed lights");
      }

      if (method === "honk" || method === "both") {
        await api.sendCommand(tag, "honk_horn");
        actions.push("honked horn");
      }

      logCommand({
        timestamp: new Date().toISOString(),
        command: `locate_vehicle(method=${method})`,
        vehicleTag: tag,
        result: "success",
      });

      return {
        content: [
          {
            type: "text" as const,
            text: `Vehicle located: ${actions.join(" and ")}.`,
          },
        ],
      };
    }
  );
}
