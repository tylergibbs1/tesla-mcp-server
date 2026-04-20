import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";

const ChargingAction = z.enum(["start", "stop", "set_limit", "open_port", "close_port"]);

export function registerControlCharging(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "control_charging",
    {
      title: "Control Charging",
      description:
        "Control vehicle charging: start/stop a charge session, set the charge limit percentage, or open/close the charge port door. " +
        "Auto-wakes the car if asleep.\n\n" +
        "The car must be plugged in for start/stop to work. " +
        "set_limit only sets the target — it does not start charging. " +
        "To check current charge state first, use get_vehicle_status with section='charge'.",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        action: ChargingAction.describe(
          "start: begin charging (must be plugged in). stop: stop active charge. set_limit: set charge limit %. open_port: open charge port door. close_port: close charge port door."
        ),
        limit_percent: z
          .number()
          .int()
          .min(50)
          .max(100)
          .optional()
          .describe("Charge limit percentage (50-100). Required when action is set_limit. Example: 80"),
      }),
      annotations: {
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, action, limit_percent }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);

      const COMMAND_MAP: Record<string, { command: string; body?: Record<string, unknown> }> = {
        start: { command: "charge_start" },
        stop: { command: "charge_stop" },
        set_limit: {
          command: "set_charge_limit",
          body: { percent: limit_percent },
        },
        open_port: { command: "charge_port_door_open" },
        close_port: { command: "charge_port_door_close" },
      };

      if (action === "set_limit" && limit_percent == null) {
        return {
          content: [{ type: "text" as const, text: "limit_percent is required when action is set_limit." }],
          isError: true,
        };
      }

      const { command, body } = COMMAND_MAP[action];
      const result = await api.sendCommand(tag, command, body);

      logCommand({
        timestamp: new Date().toISOString(),
        command: `control_charging(action=${action}${limit_percent != null ? `, limit=${limit_percent}` : ""})`,
        vehicleTag: tag,
        result: result.result ? "success" : "error",
        detail: result.reason || undefined,
      });

      const messages: Record<string, string> = {
        start: "Charging started.",
        stop: "Charging stopped.",
        set_limit: `Charge limit set to ${limit_percent}%.`,
        open_port: "Charge port opened.",
        close_port: "Charge port closed.",
      };

      return {
        content: [
          {
            type: "text" as const,
            text: result.result ? messages[action] : `Failed: ${result.reason}`,
          },
        ],
      };
    }
  );
}
