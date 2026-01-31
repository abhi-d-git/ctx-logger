// src/logging/transports/datadogHttpTransport.ts

import type { LogTransport } from "../transport";
import type { DatadogHttpTransportConfig } from "../config/config";
import { getDatadogTraceFields } from "../tracing/datadogTraceBridge";
import http from "node:http";
import https from "node:https";

export class DatadogHttpTransport implements LogTransport {
  private readonly url: URL;

  private queue: string[] = [];
  private flushTimer?: NodeJS.Timeout;

  private flushing = false;
  private backoffMs: number;
  private retryTimer?: NodeJS.Timeout;

  // Failure episode tracking
  private failureCount = 0;
  private firstFailureAtMs: number | undefined;

  constructor(private readonly cfg: DatadogHttpTransportConfig) {
    if (!cfg.apiKey)
      throw new Error("DatadogHttpTransport: apiKey is required");
    if (!cfg.site) throw new Error("DatadogHttpTransport: site is required");

    this.url = new URL(`https://http-intake.logs.${cfg.site}/api/v2/logs`);
    this.backoffMs = cfg.retryInitialMs;

    this.flushTimer = setInterval(() => {
      void this.flushOnce();
    }, cfg.flushIntervalMs);

    this.flushTimer.unref?.();
  }

  write(line: string): void {
    if (this.queue.length >= this.cfg.queueMax) return; // drop newest when full

    this.queue.push(line);

    if (this.queue.length >= this.cfg.batchMax) {
      void this.flushOnce();
    }
  }

  async flush(timeoutMs?: number): Promise<void> {
    const cap =
      this.cfg.maxRetryWindowMs > 0 ? this.cfg.maxRetryWindowMs : 20000;
    const effectiveWait =
      timeoutMs === undefined ? cap : Math.min(Math.max(0, timeoutMs), cap);
    const deadline = Date.now() + effectiveWait;

    while (this.queue.length > 0) {
      if (Date.now() >= deadline) return;

      await this.flushOnce();

      if (this.retryTimer) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) return;
        await sleep(Math.min(remaining, 50));
      } else {
        await sleep(0);
      }
    }
  }

  async close(): Promise<void> {
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    await this.flush(
      this.cfg.maxRetryWindowMs > 0 ? this.cfg.maxRetryWindowMs : 20000,
    );
  }

  // ------------ internal ------------

  private async flushOnce(): Promise<void> {
    if (this.flushing) return;
    if (this.queue.length === 0) return;
    if (this.retryTimer) return;

    this.flushing = true;

    const batch = this.queue.splice(0, this.cfg.batchMax);

    try {
      await this.postBatch(batch);

      // success: reset episode + backoff
      this.failureCount = 0;
      this.firstFailureAtMs = undefined;
      this.backoffMs = this.cfg.retryInitialMs;

      this.flushing = false;

      if (this.queue.length > 0) {
        setImmediate(() => void this.flushOnce());
      }
    } catch {
      // failure: requeue at front
      this.queue = batch.concat(this.queue);

      this.flushing = false;

      const now = Date.now();
      if (this.firstFailureAtMs === undefined) this.firstFailureAtMs = now;
      this.failureCount += 1;

      const elapsed = now - this.firstFailureAtMs;
      const hitRetryCountCap =
        this.cfg.maxRetries > 0 && this.failureCount >= this.cfg.maxRetries;
      const hitTimeCap =
        this.cfg.maxRetryWindowMs > 0 && elapsed >= this.cfg.maxRetryWindowMs;

      if (hitRetryCountCap || hitTimeCap) {
        // Drop this batch
        this.queue.splice(0, batch.length);

        // Reset episode
        this.failureCount = 0;
        this.firstFailureAtMs = undefined;
        this.backoffMs = this.cfg.retryInitialMs;

        return;
      }

      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;

    const waitMs = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, this.cfg.retryMaxMs);

    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      void this.flushOnce();
    }, waitMs);

    this.retryTimer.unref?.();
  }

  private async postBatch(lines: string[]): Promise<void> {
    const events: any[] = [];

    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      const parsed = safeJsonParse(trimmed);
      if (!parsed || typeof parsed !== "object") continue;

      const e: Record<string, unknown> = { ...(parsed as any) };

      // Datadog helpers (do not overwrite service/env/version already present in your logs)
      if (this.cfg.source) e.ddsource = this.cfg.source;
      if (this.cfg.tags) e.ddtags = this.cfg.tags;

      // ✅ Implicit tracing injection (Datadog-only), best-effort
      if (this.cfg.tracing?.enabled) {
        const traceFields = getDatadogTraceFields(this.cfg.tracing);
        // Only add if non-empty
        if (traceFields && Object.keys(traceFields).length > 0) {
          Object.assign(e, traceFields);
        }
      }

      console.log("DD event (debug):", JSON.stringify(e));
      events.push(e);
    }

    if (events.length === 0) return;

    const body = JSON.stringify(events);

    const isHttps = this.url.protocol === "https:";
    const client = isHttps ? https : http;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "DD-API-KEY": this.cfg.apiKey,
      "Content-Length": Buffer.byteLength(body).toString(),
    };

    const requestOptions: http.RequestOptions = {
      method: "POST",
      protocol: this.url.protocol,
      hostname: this.url.hostname,
      port: this.url.port ? Number(this.url.port) : 443,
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
        reject(new Error(`Datadog Logs HTTP ${res.statusCode ?? "unknown"}`));
      });

      // Hard kill timer (covers DNS/connect/TLS stalls)
      const killTimer = setTimeout(() => {
        req.destroy(
          new Error(`Datadog Logs timeout after ${this.cfg.timeoutMs}ms`),
        );
      }, this.cfg.timeoutMs);
      (killTimer as any).unref?.();

      const cleanup = () => {
        clearTimeout(killTimer);
      };

      req.setTimeout(this.cfg.timeoutMs, () => {
        req.destroy(
          new Error(`Datadog Logs timeout after ${this.cfg.timeoutMs}ms`),
        );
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

function safeJsonParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
