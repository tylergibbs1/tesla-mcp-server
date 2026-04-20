import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

const WhichTrunk = z.enum(["front", "rear"]);

export function registerActuateTrunk(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "actuate_trunk",
    {
      title: "Open Trunk or Frunk",
      description:
        "Open the front trunk (frunk) or toggle the rear trunk/liftgate. Auto-wakes the car if asleep.\n\n" +
        "Front trunk can only be opened remotely (not closed). Rear trunk toggles: open if closed, close if open. " +
        "For door locks, use set_lock_state instead.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        which_trunk: WhichTrunk.describe("front: frunk (open only). rear: rear trunk/liftgate (toggles)."),
      }),
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ vehicle_tag, which_trunk }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);
      const result = await api.sendCommand(tag, "actuate_trunk", {
        which_trunk,
      });

      logCommand({
        timestamp: new Date().toISOString(),
        command: `actuate_trunk(which=${which_trunk})`,
        vehicleTag: tag,
        result: result.result ? "success" : "error",
        detail: result.reason || undefined,
      });

      const label = which_trunk === "front" ? "Frunk" : "Rear trunk";
      return {
        content: [
          {
            type: "text" as const,
            text: result.result
              ? `${label} actuated successfully.`
              : `Failed to actuate ${label.toLowerCase()}: ${result.reason}`,
          },
        ],
      };
    }
  );
}
