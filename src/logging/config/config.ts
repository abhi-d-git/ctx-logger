// src/logging/config/config.ts

export type TransportKind = "stdout" | "splunk_hec" | "datadog_http";

export interface BaseLoggerConfig {
  level: "debug" | "info" | "warn" | "error" | "fatal";
  transport: TransportKind;
}

export interface StdoutTransportConfig {
  kind: "stdout";
}

export interface SplunkHecTransportConfig {
  kind: "splunk_hec";
  hecUrl: string;
  token: string;

  sourcetype: string;
  index?: string;

  batchMax: number;
  flushIntervalMs: number;
  queueMax: number;

  timeoutMs: number;
  retryInitialMs: number;
  retryMaxMs: number;

  maxRetries: number; // e.g. 10
  maxRetryWindowMs: number; // e.g. 20000
}

export type TracingProvider = "auto" | "ddtrace" | "otel";

export interface DatadogTracingConfig {
  enabled: boolean;
  provider: TracingProvider;
  includeGeneric: boolean;
}
export interface DatadogHttpTransportConfig {
  kind: "datadog_http";
  apiKey: string;
  site: string;

  source?: string;
  tags?: string;

  batchMax: number;
  flushIntervalMs: number;
  queueMax: number;

  timeoutMs: number;
  retryInitialMs: number;
  retryMaxMs: number;

  maxRetries: number; // e.g. 10
  maxRetryWindowMs: number; // e.g. 20000

  tracing?: DatadogTracingConfig;
}

export type TransportConfig =
  | StdoutTransportConfig
  | SplunkHecTransportConfig
  | DatadogHttpTransportConfig;

export interface LoggerConfig {
  logger: BaseLoggerConfig;
  transport: TransportConfig;
}
