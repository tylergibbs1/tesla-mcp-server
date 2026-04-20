/** Tesla Fleet API region codes and their base URLs. */
export const FLEET_API_REGIONS = {
  na: "https://fleet-api.prd.na.vn.cloud.tesla.com",
  eu: "https://fleet-api.prd.eu.vn.cloud.tesla.com",
  cn: "https://fleet-api.prd.cn.vn.cloud.tesla.com",
} as const;

export type Region = keyof typeof FLEET_API_REGIONS;

export interface TeslaConfig {
  auth: {
    clientId: string;
    clientSecretEnv: string;
    region: Region;
    publicKeyDomain: string;
  };
  paths: {
    privateKey: string;
    tokenStore: string;
  };
  proxy: {
    bind: string;
  };
  defaults: {
    defaultVehicleTag: string;
  };
}

export interface TokenData {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export type VehicleState = "online" | "asleep" | "offline";

export interface VehicleListEntry {
  id: number;
  vehicleId: number;
  vin: string;
  displayName: string;
  state: VehicleState;
}

/** Minimal typed shape of the Fleet API vehicle_data response. */
export interface VehicleData {
  id: number;
  vehicle_id: number;
  vin: string;
  display_name: string;
  state: VehicleState;
  charge_state?: ChargeState;
  climate_state?: ClimateState;
  drive_state?: DriveState;
  gui_settings?: GuiSettings;
  vehicle_config?: Record<string, unknown>;
  vehicle_state?: VehicleStateData;
}

export interface ChargeState {
  battery_level: number;
  battery_range: number;
  charge_limit_soc: number;
  charge_port_door_open: boolean;
  charge_port_latch: string;
  charge_rate: number;
  charger_power: number;
  charging_state: string;
  est_battery_range: number;
  ideal_battery_range: number;
  minutes_to_full_charge: number;
  time_to_full_charge: number;
  usable_battery_level: number;
  [key: string]: unknown;
}

export interface ClimateState {
  climate_keeper_mode: string;
  driver_temp_setting: number;
  inside_temp: number;
  is_auto_conditioning_on: boolean;
  is_climate_on: boolean;
  outside_temp: number;
  passenger_temp_setting: number;
  seat_heater_left: number;
  seat_heater_right: number;
  [key: string]: unknown;
}

export interface DriveState {
  heading: number;
  latitude: number;
  longitude: number;
  power: number;
  shift_state: string | null;
  speed: number | null;
  timestamp: number;
  [key: string]: unknown;
}

export interface GuiSettings {
  gui_distance_units: string;
  gui_temperature_units: string;
  gui_charge_rate_units: string;
  [key: string]: unknown;
}

export interface VehicleStateData {
  locked: boolean;
  odometer: number;
  car_version: string;
  sentry_mode: boolean;
  sentry_mode_available: boolean;
  fd_window: number;
  fp_window: number;
  rd_window: number;
  rp_window: number;
  tpms_pressure_fl: number;
  tpms_pressure_fr: number;
  tpms_pressure_rl: number;
  tpms_pressure_rr: number;
  timestamp: number;
  [key: string]: unknown;
}

export interface AuditEntry {
  timestamp: string;
  command: string;
  vehicleTag: string;
  result: "success" | "error";
  detail?: string;
}
