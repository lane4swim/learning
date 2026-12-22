// TC-243 (D-31, §13.3, plan IU-051): from release 1 on, the site deploys only for v* tags. Reads
// .github/workflows/deploy.yml as text: its `on:` block must name tag pushes only, and no other
// event (no workflow_run after CI on main, no branch pushes, no manual dispatch).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/deploy.yml', 'utf8');

/** The lines of the top-level `on:` block, without comments and blank lines. */
function onBlock(text: string): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^on:\s*$/.test(line));
  if (start < 0) return [];
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    const content = line.replace(/#.*$/, '').trimEnd();
    if (content.trim() !== '') block.push(content);
  }
  return block;
}

describe('TC-243 deploy only for v* tags (D-31)', () => {
  it('is triggered by pushes of v* tags and nothing else', () => {
    expect(onBlock(workflow).map((line) => line.trim())).toEqual(['push:', "tags: ['v*']"]);
  });

  it('no longer deploys after CI on main', () => {
    expect(workflow).not.toMatch(/workflow_run|branches:/);
  });

  it('checks the tagged commit before it builds, and the smoke test expects that commit', () => {
    expect(workflow).toMatch(/run: npm run check/);
    expect(workflow).toMatch(/needs: verify/);
    expect(workflow).toMatch(/SHA: \$\{\{ github\.sha \}\}/);
  });
});
