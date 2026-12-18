// Shared helpers for the card view E2E tests (plan IU-031). They drive the test-only mount hook
// window.__recallCardView, which exists only in `--mode e2e` builds (src/ui/cardview/e2e.tsx).
/// <reference types="node" />
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

export interface MountCard {
  html: string;
  css: string;
  bodyClasses: string[];
  audio: string[];
  typeAnswer?: { expected?: string; comparison?: string };
}

export interface MountOptions {
  nightMode?: boolean;
  mobile?: boolean;
  /** Media name → URL (data: URLs in tests); other names use <base>media/. */
  mediaUrls?: Record<string, string>;
  autoplay?: boolean;
  gesture?: boolean;
}

export interface CardViewHook {
  mount(card: MountCard, options?: MountOptions): void;
  unmount(): void;
  /** The card object the view was given, as JSON after display (stored data must not change). */
  mountedCard(): string | null;
  events: Array<{ type: string; value: unknown }>;
}

declare global {
  interface Window {
    __recallCardView?: CardViewHook;
    __pwned?: unknown;
    __cspViolations?: string[];
  }
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const MALICIOUS_DIR = join(HERE, '../../fixtures/malicious/cards');

export interface MaliciousCard {
  name: string;
  description: string;
  html: string;
  css: string;
}

export function maliciousCards(): MaliciousCard[] {
  return readdirSync(MALICIOUS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({
      name: f.replace(/\.json$/, ''),
      ...(JSON.parse(readFileSync(join(MALICIOUS_DIR, f), 'utf8')) as Omit<MaliciousCard, 'name'>),
    }));
}

/** Opens the app and waits for the test hook; records CSP violations from the start. */
export async function openHarness(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations?.push(`${event.disposition} ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  await page.goto('./');
  await page.waitForFunction(() => window.__recallCardView !== undefined && window.__recall !== undefined);
}

export async function mount(page: Page, card: MountCard, options: MountOptions = {}): Promise<Locator> {
  await page.evaluate(({ card, options }) => window.__recallCardView?.mount(card, options), { card, options });
  const view = page.locator('#e2e-cardview .cardview');
  await expect(view).toBeVisible();
  return view;
}

/** The card host element (the containment boundary). */
export const cardHost = (page: Page): Locator => page.locator('#e2e-cardview .cardview-card');

/**
 * TC-092 visual comparison against an owner-approved baseline. A missing baseline is written to
 * playwright-report/cardview-baselines/ (uploaded by CI on failure) and fails the test, so the
 * owner can review the images before they are committed.
 */
export async function expectBaseline(locator: Locator, name: string, testInfo: TestInfo): Promise<void> {
  const baseline = testInfo.snapshotPath(name, { kind: 'screenshot' });
  if (existsSync(baseline)) {
    await expect.soft(locator).toHaveScreenshot(name, { animations: 'disabled', maxDiffPixelRatio: 0.01 });
    return;
  }
  const target = join('playwright-report', 'cardview-baselines', relative(dirname(testInfo.file), baseline));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, await locator.screenshot({ animations: 'disabled' }));
  expect
    .soft(false, `Baseline ${relative(process.cwd(), baseline)} awaits owner approval; candidate written to ${target}`)
    .toBe(true);
}
