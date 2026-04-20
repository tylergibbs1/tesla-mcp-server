import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { getConfigDir } from "./config.js";
import type { AuditEntry } from "./types.js";

const AUDIT_LOG_PATH = resolve(getConfigDir(), "audit.log");

export function logCommand(entry: AuditEntry): void {
  const dir = dirname(AUDIT_LOG_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const line = JSON.stringify(entry) + "\n";
  appendFileSync(AUDIT_LOG_PATH, line, { mode: 0o600 });
}
