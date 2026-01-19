// src/logging/transports/stdoutTransport.ts

import type { LogTransport } from "../transport";

export class StdoutTransport implements LogTransport {
  write(line: string): void {
    process.stdout.write(line);
  }

  async flush(_timeoutMs?: number): Promise<void> {
    return;
  }
}
