// src/logging/config/defaults.ts

export const DEFAULTS = {
  // Generic buffering defaults (also reusable for Datadog later)
  batchMax: 50,
  flushIntervalMs: 1000,
  queueMax: 5000,

  // HTTP defaults
  httpTimeoutMs: 3000,

  // Retry backoff defaults
  retryInitialMs: 500,
  retryMaxMs: 30000,

  maxRetries: 10, // safe default; can be overridden
  maxRetryWindowMs: 20000, // 20 seconds default

  // Splunk defaults
  splunkSourcetype: "_json",

  // datadog defaults
  datadogSite: "datadoghq.com",
  datadogSource: "nodejs",

  datadogTracingEnabled: false,
  datadogTracingProvider: "auto" as const,
  datadogTracingIncludeGeneric: false,
} as const;
