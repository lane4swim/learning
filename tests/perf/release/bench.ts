// Release bench page (TC-080…TC-082, plan IU-050): /learning/bench/bench.html on GitHub Pages
// (built beside the app, never precached, D-73) or /learning/tests/perf/release/bench.html on the
// dev server (`npm run dev -- --host`), also on an iPhone. It drives the
// app in a same-origin frame through its screens, as release.bench.spec.ts does in Playwright, with
// the files generated in the browser by the IU-015 generator, and logs p50/p95 per budget.
// Differences from the Playwright run: the dev server has no service worker, so "start to deck list"
// is a reload with the HTTP cache warm, not an installed start; memory (NFR-PERF-006) is read in
// Safari's Web Inspector (Timelines → Memory) while steps 2 and 3 run.
import { streamingSha256 } from '../../../src/domain/backup/sha256';
import { writeBackup } from '../../../src/domain/backup/write';
import deImport from '../../../src/ui/i18n/de/import.json';
import enImport from '../../../src/ui/i18n/en/import.json';
import { DS06, WRITE_OPTIONS, dataset, type DatasetSpec } from '../../../tools/gen-collections/collection';
import { summarise, type Timing } from './timing';

const RESTORE_SPEC: DatasetSpec = { ...DS06, name: 'ds06-50k', notes: 25_000, revlog: 500_000 };
const CSV_ROWS = 30_000;

const out = document.getElementById('out');
const frame = document.getElementById('app') as HTMLIFrameElement;
const log = (line: string): void => {
  if (out) out.textContent += `${line}\n`;
};
const both = (key: keyof typeof enImport): string[] => [enImport[key], deImport[key]];

const doc = (): Document => {
  const d = frame.contentDocument;
  if (!d) throw new Error('the app frame is not on this origin');
  return d;
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Resolves when `test` holds in the frame (checked on every DOM change), one frame later. */
function until(test: () => boolean, timeoutMs = 20 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const d = doc();
    const done = (): void => {
      observer.disconnect();
      clearTimeout(timer);
      requestAnimationFrame(() => {
        resolve();
      });
    };
    const observer = new MutationObserver(() => {
      if (test()) done();
    });
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error('timed out'));
    }, timeoutMs);
    observer.observe(d, { subtree: true, childList: true, characterData: true, attributes: true });
    if (test()) done();
  });
}

function byText(selector: string, texts: readonly string[]): HTMLElement | undefined {
  return [...doc().querySelectorAll<HTMLElement>(selector)].find((el) => texts.includes(el.textContent.trim()));
}

function headingShown(texts: readonly string[]): boolean {
  return byText('h2, h3', texts) !== undefined;
}

async function go(path: string): Promise<void> {
  const loaded = new Promise<void>((resolve) => {
    frame.addEventListener(
      'load',
      () => {
        resolve();
      },
      { once: true },
    );
  });
  frame.src = `/learning/${path}`;
  await loaded;
  await until(() => doc().querySelector('h2') !== null);
}

async function choose(file: File): Promise<void> {
  await go('import');
  const input = doc().querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input on the import screen');
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function backupFile(spec: DatasetSpec, name: string): Promise<File> {
  log(`generating ${name}…`);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  await writeBackup(
    dataset(spec).source,
    { ...WRITE_OPTIONS, includeMedia: false },
    {
      createHasher: streamingSha256,
      write: (c) => chunks.push(new Uint8Array(c)),
    },
  );
  return new File(chunks, name, { type: 'application/zip' });
}

async function restore(file: File): Promise<number> {
  await choose(file);
  await until(() => byText('button', both('backup.restore')) !== undefined);
  byText('button', both('backup.restore'))?.click();
  await until(() => byText('button', both('confirm.replace')) !== undefined);
  const start = performance.now();
  byText('button', both('confirm.replace'))?.click();
  await until(() => headingShown(both('report.backupTitle')));
  return (performance.now() - start) / 1000;
}

function print(t: Timing): void {
  log(
    `${t.name}: p50 ${String(t.p50)}, p95 ${String(t.p95)} (budget ${String(t.budget)}) ${t.p95 <= t.budget ? 'OK' : 'OVER'}`,
  );
}

async function csvStep(): Promise<void> {
  const lines = ['#separator:comma', '#html:false', '#notetype:Basic', '#deck:CSV perf'];
  for (let i = 0; i < CSV_ROWS; i += 1) lines.push(`Wort ${String(i)},word number ${String(i)}`);
  await choose(new File([`${lines.join('\n')}\n`], 'perf.csv', { type: 'text/csv' }));
  await until(() => byText('button', both('start')) !== undefined);
  const start = performance.now();
  byText('button', both('start'))?.click();
  await until(() => headingShown(both('report.textTitle')));
  const seconds = (performance.now() - start) / 1000;
  log(`NFR-PERF-004 CSV import ${String(CSV_ROWS)} rows: ${seconds.toFixed(1)} s (budget 20 s)`);
}

async function restoreStep(): Promise<void> {
  const seconds = await restore(await backupFile(RESTORE_SPEC, 'perf-50k.recall'));
  log(`NFR-PERF-004 restore 50k cards / 500k revlog: ${seconds.toFixed(1)} s (budget 60 s)`);
}

async function ds06Step(): Promise<void> {
  const seconds = await restore(await backupFile(DS06, 'ds06.recall'));
  log(`DS-06 restore (not budgeted): ${seconds.toFixed(1)} s`);
}

async function statsStep(): Promise<void> {
  const runs: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    await go('about');
    const link = doc().querySelector<HTMLElement>('nav a[href$="/stats"]');
    const start = performance.now();
    link?.click();
    await until(
      () =>
        doc().querySelector('main figure svg') !== null &&
        /200[,.\u202f ]000/.test(doc().querySelector('main')?.textContent ?? ''),
    );
    if (i > 0) runs.push(performance.now() - start);
  }
  print(summarise('NFR-PERF-007 statistics screen (ms)', runs, 2000));
}

async function startStep(): Promise<void> {
  const runs: number[] = [];
  for (let i = 0; i < 11; i += 1) {
    const start = performance.now();
    await go('');
    await until(() => doc().querySelector('ul.deck-tree > li [role="group"]') !== null);
    if (i > 0) runs.push(performance.now() - start);
  }
  print(summarise('NFR-PERF-002 start to deck list, warm HTTP cache (ms)', runs, 2000));
}

async function answerStep(): Promise<void> {
  await go('');
  // The deck list loads after the heading: wait for the deck, not only for the screen.
  const find = (): HTMLAnchorElement | undefined =>
    [...doc().querySelectorAll<HTMLAnchorElement>('ul.deck-tree a')].find((a) => a.textContent.trim() === 'Languages');
  await until(() => find() !== undefined, 60_000).catch(() => {
    throw new Error('no deck "Languages": restore DS-06 first (step 3)');
  });
  const languages = find();
  if (!languages) throw new Error('no deck "Languages": restore DS-06 first (step 3)');
  await go(`study/${languages.href.split('/').pop() ?? ''}`);
  const runs: number[] = [];
  for (let i = 0; i < 53; i += 1) {
    await until(() => doc().querySelector('.study__show') !== null);
    doc().querySelector<HTMLElement>('.study__show')?.click();
    await until(() => doc().querySelector('.study__rating--3') !== null);
    await sleep(50);
    const start = performance.now();
    doc().querySelector<HTMLElement>('.study__rating--3')?.click();
    await until(() => doc().querySelector('.study__show') !== null);
    if (i >= 3) runs.push(performance.now() - start);
  }
  print(summarise('NFR-PERF-001 answer latency (ms)', runs, 100));
}

const steps: Record<string, () => Promise<void>> = {
  csv: csvStep,
  restore: restoreStep,
  ds06: ds06Step,
  stats: statsStep,
  start: startStep,
  answer: answerStep,
};
// The steps replace the app's data in this browser: they stay disabled until the owner confirms.
const confirmBox = document.getElementById('confirm') as HTMLInputElement | null;
confirmBox?.addEventListener('change', () => {
  for (const id of Object.keys(steps)) {
    const button = document.getElementById(id) as HTMLButtonElement | null;
    if (button) button.disabled = !confirmBox.checked;
  }
});
for (const [id, step] of Object.entries(steps)) {
  document.getElementById(id)?.addEventListener('click', () => {
    log(`— ${id} (${navigator.userAgent})`);
    step().catch((error: unknown) => {
      log(`failed: ${String(error)}`);
    });
  });
}
