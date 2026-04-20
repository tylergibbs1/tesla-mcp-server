import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

export function registerSendNavigation(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "send_navigation",
    {
      title: "Send Navigation Destination",
      description:
        "Send a destination to the vehicle's navigation system. The route is queued and ready when the driver gets in. " +
        "Auto-wakes the car if asleep.\n\n" +
        "Accepts street addresses, place names, or lat,lon coordinates. " +
        "If the car is currently navigating, this replaces the active route.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        destination: z
          .string()
          .describe(
            'Street address, place name, or "lat,lon" coordinates. Examples: "1200 Main St, Brooklyn, NY", "Whole Foods 23rd St", "37.7749,-122.4194"'
          ),
      }),
      annotations: {
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, destination }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);

      const result = await api.sendCommand(tag, "navigation_request", {
        type: "share_ext_content_raw",
        value: { "android.intent.extra.TEXT": destination },
        locale: "en-US",
        timestamp_ms: Date.now().toString(),
      });

      logCommand({
        timestamp: new Date().toISOString(),
        command: `send_navigation(destination="${destination}")`,
        vehicleTag: tag,
        result: result.result ? "success" : "error",
        detail: result.reason || undefined,
      });

      return {
        content: [
          {
            type: "text" as const,
            text: result.result
              ? `Navigation destination "${destination}" sent to vehicle.`
              : `Failed to send navigation: ${result.reason}`,
          },
        ],
      };
    }
  );
}
