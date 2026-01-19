// src/logging/createLogger.ts

import type {
  CreateLoggerOptions,
  LogLevel,
  LogMeta,
  Logger,
  LoggerContext,
  ScopedLogger,
} from "./types";
import { getDefaultRedactKeys } from "./config/redaction";
import type { LogEngine } from "./engine";
import { redactMeta } from "./redact";
import { loadLoggerConfig } from "./config/loadConfig";
import { createPinoEngine } from "./engines/pinoEngine";
import { StdoutTransport } from "./transports/stdoutTransport";
import { LoggerConfig } from "./config/config";
import { SplunkHecTransport } from "./transports/splunkHecTransport";
import { DatadogHttpTransport } from "./transports/datadogHttpTransport";

/**
 * Internal factory (pino only for now).
 * Later we can expand this to support other engines/transports without changing logger logic.
 */

function createEngineFromConfig(config: LoggerConfig): LogEngine {
  if (config.transport.kind === "stdout") {
    return createPinoEngine({
      level: config.logger.level,
      transport: new StdoutTransport(),
    });
  }

  if (config.transport.kind === "splunk_hec") {
    return createPinoEngine({
      level: config.logger.level,
      transport: new SplunkHecTransport(config.transport),
    });
  }

  if (config.transport.kind === "datadog_http") {
    return createPinoEngine({
      level: config.logger.level,
      transport: new DatadogHttpTransport(config.transport),
    });
  }

  throw new Error("Unsupported transport");
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const config = loadLoggerConfig();
  const redactKeys = options.redactKeys ?? getDefaultRedactKeys();
  const engine = createEngineFromConfig(config);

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
