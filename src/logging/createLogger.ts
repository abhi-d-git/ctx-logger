// src/logging/createLogger.ts

import type {
  CreateLoggerOptions,
  LogLevel,
  LogMeta,
  Logger,
  LoggerContext,
  ScopedLogger,
} from "./types";

import type { LogEngine } from "./engine";
import { redactMeta } from "./redact";
import { createPinoEngine } from "./engines/pinoEngine";

function readEnv(key: string): string | undefined {
  const v = process.env[key];
  if (!v) return undefined;
  const t = v.trim();
  return t.length ? t : undefined;
}

function parseLogLevel(input: string | undefined): LogLevel | undefined {
  if (!input) return undefined;
  const v = input.toLowerCase();
  if (
    v === "debug" ||
    v === "info" ||
    v === "warn" ||
    v === "error" ||
    v === "fatal"
  )
    return v;
  return undefined;
}

function getDefaultRedactKeys(): string[] {
  return [
    "authorization",
    "cookie",
    "set-cookie",
    "password",
    "token",
    "secret",
    "api_key",
    "client_secret",
  ];
}

/**
 * Internal factory (pino only for now).
 * Later we can expand this to support other engines/transports without changing logger logic.
 */
function createEngine(): LogEngine {
  const level = parseLogLevel(readEnv("LOG_LEVEL")) ?? "info";
  return createPinoEngine({ level });
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const redactKeys = options.redactKeys ?? getDefaultRedactKeys();
  const engine = createEngine();

  function emit(
    level: LogLevel,
    ctx: LoggerContext,
    event: string,
    meta?: LogMeta
  ): void {
    const safeMeta = redactMeta(meta, redactKeys);
    engine.log(level, ctx, event, safeMeta);
  }

  const api: Logger = {
    debug: (ctx, event, meta) => emit("debug", ctx, event, meta),
    info: (ctx, event, meta) => emit("info", ctx, event, meta),
    warn: (ctx, event, meta) => emit("warn", ctx, event, meta),
    error: (ctx, event, meta) => emit("error", ctx, event, meta),
    fatal: (ctx, event, meta) => emit("fatal", ctx, event, meta),

    with: (ctx, extra) => {
      // Derived context; immutable pattern
      return { ...ctx, ...(extra ?? {}) } as LoggerContext;
    },

    bind: (ctx: LoggerContext): ScopedLogger => {
      const boundCtx = ctx;

      const scopedBind = (nextCtx: LoggerContext): ScopedLogger => ({
        debug: (event, meta) => emit("debug", nextCtx, event, meta),
        info: (event, meta) => emit("info", nextCtx, event, meta),
        warn: (event, meta) => emit("warn", nextCtx, event, meta),
        error: (event, meta) => emit("error", nextCtx, event, meta),
        fatal: (event, meta) => emit("fatal", nextCtx, event, meta),

        with: (extra: LogMeta) =>
          scopedBind({ ...nextCtx, ...(extra ?? {}) } as LoggerContext),

        //  context: () => nextCtx,

        flush: (timeoutMs?: number) => engine.flush(timeoutMs),
      });

      return scopedBind(boundCtx);
    },

    flush: (timeoutMs?: number) => engine.flush(timeoutMs),
  };

  return api;
}
