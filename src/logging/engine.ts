// src/logging/engine.ts

import type { LogLevel, LogMeta, LoggerContext } from "./types";

/**
 * Internal engine interface.
 * The wrapper converts user inputs into this call shape.
 *
 * Engine decides:
 * - output format (json/text)
 * - destination (stdout, file, etc.)
 */
export interface LogEngine {
  log(level: LogLevel, ctx: LoggerContext, event: string, meta?: LogMeta): void;

  /**
   * Flush any buffered logs. For stdout-based engines this can be a no-op.
   */
  flush(timeoutMs?: number): Promise<void>;
}
