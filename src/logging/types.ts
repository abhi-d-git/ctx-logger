// src/logging/types.ts

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";

export type Primitive = string | number | boolean | null;
export type Json = Primitive | { [key: string]: Json } | Json[];

export type LogMeta = Record<string, Json>;

/**
 * Mandatory per-transaction context. Created by the service per trigger
 * (HTTP request, cron run, queue message, etc.) and reused across the transaction.
 */
export interface LoggerContext {
  service: string;
  env: string;
  version: string;
  correlation_id: string;

  /** Any other service-specific stable fields */
  [key: string]: Json;
}

export interface ScopedLogger {
  debug(event: string, meta?: LogMeta): void;
  info(event: string, meta?: LogMeta): void;
  warn(event: string, meta?: LogMeta): void;
  error(event: string, meta?: LogMeta): void;
  fatal(event: string, meta?: LogMeta): void;

  /**
   * Create a derived scoped logger (immutably) by extending the bound context.
   * Example: reqLogger.with({ order_id: "o-123" }).info("order_loaded")
   */
  with(extra: LogMeta): ScopedLogger;

  /**
   * Access the bound context (useful for debugging/tests).
   * Returned as-is; do not mutate.
   */
  // context(): LoggerContext;

  flush(timeoutMs?: number): Promise<void>;
}

export interface Logger {
  debug(ctx: LoggerContext, event: string, meta?: LogMeta): void;
  info(ctx: LoggerContext, event: string, meta?: LogMeta): void;
  warn(ctx: LoggerContext, event: string, meta?: LogMeta): void;
  error(ctx: LoggerContext, event: string, meta?: LogMeta): void;
  fatal(ctx: LoggerContext, event: string, meta?: LogMeta): void;

  /**
   * Create a derived context without mutating the original.
   * Useful for adding sub-scope fields (order_id, device_id, etc.)
   */
  with(ctx: LoggerContext, extra: LogMeta): LoggerContext;

  /**
   * Bind a context to get a scoped logger that does not require ctx on every call.
   * Safe for concurrent systems as long as scoped loggers are created per request/job.
   */
  bind(ctx: LoggerContext): ScopedLogger;

  flush(timeoutMs?: number): Promise<void>;
}

export interface CreateLoggerOptions {
  /**
   * Keys to redact (case-insensitive) anywhere inside ctx/meta.
   * Example: ["authorization", "password", "token", "secret"]
   */
  redactKeys?: string[];
}
