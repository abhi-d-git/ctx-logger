// src/logging/redact.ts

import type { Json, LogMeta } from "./types";

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Redact sensitive keys anywhere in meta.
 * Keys are matched case-insensitively.
 */
export function redactMeta(
  meta: LogMeta | undefined,
  keysToRedact: string[]
): LogMeta | undefined {
  if (!meta || !keysToRedact.length) return meta;

  const keySet = new Set(keysToRedact.map((k) => k.toLowerCase()));

  function walk(value: Json): Json {
    if (Array.isArray(value)) return value.map(walk);

    if (isObject(value)) {
      const out: Record<string, Json> = {};
      for (const [k, v] of Object.entries(value)) {
        if (keySet.has(k.toLowerCase())) out[k] = "[REDACTED]";
        else out[k] = walk(v as Json);
      }
      return out;
    }

    return value;
  }

  return walk(meta as unknown as Json) as LogMeta;
}
