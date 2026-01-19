// src/logging/engines/pinoEngine.ts

import pino, { Logger as PinoLogger } from "pino";
import type { LogEngine } from "../engine";
import type { LogLevel, LogMeta, LoggerContext } from "../types";
import type { LogTransport } from "../transport";

export interface PinoEngineOptions {
  /**
   * Pino log level threshold. e.g. "info"
   * We'll set this from environment in createLogger.
   */
  level: LogLevel;

  /**
   * Where pino's NDJSON output should be written.
   * stdout today; splunk/datadog later.
   */
  transport: LogTransport;

  /**
   * Optional: include pid/hostname. Default false for cleaner logs.
   */
  includeBaseFields?: boolean;

  /**
   * Optional: use ISO timestamp. Default true.
   */
  isoTime?: boolean;
}

export function createPinoEngine(options: PinoEngineOptions): LogEngine {
  const isoTime = options.isoTime ?? true;
  const includeBaseFields = options.includeBaseFields ?? false;

  // Route pino's newline-delimited JSON output through our transport.
  // pino will call stream.write(chunk) per log line.
  const stream = {
    write(chunk: string) {
      options.transport.write(chunk);
    },
  };

  const l = pino(
    {
      level: options.level,
      base: includeBaseFields ? undefined : null,
      timestamp: isoTime ? pino.stdTimeFunctions.isoTime : undefined,
    },
    stream as any
  );

  const methods: Record<LogLevel, (obj: object, msg?: string) => void> = {
    debug: l.debug.bind(l),
    info: l.info.bind(l),
    warn: l.warn.bind(l),
    error: l.error.bind(l),
    fatal: l.fatal.bind(l),
  };

  return new PinoEngine(l, options.transport, methods);
}

class PinoEngine implements LogEngine {
  constructor(
    private readonly logger: PinoLogger,
    private readonly transport: LogTransport,
    private readonly methods: Record<
      LogLevel,
      (obj: object, msg?: string) => void
    >
  ) {}

  log(
    level: LogLevel,
    ctx: LoggerContext,
    event: string,
    meta?: LogMeta
  ): void {
    const payload: Record<string, unknown> = {
      ...ctx,
      level_name: level,
      event,
      message: event,
      details: {
        ...(meta ?? {}),
      },
    };

    this.methods[level](payload);
  }

  async flush(timeoutMs?: number): Promise<void> {
    await this.transport.flush(timeoutMs);
  }
}
