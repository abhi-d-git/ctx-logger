# @abhinav-dev/ctx-logger

`ctx-logger` is a lightweight, opinionated logging abstraction for Node.js services that need:

- consistent structured logs
- explicit request / transaction context
- pluggable transports (stdout, Splunk, Datadog)
- production-safe batching, retries, and backoff
- optional Datadog trace ↔ log correlation
- zero coupling between application code and logging/tracing vendors

---

## Design philosophy

1. **Service owns the context**
   - Mandatory fields (`service`, `env`, `version`, `correlation_id`) are created by the service.
   - No AsyncLocalStorage or hidden globals.

2. **Logging must never break the service**
   - Network failures are retried with limits.
   - Logs are dropped safely when limits are exceeded.

3. **Transport-aware behavior**
   - Datadog tracing fields are injected only for Datadog transport.
   - Stdout and Splunk stay clean by default.

4. **Vendor-agnostic application code**
   - No imports of pino, Splunk, Datadog, dd-trace, or OpenTelemetry in business logic.

---

## Installation

```bash
npm install @abhinav-dev/ctx-logger
```

Optional (only if tracing is required at runtime):

```bash
npm install dd-trace
# or
npm install @opentelemetry/api
```

---

## Basic usage

```js
const { createLogger } = require("@abhinav-dev/ctx-logger");

const logger = createLogger();

const ctx = {
  service: "orders",
  env: "prod",
  version: "1.2.0",
  correlation_id: "req-123",
};

logger.info(ctx, "order_created", { orderId: "o-1" });
```

---

## Scoped logger (recommended)

```js
const baseLogger = createLogger();

function handleRequest(req) {
  const log = baseLogger.bind({
    service: "orders",
    env: "prod",
    version: "1.2.0",
    correlation_id: req.id,
  });

  log.info("request_started");
  processOrder(log);
}

function processOrder(log) {
  log.info("processing_order", { step: "validate" });
}
```

---

## Redaction

Default redacted fields:

- password
- token
- secret
- api_key
- authorization
- cookie
- set-cookie

Override if needed:

```js
const logger = createLogger({
  redactKeys: ["password", "ssn"],
});
```

---

## Configuration priority

```
Environment variables > JSON config > Defaults
```

---

## Transports

### Stdout (default)

```bash
LOG_TRANSPORT=stdout
```

---

### Splunk (HEC)

```bash
LOG_TRANSPORT=splunk_hec
SPLUNK_HEC_URL=https://splunk.example.com:8088/services/collector
SPLUNK_HEC_TOKEN=xxxx
```

---

### Datadog (HTTP logs)

```bash
LOG_TRANSPORT=datadog_http
DD_API_KEY=xxxx
DD_SITE=datadoghq.com
```

Optional:

```bash
DD_SOURCE=nodejs
DD_TAGS=team:orders,env:prod
```

---

## Datadog tracing (optional)

Enable implicit Datadog trace correlation:

```bash
DD_ENABLE_TRACING=true
DD_TRACING_PROVIDER=auto
```

Supported providers:

- dd-trace
- OpenTelemetry

Tracing is injected only for Datadog transport.

---

## JSON config example

```json
{
  "logger": {
    "level": "info",
    "transport": "datadog_http"
  },
  "transport": {
    "kind": "datadog_http",
    "apiKey": "xxxx",
    "site": "datadoghq.com",
    "tracing": {
      "enabled": true,
      "provider": "auto",
      "includeGeneric": false
    }
  }
}
```

Enable with:

```bash
CTX_LOGGER_CONFIG_FILE=ctx-logger.json
```

---

## Flush on shutdown

```js
await logger.flush(30000);
```

Flush is bounded and safe.

---

## What this library does NOT do

- No global async context propagation
- No automatic tracer initialization
- No vendor SDK imports in app code
- No unbounded retries or memory growth

---

## License

MIT
