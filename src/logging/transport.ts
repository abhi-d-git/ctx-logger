// src/logging/transport.ts

export interface LogTransport {
  /**
   * Write a single NDJSON line (must include trailing newline).
   * Must be non-blocking from caller perspective.
   */
  write(line: string): void;

  /**
   * Flush buffered writes, if any.
   * For stdout this is typically a no-op.
   */
  flush(timeoutMs?: number): Promise<void>;

  /**
   * Optional close hook for transports with resources (http agents, timers, etc.)
   */
  close?(): Promise<void>;
}
