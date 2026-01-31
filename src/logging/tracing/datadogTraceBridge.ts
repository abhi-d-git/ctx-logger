// src/logging/tracing/datadogTraceBridge.ts
//
// Best-effort trace/span extraction for Datadog log correlation.
// - Supports dd-trace (preferred for Datadog correlation)
// - Supports OpenTelemetry (@opentelemetry/api)
// - Never throws (returns {} on any error)
// - CommonJS friendly (dynamic require)

export type TracingProvider = "auto" | "ddtrace" | "otel";

export interface DatadogTracingConfig {
  enabled: boolean;
  provider: TracingProvider;
  includeGeneric: boolean;
}

export type TraceFields = Record<string, string | number>;

/**
 * Returns fields for Datadog log-trace correlation.
 * - Always returns {} on any error or if tracing not active
 * - If dd-trace is active: returns dd.trace_id / dd.span_id
 * - If includeGeneric=true: also returns trace_id / span_id when available
 */
export function getDatadogTraceFields(
  cfg: DatadogTracingConfig | undefined,
): TraceFields {
  if (!cfg?.enabled) return {};

  const provider = cfg.provider ?? "auto";

  // Prefer dd-trace for Datadog correlation
  if (provider === "ddtrace" || provider === "auto") {
    const dd = tryDdTrace(cfg.includeGeneric);
    if (dd) return dd;
    if (provider === "ddtrace") return {};
  }

  // Fallback to OpenTelemetry for generic ids (and dd keys only if you later choose to derive them)
  if (provider === "otel" || provider === "auto") {
    const otel = tryOpenTelemetry(cfg.includeGeneric);
    if (otel) return otel;
  }

  return {};
}

// -------------------- dd-trace --------------------

function tryDdTrace(includeGeneric: boolean): TraceFields | undefined {
  try {
    // dd-trace exports a tracer instance from require("dd-trace") after init().
    // We must not call init() here; just read active span if present.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const dd = require("dd-trace");
    const tracer = dd?.tracer ?? dd;

    const scope = tracer?.scope?.();
    const span = scope?.active?.();
    if (!span) return undefined;

    const ctx = span.context?.();
    if (!ctx) return undefined;

    // dd-trace typically provides toTraceId()/toSpanId() returning decimal strings.
    const traceId = ctx.toTraceId?.();
    const spanId = ctx.toSpanId?.();

    if (!traceId || !spanId) return undefined;

    const fields: TraceFields = {
      "dd.trace_id": traceId,
      "dd.span_id": spanId,
    };

    if (includeGeneric) {
      fields.trace_id = traceId;
      fields.span_id = spanId;
    }

    return fields;
  } catch {
    return undefined;
  }
}

// -------------------- OpenTelemetry --------------------

function tryOpenTelemetry(includeGeneric: boolean): TraceFields | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const api = require("@opentelemetry/api");
    const context = api?.context;
    const trace = api?.trace;

    if (!context?.active || !trace?.getSpan) return undefined;

    const span = trace.getSpan(context.active());
    if (!span) return undefined;

    const sc = span.spanContext?.();
    if (!sc?.traceId || !sc?.spanId) return undefined;

    // For Datadog correlation, dd.trace_id/dd.span_id are expected as decimal.
    // OTel traceId is 128-bit hex; do NOT attempt to convert here.
    // We'll provide generic ids only.
    if (!includeGeneric) return undefined;

    return {
      trace_id: sc.traceId,
      span_id: sc.spanId,
    };
  } catch {
    return undefined;
  }
}
