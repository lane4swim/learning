// Timing helpers of the release bench (TC-080…TC-082). In-page timers start at the click and stop
// when the awaited element is in the DOM, then one animation frame later (the frame that paints it),
// so the Playwright round trip is not counted.
import type { Page } from '@playwright/test';

export interface Timing {
  name: string;
  runs: number[];
  p50: number;
  p95: number;
  budget: number;
}

export function percentile(sorted: readonly number[], p: number): number {
  const at = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, at)] ?? 0;
}

export function summarise(name: string, runs: readonly number[], budget: number): Timing {
  const rounded = runs.map((r) => Math.round(r));
  const sorted = [...rounded].sort((a, b) => a - b);
  return { name, runs: rounded, p50: percentile(sorted, 50), p95: percentile(sorted, 95), budget };
}

/** What a timer waits for: an element matching `selector`, containing `text` when given. */
export interface Until {
  selector: string;
  text?: string;
}

/**
 * Clicks `click` (a CSS selector) in the page and returns the milliseconds until every `until`
 * holds and one more frame has run.
 */
export function timeClick(page: Page, click: string, until: readonly Until[], timeoutMs = 30_000): Promise<number> {
  return page.evaluate(
    async ({ click, until, timeoutMs }) => {
      const met = (): boolean =>
        until.every(({ selector, text }) =>
          [...document.querySelectorAll(selector)].some((el) => text === undefined || el.textContent.includes(text)),
        );
      const target = document.querySelector<HTMLElement>(click);
      if (!target) throw new Error(`nothing matches ${click}`);
      const start = performance.now();
      target.click();
      await new Promise<void>((resolve, reject) => {
        const done = (): void => {
          observer.disconnect();
          clearTimeout(timer);
          requestAnimationFrame(() => {
            resolve();
          });
        };
        const observer = new MutationObserver(() => {
          if (met()) done();
        });
        const timer = setTimeout(() => {
          observer.disconnect();
          reject(new Error(`timed out waiting for ${JSON.stringify(until)}`));
        }, timeoutMs);
        observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
        if (met()) done();
      });
      return performance.now() - start;
    },
    { click, until, timeoutMs },
  );
}
