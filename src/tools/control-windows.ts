import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

const WindowAction = z.enum(["vent", "close"]);

export function registerControlWindows(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "control_windows",
    {
      title: "Control Windows",
      description:
        "Vent (crack open slightly) or close all windows simultaneously. Auto-wakes the car if asleep.\n\n" +
        "Closing may fail on some vehicles if a proximity check cannot be satisfied — the error will explain why. " +
        "For door locks, use set_lock_state. For trunk, use actuate_trunk.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        action: WindowAction.describe("vent: crack all windows open slightly. close: close all windows fully."),
      }),
      annotations: {
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, action }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);

      const body: Record<string, unknown> = {
        command: action,
      };

      // For closing, Tesla requires lat/lon for proximity check on some vehicles.
      // Try to get the vehicle's last known location.
      if (action === "close") {
        try {
          const data = await api.getVehicleData(tag, "drive_state");
          if (data.drive_state?.latitude && data.drive_state?.longitude) {
            body["lat"] = data.drive_state.latitude;
            body["lon"] = data.drive_state.longitude;
          }
        } catch {
          // If we can't get location, try without it — Tesla will reject if needed
        }
      }

      const result = await api.sendCommand(tag, "window_control", body);

      logCommand({
        timestamp: new Date().toISOString(),
        command: `control_windows(action=${action})`,
        vehicleTag: tag,
        result: result.result ? "success" : "error",
        detail: result.reason || undefined,
      });

      const label = action === "vent" ? "vented" : "closed";
      return {
        content: [
          {
            type: "text" as const,
            text: result.result
              ? `Windows ${label} successfully.`
              : `Failed to ${action} windows: ${result.reason}`,
          },
        ],
      };
    }
  );
}
