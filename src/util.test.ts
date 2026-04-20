import { describe, it, expect } from "vitest";
import { fToC, cToF, milesToKm, getNestedValue } from "./util.js";

describe("fToC", () => {
  it("converts 32F to 0C", () => {
    expect(fToC(32)).toBe(0);
  });

  it("converts 70F to 21.1C", () => {
    expect(fToC(70)).toBe(21.1);
  });

  it("converts 212F to 100C", () => {
    expect(fToC(212)).toBe(100);
  });

  it("handles negative temperatures", () => {
    expect(fToC(-40)).toBe(-40);
  });
});

describe("cToF", () => {
  it("converts 0C to 32F", () => {
    expect(cToF(0)).toBe(32);
  });

  it("converts 21.1C to ~70F", () => {
    expect(cToF(21.1)).toBe(70);
  });

  it("round-trips with fToC", () => {
    expect(cToF(fToC(72))).toBeCloseTo(72, 0);
  });
});

describe("milesToKm", () => {
  it("converts 1 mile to 1.6 km", () => {
    expect(milesToKm(1)).toBe(1.6);
  });

  it("converts 100 miles", () => {
    expect(milesToKm(100)).toBe(160.9);
  });
});

describe("getNestedValue", () => {
  const data = {
    charge_state: {
      battery_level: 72,
      nested: { deep: "value" },
    },
    vehicle_state: {
      locked: true,
    },
  };

  it("reads a top-level key", () => {
    expect(getNestedValue(data, "charge_state")).toBe(data.charge_state);
  });

  it("reads a nested key", () => {
    expect(getNestedValue(data, "charge_state.battery_level")).toBe(72);
  });

  it("reads a deeply nested key", () => {
    expect(getNestedValue(data, "charge_state.nested.deep")).toBe("value");
  });

  it("returns undefined for missing keys", () => {
    expect(getNestedValue(data, "charge_state.nonexistent")).toBeUndefined();
  });

  it("returns undefined for paths through non-objects", () => {
    expect(getNestedValue(data, "charge_state.battery_level.nope")).toBeUndefined();
  });

  it("handles null input", () => {
    expect(getNestedValue(null, "foo")).toBeUndefined();
  });
});
