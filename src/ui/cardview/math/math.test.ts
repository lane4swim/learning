// TC-248 (FR-064, BR-054, NFR-PRIV-001): the math module typesets TeX in text nodes to SVG, leaves
// code and text outside delimiters alone, and gives card TeX no way to create links, classes,
// styles, ids or requests. Plan IU-038.
import { describe, expect, it } from 'vitest';
import { findMath, typesetMath } from './mathjax';

function rootWith(html: string): { shadow: ShadowRoot; root: HTMLElement } {
  const host = document.createElement('div');
  document.body.append(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const root = document.createElement('div');
  root.innerHTML = html; // test fixture, not card data
  shadow.append(root);
  return { shadow, root };
}

describe('findMath', () => {
  it('finds inline and display delimiters', () => {
    expect(findMath('a \\(x^2\\) b \\[y\\] c')).toEqual([
      { start: 2, end: 9, tex: 'x^2', display: false },
      { start: 12, end: 17, tex: 'y', display: true },
    ]);
  });

  it('ignores unclosed delimiters and escaped text', () => {
    expect(findMath('only \\( open')).toEqual([]);
    expect(findMath('plain $x$ text')).toEqual([]);
  });
});

describe('typesetMath', () => {
  it('replaces inline and display TeX with SVG', () => {
    const { shadow, root } = rootWith('<p>Area \\(\\pi r^2\\)</p><p>\\[\\frac{a}{b}\\]</p>');
    typesetMath(root, shadow);
    const containers = root.querySelectorAll('mjx-container');
    expect(containers).toHaveLength(2);
    expect(containers[0]?.querySelector('svg')).not.toBeNull();
    expect(containers[1]?.getAttribute('display')).toBe('true');
    expect(root.textContent).not.toContain('\\pi');
    expect(root.textContent).toContain('Area');
    expect(shadow.querySelectorAll('style[data-recall-math]')).toHaveLength(1);
  });

  it('draws the glyphs: every symbol has an outline and nothing points at a missing target', () => {
    const { shadow, root } = rootWith('<p>\\(e^{i\\pi} + 1 = 0\\)</p>');
    typesetMath(root, shadow);
    const svg = root.querySelector('mjx-container svg');
    // Glyphs are paths with outline data; a <use> without its link would draw nothing.
    const outlines = [...(svg?.querySelectorAll('path') ?? [])].filter((p) => (p.getAttribute('d') ?? '') !== '');
    expect(outlines.length).toBeGreaterThanOrEqual(6);
    expect(svg?.querySelectorAll('use')).toHaveLength(0);
  });

  it('adds the style sheet once for repeated runs', () => {
    const { shadow, root } = rootWith('<p>\\(a\\)</p>');
    typesetMath(root, shadow);
    root.append(Object.assign(document.createElement('p'), { textContent: '\\(b\\)' }));
    typesetMath(root, shadow);
    expect(shadow.querySelectorAll('style[data-recall-math]')).toHaveLength(1);
    expect(root.querySelectorAll('mjx-container')).toHaveLength(2);
  });

  it('leaves code, pre and text without delimiters alone', () => {
    const { shadow, root } = rootWith('<code>\\(x\\)</code><pre>\\[y\\]</pre><p>no math</p>');
    typesetMath(root, shadow);
    expect(root.querySelectorAll('mjx-container')).toHaveLength(0);
    expect(root.querySelector('code')?.textContent).toBe('\\(x\\)');
  });

  it.each([
    ['\\href', '\\(\\href{javascript:alert(1)}{x}\\)'],
    ['\\class', '\\(\\class{evil}{x}\\)'],
    ['\\style', '\\(\\style{background:url(https://evil.example/)}{x}\\)'],
    ['\\cssId', '\\(\\cssId{evil}{x}\\)'],
    ['\\unicode', '\\(\\unicode{x263A}\\)'],
    ['\\require', '\\(\\require{html}\\href{https://evil.example/}{x}\\)'],
    ['\\mmlToken', '\\(\\mmlToken{mi}[href="javascript:alert(1)"]{x}\\)'],
    ['unknown macro', '\\(\\undefinedthing{x}\\)'],
  ])('%s creates no link, attribute or request', (_name, tex) => {
    const { shadow, root } = rootWith(`<p>${tex}</p>`);
    typesetMath(root, shadow);
    const html = root.innerHTML;
    expect(root.querySelector('a')).toBeNull();
    expect(html).not.toMatch(/href=/i);
    expect(html).not.toMatch(/javascript:/i);
    expect(html).not.toMatch(/url\(/i);
    expect(html).not.toMatch(/class="evil"|id="evil"/);
    expect(html).not.toMatch(/\son\w+=/i);
  });
});
