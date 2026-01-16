// src/logging/engines/pinoEngine.ts

import pino, { Logger as PinoLogger } from "pino";
import type { LogEngine } from "../engine";
import type { LogLevel, LogMeta, LoggerContext } from "../types";

export interface PinoEngineOptions {
  /**
   * Pino log level threshold. e.g. "info"
   * We'll set this from environment in createLogger (later).
   */
  level: LogLevel;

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
  const destination = pino.destination(1);
  const l = pino(
    {
      level: options.level,
      base: includeBaseFields ? undefined : null,
      timestamp: isoTime ? pino.stdTimeFunctions.isoTime : undefined,
    },
    destination
  );

  const methods: Record<LogLevel, (obj: object, msg?: string) => void> = {
    debug: l.debug.bind(l),
    info: l.info.bind(l),
    warn: l.warn.bind(l),
    error: l.error.bind(l),
    fatal: l.fatal.bind(l),
  };

  return new PinoEngine(l, methods);
}

class PinoEngine implements LogEngine {
  constructor(
    private readonly logger: PinoLogger,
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
    // Flatten into a single JSON object.
    // We keep `event` as a first-class field.
    const payload: Record<string, unknown> = {
      ...ctx,
      level_name: level,
      event,
      message: event,
      details: {
        ...(meta ?? {}),
      },
    };

    // No if/else ladder: just call the right method.
    this.methods[level](payload);
  }

  async flush(_timeoutMs?: number): Promise<void> {
    // stdout logging: no buffering to flush in typical setups
    // Keep for interface completeness / future transports.
    return;
  }
}
