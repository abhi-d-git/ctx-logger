// src/logging/config/loadConfig.ts

import {
  LoggerConfig,
  SplunkHecTransportConfig,
  StdoutTransportConfig,
  TransportKind,
  DatadogHttpTransportConfig,
  TracingProvider,
} from "./config";
import { readEnv, readEnvBool, readEnvInt, readEnvRequired } from "./env";
import { DEFAULTS } from "./defaults";
import { loadJsonConfig } from "./loadJsonConfig";
import { LogLevel } from "../types";

function parseLogLevel(input: string | undefined): LogLevel | undefined {
  if (!input) return undefined;
  const v = input.trim().toLowerCase();
  if (
    v === "debug" ||
    v === "info" ||
    v === "warn" ||
    v === "error" ||
    v === "fatal"
  ) {
    return v;
  }
  return undefined;
}

function buildStdoutConfig(level: LogLevel): LoggerConfig {
  return {
    logger: { level, transport: "stdout" },
    transport: { kind: "stdout" },
  };
}

function buildSplunkHecConfig(
  level: LogLevel,
  json: Partial<LoggerConfig>,
): LoggerConfig {
  const jsonSplunk =
    json.transport?.kind === "splunk_hec" ? json.transport : undefined;

  return {
    logger: { level, transport: "splunk_hec" },
    transport: {
      kind: "splunk_hec",

      hecUrl:
        readEnv("SPLUNK_HEC_URL") ??
        jsonSplunk?.hecUrl ??
        readEnvRequired("SPLUNK_HEC_URL"),
      token:
        readEnv("SPLUNK_HEC_TOKEN") ??
        jsonSplunk?.token ??
        readEnvRequired("SPLUNK_HEC_TOKEN"),

      sourcetype:
        readEnv("SPLUNK_SOURCETYPE") ??
        jsonSplunk?.sourcetype ??
        DEFAULTS.splunkSourcetype,
      index: readEnv("SPLUNK_INDEX") ?? jsonSplunk?.index,

      batchMax: readEnvInt(
        "LOG_BATCH_MAX",
        jsonSplunk?.batchMax ?? DEFAULTS.batchMax,
      ),
      flushIntervalMs: readEnvInt(
        "LOG_FLUSH_INTERVAL_MS",
        jsonSplunk?.flushIntervalMs ?? DEFAULTS.flushIntervalMs,
      ),
      queueMax: readEnvInt(
        "LOG_QUEUE_MAX",
        jsonSplunk?.queueMax ?? DEFAULTS.queueMax,
      ),

      timeoutMs: readEnvInt(
        "LOG_HTTP_TIMEOUT_MS",
        jsonSplunk?.timeoutMs ?? DEFAULTS.httpTimeoutMs,
      ),
      retryInitialMs: readEnvInt(
        "LOG_RETRY_INITIAL_MS",
        jsonSplunk?.retryInitialMs ?? DEFAULTS.retryInitialMs,
      ),
      retryMaxMs: readEnvInt(
        "LOG_RETRY_MAX_MS",
        jsonSplunk?.retryMaxMs ?? DEFAULTS.retryMaxMs,
      ),
      maxRetries: readEnvInt(
        "LOG_MAX_RETRIES",
        jsonSplunk?.maxRetries ?? DEFAULTS.maxRetries,
      ),
      maxRetryWindowMs: readEnvInt(
        "LOG_MAX_RETRY_WINDOW_MS",
        jsonSplunk?.maxRetryWindowMs ?? DEFAULTS.maxRetryWindowMs,
      ),
    },
  };
}

function parseTracingProvider(
  v: string | undefined,
): TracingProvider | undefined {
  if (!v) return undefined;
  const t = v.trim().toLowerCase();
  if (t === "auto" || t === "ddtrace" || t === "otel")
    return t as TracingProvider;
  return undefined;
}

function buildDatadogHttpConfig(
  level: LogLevel,
  json: Partial<LoggerConfig>,
): LoggerConfig {
  const jsonDd: Partial<DatadogHttpTransportConfig> | undefined =
    json.transport?.kind === "datadog_http"
      ? (json.transport as any)
      : undefined;

  return {
    logger: { level, transport: "datadog_http" },
    transport: {
      kind: "datadog_http",
      apiKey:
        readEnv("DD_API_KEY") ??
        jsonDd?.apiKey ??
        readEnvRequired("DD_API_KEY"),
      site: readEnv("DD_SITE") ?? jsonDd?.site ?? DEFAULTS.datadogSite,
      source: readEnv("DD_SOURCE") ?? jsonDd?.source ?? DEFAULTS.datadogSource,
      tags: readEnv("DD_TAGS") ?? jsonDd?.tags,

      batchMax: readEnvInt(
        "LOG_BATCH_MAX",
        jsonDd?.batchMax ?? DEFAULTS.batchMax,
      ),
      flushIntervalMs: readEnvInt(
        "LOG_FLUSH_INTERVAL_MS",
        jsonDd?.flushIntervalMs ?? DEFAULTS.flushIntervalMs,
      ),
      queueMax: readEnvInt(
        "LOG_QUEUE_MAX",
        jsonDd?.queueMax ?? DEFAULTS.queueMax,
      ),

      timeoutMs: readEnvInt(
        "LOG_HTTP_TIMEOUT_MS",
        jsonDd?.timeoutMs ?? DEFAULTS.httpTimeoutMs,
      ),
      retryInitialMs: readEnvInt(
        "LOG_RETRY_INITIAL_MS",
        jsonDd?.retryInitialMs ?? DEFAULTS.retryInitialMs,
      ),
      retryMaxMs: readEnvInt(
        "LOG_RETRY_MAX_MS",
        jsonDd?.retryMaxMs ?? DEFAULTS.retryMaxMs,
      ),

      maxRetries: readEnvInt(
        "LOG_MAX_RETRIES",
        jsonDd?.maxRetries ?? DEFAULTS.maxRetries,
      ),
      maxRetryWindowMs: readEnvInt(
        "LOG_MAX_RETRY_WINDOW_MS",
        jsonDd?.maxRetryWindowMs ?? DEFAULTS.maxRetryWindowMs,
      ),

      tracing: {
        enabled: readEnvBool(
          "DD_ENABLE_TRACING",
          jsonDd?.tracing?.enabled ?? DEFAULTS.datadogTracingEnabled,
        ),
        provider:
          parseTracingProvider(readEnv("DD_TRACING_PROVIDER")) ??
          jsonDd?.tracing?.provider ??
          DEFAULTS.datadogTracingProvider,
        includeGeneric: readEnvBool(
          "DD_TRACING_INCLUDE_GENERIC",
          jsonDd?.tracing?.includeGeneric ??
            DEFAULTS.datadogTracingIncludeGeneric,
        ),
      },
    },
  };
}

export function loadLoggerConfig(): LoggerConfig {
  const jsonPath = readEnv("CTX_LOGGER_CONFIG_FILE");
  const jsonConfig = jsonPath ? loadJsonConfig(jsonPath) : {};

  const level =
    parseLogLevel(readEnv("LOG_LEVEL")) ?? jsonConfig.logger?.level ?? "info";

  const transport =
    (readEnv("LOG_TRANSPORT") as TransportKind | undefined) ??
    jsonConfig.logger?.transport ??
    "stdout";

  if (transport === "stdout") return buildStdoutConfig(level);
  if (transport === "splunk_hec")
    return buildSplunkHecConfig(level, jsonConfig);
  if (transport === "datadog_http")
    return buildDatadogHttpConfig(level, jsonConfig);

  throw new Error(
    `Unsupported LOG_TRANSPORT="${transport}" (supported: stdout, splunk_hec)`,
  );
}
