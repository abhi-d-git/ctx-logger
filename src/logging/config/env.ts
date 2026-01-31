// src/logging/config/env.ts

export function readEnv(key: string): string | undefined {
  const v = process.env[key];
  if (!v) return undefined;
  const t = v.trim();
  return t.length ? t : undefined;
}

export function readEnvInt(key: string, fallback: number): number {
  const v = readEnv(key);
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function readEnvBool(key: string, fallback: boolean): boolean {
  const v = readEnv(key);
  if (v === undefined) return fallback;

  switch (v.trim().toLowerCase()) {
    case "1":
    case "true":
    case "yes":
    case "y":
    case "on":
      return true;

    case "0":
    case "false":
    case "no":
    case "n":
    case "off":
      return false;

    default:
      // Unknown value → fallback (do NOT throw)
      return fallback;
  }
}

export function readEnvRequired(key: string): string {
  const v = readEnv(key);
  if (!v) throw new Error(`Missing required env var: ${key}`);
  return v;
}
