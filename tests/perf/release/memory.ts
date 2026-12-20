// Peak JavaScript heap of the page and its workers while a task runs (NFR-PERF-006), sampled through
// the Chrome DevTools Protocol: Runtime.getHeapUsage on the page and on every dedicated worker the
// page starts (Target auto-attach). Chromium only; other engines report nothing (`null`). The heap is
// what the app holds; Blobs handed to IndexedDB live outside it, in the browser's storage process.
import type { CDPSession, Page } from '@playwright/test';

interface HeapUsage {
  usedSize: number;
  totalSize: number;
}

export interface HeapPeak {
  /** Highest sum of page and worker heaps seen, in MB. */
  peakMb: number;
  samples: number;
  workers: number;
}

export class HeapSampler {
  private readonly workerSessions = new Set<string>();
  private nextId = 1;
  private readonly pending = new Map<number, (usage: number) => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private peak = 0;
  private samples = 0;

  private constructor(private readonly cdp: CDPSession) {}

  static async start(page: Page, browserName: string, intervalMs = 200): Promise<HeapSampler | null> {
    if (browserName !== 'chromium') return null;
    const cdp = await page.context().newCDPSession(page);
    const sampler = new HeapSampler(cdp);
    cdp.on('Target.attachedToTarget', (event: { sessionId: string; targetInfo: { type: string } }) => {
      if (event.targetInfo.type === 'worker') sampler.workerSessions.add(event.sessionId);
    });
    cdp.on('Target.detachedFromTarget', (event: { sessionId: string }) => {
      sampler.workerSessions.delete(event.sessionId);
    });
    cdp.on('Target.receivedMessageFromTarget', (event: { message: string }) => {
      const reply = JSON.parse(event.message) as { id?: number; result?: HeapUsage };
      if (reply.id === undefined) return;
      sampler.pending.get(reply.id)?.(reply.result?.usedSize ?? 0);
      sampler.pending.delete(reply.id);
    });
    await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
    sampler.timer = setInterval(() => void sampler.sample(), intervalMs);
    await sampler.sample();
    return sampler;
  }

  private workerHeap(sessionId: string): Promise<number> {
    const id = this.nextId++;
    return new Promise<number>((resolve) => {
      this.pending.set(id, resolve);
      setTimeout(() => {
        if (this.pending.delete(id)) resolve(0);
      }, 2000);
      void this.cdp
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({ id, method: 'Runtime.getHeapUsage' }),
        })
        .catch(() => {
          if (this.pending.delete(id)) resolve(0);
        });
    });
  }

  private async sample(): Promise<void> {
    try {
      const page = (await this.cdp.send('Runtime.getHeapUsage')) as HeapUsage;
      const workers = await Promise.all([...this.workerSessions].map((s) => this.workerHeap(s)));
      const total = page.usedSize + workers.reduce((a, b) => a + b, 0);
      this.samples += 1;
      if (total > this.peak) this.peak = total;
    } catch {
      // A sample during a navigation can fail; the next one counts.
    }
  }

  get workers(): number {
    return this.workerSessions.size;
  }

  async stop(): Promise<HeapPeak> {
    if (this.timer) clearInterval(this.timer);
    await this.sample();
    const result = {
      peakMb: Math.round(this.peak / 1e5) / 10,
      samples: this.samples,
      workers: this.workerSessions.size,
    };
    await this.cdp.detach().catch(() => undefined);
    return result;
  }
}
