import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

export function registerSetLockState(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "set_lock_state",
    {
      title: "Lock or Unlock Vehicle",
      description:
        "Lock or unlock the vehicle doors. Auto-wakes the car if asleep.\n\n" +
        "Use this for door lock state only. For trunk/frunk, use actuate_trunk. For windows, use control_windows.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        locked: z.boolean().describe("true to lock, false to unlock."),
      }),
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, locked }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);
      const command = locked ? "door_lock" : "door_unlock";

      const result = await api.sendCommand(tag, command);

      logCommand({
        timestamp: new Date().toISOString(),
        command: `set_lock_state(locked=${locked})`,
        vehicleTag: tag,
        result: result.result ? "success" : "error",
        detail: result.reason || undefined,
      });

      const action = locked ? "locked" : "unlocked";
      return {
        content: [
          {
            type: "text" as const,
            text: result.result
              ? `Vehicle ${action} successfully.`
              : `Failed to ${locked ? "lock" : "unlock"} vehicle: ${result.reason}`,
          },
        ],
      };
    }
  );
}
