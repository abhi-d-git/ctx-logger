// src/logging/config/loadJsonConfig.ts

import fs from "node:fs";
import path from "node:path";
import type { LoggerConfig } from "./config";

export function loadJsonConfig(filePath: string): Partial<LoggerConfig> {
  const resolved = path.resolve(filePath);
  const raw = fs.readFileSync(resolved, "utf8");
  const parsed = JSON.parse(raw);

  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Invalid JSON config at ${resolved}`);
  }

  return parsed as Partial<LoggerConfig>;
}
