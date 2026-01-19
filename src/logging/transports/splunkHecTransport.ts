// src/logging/transports/splunkHecTransport.ts

import type { LogTransport } from "../transport";
import http from "node:http";
import https from "node:https";

export interface SplunkHecTransportOptions {
  hecUrl: string;
  token: string;

  index?: string;
  sourcetype?: string; // default: "_json"

  batchMax?: number; // default: 50
  flushIntervalMs?: number; // default: 1000
  queueMax?: number; // default: 5000

  timeoutMs?: number; // default: 3000

  retryInitialMs?: number; // default: 500
  retryMaxMs?: number; // default: 30000

  /**
   * Max retries before dropping a batch. 0 means infinite.
   */
  maxRetries?: number; // default: 10 (we set in config)

  /**
   * Max retry window (ms) before dropping a batch.
   */
  maxRetryWindowMs?: number; // default: 20000
}

export class SplunkHecTransport implements LogTransport {
  private readonly url: URL;

  private readonly sourcetype: string;
  private readonly index?: string;

  private readonly batchMax: number;
  private readonly flushIntervalMs: number;
  private readonly queueMax: number;

  private readonly timeoutMs: number;

  private readonly retryInitialMs: number;
  private readonly retryMaxMs: number;

  private readonly maxRetries: number;
  private readonly maxRetryWindowMs: number;

  private queue: string[] = [];
  private flushTimer?: NodeJS.Timeout;

  private flushing = false;
  private backoffMs: number;
  private retryTimer?: NodeJS.Timeout;

  // Failure episode tracking
  private failureCount = 0;
  private firstFailureAtMs: number | undefined;

  constructor(private readonly options: SplunkHecTransportOptions) {
    if (!options.hecUrl)
      throw new Error("SplunkHecTransport: hecUrl is required");
    if (!options.token)
      throw new Error("SplunkHecTransport: token is required");

    this.url = new URL(options.hecUrl);

    this.sourcetype = options.sourcetype ?? "_json";
    this.index = options.index;

    this.batchMax = clampInt(options.batchMax ?? 50, 1, 1000);
    this.flushIntervalMs = clampInt(options.flushIntervalMs ?? 1000, 50, 60000);
    this.queueMax = clampInt(options.queueMax ?? 5000, 1, 500000);

    this.timeoutMs = clampInt(options.timeoutMs ?? 3000, 200, 60000);

    this.retryInitialMs = clampInt(options.retryInitialMs ?? 500, 100, 60000);
    this.retryMaxMs = clampInt(options.retryMaxMs ?? 30000, 500, 300000);

    this.maxRetries = clampInt(options.maxRetries ?? 10, 0, 1000000);
    this.maxRetryWindowMs = clampInt(
      options.maxRetryWindowMs ?? 20000,
      0,
      600000
    );

    this.backoffMs = this.retryInitialMs;

    this.flushTimer = setInterval(() => {
      void this.flushOnce();
    }, this.flushIntervalMs);

    this.flushTimer.unref?.();
  }

  write(line: string): void {
    // Bounded queue: drop newest when full
    if (this.queue.length >= this.queueMax) return;

    this.queue.push(line);

    if (this.queue.length >= this.batchMax) {
      void this.flushOnce();
    }
  }

  /**
   * Public flush: bounded. Will not hang.
   * If timeoutMs is provided, we'll wait up to min(timeoutMs, maxRetryWindowMs default 20s).
   * If timeoutMs is not provided, we'll still cap to maxRetryWindowMs (20s) for explicit flush calls.
   */
  async flush(timeoutMs?: number): Promise<void> {
    const cap = this.maxRetryWindowMs > 0 ? this.maxRetryWindowMs : 20000;
    const effectiveWait =
      timeoutMs === undefined ? cap : Math.min(Math.max(0, timeoutMs), cap);
    const deadline = Date.now() + effectiveWait;

    while (this.queue.length > 0) {
      if (Date.now() >= deadline) return;

      await this.flushOnce();

      // If backoff is scheduled, give event loop time and respect deadline
      if (this.retryTimer) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        await sleep(Math.min(remaining, 50));
      } else {
        // yield
        await sleep(0);
      }
    }
  }

  async close(): Promise<void> {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    await this.flush(this.maxRetryWindowMs > 0 ? this.maxRetryWindowMs : 20000);
  }

  // ---------------- internal ----------------

  private async flushOnce(): Promise<void> {
    if (this.flushing) return;
    if (this.queue.length === 0) return;

    // If currently waiting for backoff timer, don't start another attempt
    if (this.retryTimer) return;

    this.flushing = true;

    const batch = this.queue.splice(0, this.batchMax);

    try {
      await this.postBatch(batch);

      // success: reset failure episode + backoff
      this.failureCount = 0;
      this.firstFailureAtMs = undefined;
      this.backoffMs = this.retryInitialMs;

      this.flushing = false;

      if (this.queue.length > 0) {
        setImmediate(() => void this.flushOnce());
      }
    } catch {
      // failure: requeue at front
      this.queue = batch.concat(this.queue);

      this.flushing = false;

      // update failure episode + apply caps
      const now = Date.now();
      if (this.firstFailureAtMs === undefined) this.firstFailureAtMs = now;
      this.failureCount += 1;

      const elapsed = now - this.firstFailureAtMs;
      const hitRetryCountCap =
        this.maxRetries > 0 && this.failureCount >= this.maxRetries;
      const hitTimeCap =
        this.maxRetryWindowMs > 0 && elapsed >= this.maxRetryWindowMs;

      if (hitRetryCountCap || hitTimeCap) {
        // Drop this batch (which is at the front)
        this.queue.splice(0, batch.length);

        // Reset episode so future logs can try again
        this.failureCount = 0;
        this.firstFailureAtMs = undefined;
        this.backoffMs = this.retryInitialMs;

        return;
      }

      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;

    const waitMs = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, this.retryMaxMs);

    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.flushOnce();
    }, waitMs);

    this.retryTimer.unref?.();
  }

  private async postBatch(lines: string[]): Promise<void> {
    const hecLines: string[] = [];

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      const parsed = safeJsonParse(trimmed) as any;
      const service =
        typeof parsed?.service === "string"
          ? parsed.service
          : "unknown-service";
      const epochSeconds = toEpochSeconds(parsed?.time);

      const hecEvent: Record<string, unknown> = {
        host: service,
        source: service, // default to serviceName
        sourcetype: this.sourcetype,
        event: parsed ?? { raw: trimmed },
      };

      if (epochSeconds !== undefined) hecEvent.time = epochSeconds;
      if (this.index) hecEvent.index = this.index;

      hecLines.push(JSON.stringify(hecEvent));
    }

    if (hecLines.length === 0) return;

    const body = hecLines.join("\n");

    const isHttps = this.url.protocol === "https:";
    const client = isHttps ? https : http;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Splunk ${this.options.token}`,
      "Content-Length": Buffer.byteLength(body).toString(),
    };

    const requestOptions: http.RequestOptions = {
      method: "POST",
      protocol: this.url.protocol,
      hostname: this.url.hostname,
      port: this.url.port ? Number(this.url.port) : isHttps ? 443 : 80,
      path: this.url.pathname + this.url.search,
      headers,
    };

    await new Promise<void>((resolve, reject) => {
      const req = client.request(requestOptions, (res) => {
        cleanup();
        res.resume();

        const ok =
          res.statusCode !== undefined &&
          res.statusCode >= 200 &&
          res.statusCode < 300;

        if (ok) return resolve();
        reject(new Error(`Splunk HEC HTTP ${res.statusCode ?? "unknown"}`));
      });

      // Hard kill timer (covers DNS/connect/TLS stalls)
      const killTimer = setTimeout(() => {
        req.destroy(new Error(`Splunk HEC timeout after ${this.timeoutMs}ms`));
      }, this.timeoutMs);
      (killTimer as any).unref?.();

      const cleanup = () => {
        clearTimeout(killTimer);
      };

      // Socket inactivity timeout too
      req.setTimeout(this.timeoutMs, () => {
        req.destroy(new Error(`Splunk HEC timeout after ${this.timeoutMs}ms`));
      });

      req.on("error", (err) => {
        cleanup();
        reject(err);
      });

      req.on("close", () => {
        cleanup();
      });

      req.write(body);
      req.end();
    });
  }
}

function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  const x = Math.floor(n);
  return Math.max(min, Math.min(max, x));
}

function safeJsonParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function toEpochSeconds(timeField: unknown): number | undefined {
  if (typeof timeField === "number") {
    return timeField > 1_000_000_000_000 ? timeField / 1000 : timeField;
  }
  if (typeof timeField === "string") {
    const t = Date.parse(timeField);
    if (!Number.isFinite(t)) return undefined;
    return t / 1000;
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
