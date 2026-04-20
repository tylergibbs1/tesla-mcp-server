import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import { logCommand } from "../audit.js";
import { fToC } from "../util.js";

const ClimateAction = z.enum(["start", "stop", "set_temp"]);

export function registerControlClimate(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "control_climate",
    {
      title: "Control Climate",
      description:
        "Start, stop, or set temperature for the vehicle HVAC system. Auto-wakes the car if asleep.\n\n" +
        "All temperatures are in Fahrenheit. The set_temp action also starts climate automatically. " +
        "Typical range: 60-85\u00B0F. For seat heaters, use query_vehicle_field to read current level (writing seat heaters is not supported in v1).",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        action: ClimateAction.describe(
          "start: turn on climate at last-set temp. stop: turn off climate. set_temp: set driver/passenger temp and start climate."
        ),
        driver_temp_f: z
          .number()
          .min(55)
          .max(95)
          .optional()
          .describe("Driver side temperature in Fahrenheit (55-95). Required when action is set_temp. Example: 70"),
        passenger_temp_f: z
          .number()
          .min(55)
          .max(95)
          .optional()
          .describe("Passenger side temperature in Fahrenheit (55-95). Defaults to driver_temp_f if omitted."),
      }),
      annotations: {
        idempotentHint: true,
      },
    },
    async ({ vehicle_tag, action, driver_temp_f, passenger_temp_f }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);
      const results: string[] = [];

      if (action === "start") {
        await api.sendCommand(tag, "auto_conditioning_start");
        results.push("Climate started.");
      } else if (action === "stop") {
        await api.sendCommand(tag, "auto_conditioning_stop");
        results.push("Climate stopped.");
      } else {
        // set_temp
        if (driver_temp_f == null) {
          return {
            content: [{ type: "text" as const, text: "driver_temp_f is required for set_temp action." }],
            isError: true,
          };
        }

        const driverC = fToC(driver_temp_f);
        const passengerC = passenger_temp_f != null ? fToC(passenger_temp_f) : driverC;

        await api.sendCommand(tag, "set_temps", {
          driver_temp: driverC,
          passenger_temp: passengerC,
        });

        // Also start climate if setting temp
        await api.sendCommand(tag, "auto_conditioning_start");

        results.push(
          `Temperature set to ${driver_temp_f}\u00B0F` +
            (passenger_temp_f != null ? ` (driver) / ${passenger_temp_f}\u00B0F (passenger)` : "") +
            ` and climate started.`
        );
      }

      logCommand({
        timestamp: new Date().toISOString(),
        command: `control_climate(action=${action})`,
        vehicleTag: tag,
        result: "success",
      });

      return {
        content: [{ type: "text" as const, text: results.join(" ") }],
      };
    }
  );
}
