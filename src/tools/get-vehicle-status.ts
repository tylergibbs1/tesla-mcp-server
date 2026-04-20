import * as z from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/server";
import type { FleetApiClient } from "../api.js";
import type { VehicleData } from "../types.js";
import { cToF } from "../util.js";

const DetailLevel = z.enum(["summary", "full"]);
const Section = z.enum(["all", "charge", "climate", "drive", "location"]);

const SECTION_TO_ENDPOINTS: Record<string, string> = {
  all: "charge_state;climate_state;drive_state;gui_settings;vehicle_config;vehicle_state",
  charge: "charge_state",
  climate: "climate_state",
  drive: "drive_state",
  location: "drive_state",
};

export function registerGetVehicleStatus(server: McpServer, api: FleetApiClient): void {
  server.registerTool(
    "get_vehicle_status",
    {
      title: "Get Vehicle Status",
      description:
        "Read current vehicle state including battery, charging, climate, location, and lock status. " +
        "Use this for general status questions. For a single niche field (tire pressure, seat heater level), use query_vehicle_field instead.\n\n" +
        "Returns a compact ~15-field summary (~400 tokens) by default. " +
        "Use detail='full' for the raw Fleet API response (large). " +
        "Use section to limit data fetched. " +
        "Data may be stale if the car is asleep — set fresh=true to wake it first (~15s).",
      inputSchema: z.object({
        vehicle_tag: z
          .string()
          .optional()
          .describe("VIN or vehicle ID. Omit if only one car on account."),
        detail: DetailLevel.default("summary").describe(
          "summary: ~15 key fields. full: entire Fleet API response for the requested section."
        ),
        section: Section.default("all").describe(
          "Which data section to return. Only affects what data is fetched."
        ),
        fresh: z
          .boolean()
          .default(false)
          .describe("If true, wakes the car to get live values. Otherwise returns cached data."),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ vehicle_tag, detail, section, fresh }) => {
      const tag = await api.resolveVehicleTag(vehicle_tag);

      if (fresh) {
        await api.ensureAwake(tag);
      }

      const endpoints = SECTION_TO_ENDPOINTS[section];
      const data = await api.getVehicleData(tag, endpoints);

      if (detail === "full") {
        return {
          content: [{ type: "text" as const, text: JSON.stringify(filterSection(data, section), null, 2) }],
        };
      }

      const summary = buildSummary(data);
      return {
        content: [{ type: "text" as const, text: summary }],
      };
    }
  );
}

function filterSection(data: VehicleData, section: string): Partial<VehicleData> {
  if (section === "all") return data;
  const sectionMap: Record<string, keyof VehicleData> = {
    charge: "charge_state",
    climate: "climate_state",
    drive: "drive_state",
    location: "drive_state",
  };
  const key = sectionMap[section];
  return key ? { [key]: data[key] } : data;
}

function buildSummary(data: VehicleData): string {
  const cs = data.charge_state;
  const cl = data.climate_state;
  const ds = data.drive_state;
  const vs = data.vehicle_state;

  const lines: string[] = [
    `Vehicle: ${data.display_name} (${data.vin})`,
    `State: ${data.state}`,
  ];

  if (cs) {
    lines.push(
      `Battery: ${cs.battery_level}% (est. range: ${cs.est_battery_range} mi)`,
      `Charge limit: ${cs.charge_limit_soc}%`,
      `Charging: ${cs.charging_state}${cs.charging_state === "Charging" ? ` (${cs.charge_rate} mi/hr, ${cs.minutes_to_full_charge} min to full)` : ""}`,
      `Plugged in: ${cs.charge_port_door_open ? "yes" : "no"}`
    );
  }

  if (cl) {
    lines.push(
      `Climate: ${cl.is_climate_on ? "on" : "off"}`,
      `Inside temp: ${cToF(cl.inside_temp)}\u00B0F (${cl.inside_temp}\u00B0C)`,
      `Outside temp: ${cToF(cl.outside_temp)}\u00B0F (${cl.outside_temp}\u00B0C)`,
      `Driver set temp: ${cToF(cl.driver_temp_setting)}\u00B0F (${cl.driver_temp_setting}\u00B0C)`
    );
  }

  if (ds) {
    lines.push(
      `Shift state: ${ds.shift_state ?? "parked"}`,
      `Location: ${ds.latitude}, ${ds.longitude}`
    );
  }

  if (vs) {
    lines.push(
      `Locked: ${vs.locked ? "yes" : "no"}`,
      `Odometer: ${Math.round(vs.odometer)} mi`,
      `Software: ${vs.car_version}`,
      `Sentry mode: ${vs.sentry_mode ? "on" : "off"}`,
      `Last updated: ${new Date(vs.timestamp).toISOString()}`
    );
  }

  return lines.join("\n");
}
