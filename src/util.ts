/** Fahrenheit to Celsius, rounded to 1 decimal. */
export function fToC(f: number): number {
  return Math.round(((f - 32) * 5) / 9 * 10) / 10;
}

/** Celsius to Fahrenheit, rounded to 1 decimal. */
export function cToF(c: number): number {
  return Math.round((c * 9 / 5 + 32) * 10) / 10;
}

/** Miles to km, rounded to 1 decimal. */
export function milesToKm(miles: number): number {
  return Math.round(miles * 1.60934 * 10) / 10;
}

/** Navigate a dotted path into a nested object. Returns undefined if not found. */
export function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let current = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}
