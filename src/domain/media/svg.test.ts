// TC-144: BR-056 rule for SVG media files (FR-136): an own allowlist sanitiser without a DOM;
// active content is removed, CSS animations stay, the removed kinds are reported. Plan IU-037.
import { describe, expect, it } from 'vitest';
import { cleanSvg, type RemovedKind } from './svg';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const XLINK = 'xmlns:xlink="http://www.w3.org/1999/xlink"';

interface Row {
  why: string;
  input: string;
  expected: string;
  removed: RemovedKind[];
}

const ANIMATION =
  `<svg ${NS} viewBox="0 0 10 10"><style>@keyframes d{to{stroke-dashoffset:0}} path{animation:d 1s linear both}</style>` +
  `<path d="M0 0L9 9" style="stroke-dasharray:20;stroke-dashoffset:20;animation-delay:0.5s" stroke="#000" fill="none"/></svg>`;

const ROWS: Row[] = [
  {
    why: 'script elements are removed with their content',
    input: `<svg ${NS}><script>alert(1)</script><rect width="1" height="1"/><script type="text/ecmascript"><![CDATA[x()]]></script></svg>`,
    expected: `<svg ${NS}><rect width="1" height="1"/></svg>`,
    removed: ['script'],
  },
  {
    why: 'foreignObject is removed with its HTML content',
    input: `<svg ${NS}><foreignObject width="9" height="9"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></body></foreignObject><circle r="2"/></svg>`,
    expected: `<svg ${NS}><circle r="2"/></svg>`,
    removed: ['foreignObject'],
  },
  {
    why: 'SMIL elements are removed (animate, set, animateMotion, animateTransform)',
    input: `<svg ${NS}><rect width="1"><animate attributeName="x" to="5"/><set attributeName="fill" to="red"/></rect><g><animateMotion path="M0 0"/><animateTransform attributeName="transform"/></g></svg>`,
    expected: `<svg ${NS}><rect width="1"/><g/></svg>`,
    removed: ['smil'],
  },
  {
    why: 'event handler attributes are removed, in any letter case',
    input: `<svg ${NS} onload="alert(1)"><rect onclick="a()" ONMOUSEOVER="b()" width="2"/></svg>`,
    expected: `<svg ${NS}><rect width="2"/></svg>`,
    removed: ['event-handler'],
  },
  {
    why: 'href and xlink:href that are not #fragments are removed; fragments stay',
    input: `<svg ${NS} ${XLINK}><use href="http://evil.example/x.svg#a"/><use xlink:href="#a"/><use xlink:href="javascript:alert(1)"/><use href=" #b"/></svg>`,
    expected: `<svg ${NS} ${XLINK}><use/><use xlink:href="#a"/><use/><use/></svg>`,
    removed: ['external-href'],
  },
  {
    why: 'image elements stay only with a relative media name',
    input: `<svg ${NS}><image href="pic.png" width="5"/><image href="https://evil.example/t.png"/><image href="data:image/png;base64,AAAA"/><image href="../x.png"/><image width="1"/></svg>`,
    expected: `<svg ${NS}><image href="pic.png" width="5"/></svg>`,
    removed: ['image'],
  },
  {
    why: 'DOCTYPE and entity declarations are dropped; undefined entity references are removed',
    input: `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "boom"><!ENTITY y SYSTEM "file:///etc/passwd">]><svg ${NS}><text>a&x;b&y;</text></svg>`,
    expected: `<svg ${NS}><text>ab</text></svg>`,
    removed: ['doctype', 'entity'],
  },
  {
    why: 'processing instructions are removed (the XML declaration silently)',
    input: `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet href="http://evil.example/a.css"?><svg ${NS}/>`,
    expected: `<svg ${NS}/>`,
    removed: ['processing-instruction'],
  },
  {
    why: 'elements outside the allowlist are removed with their subtree',
    input: `<svg ${NS}><a href="javascript:alert(1)"><rect/></a><metadata><x/></metadata><iframe src="x"/><filter id="f"><feGaussianBlur/></filter><g id="k"/></svg>`,
    expected: `<svg ${NS}><g id="k"/></svg>`,
    removed: ['element'],
  },
  {
    why: 'attributes outside the allowlist are removed; data- and aria- attributes stay',
    input: `<svg ${NS} xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"><g inkscape:label="L" data-stroke="1" aria-label="x" formaction="y"/></svg>`,
    expected: `<svg ${NS}><g data-stroke="1" aria-label="x"/></svg>`,
    removed: ['attribute'],
  },
  {
    why: 'CSS animations and transitions stay unchanged (stroke-by-stroke playback)',
    input: ANIMATION,
    expected: ANIMATION,
    removed: [],
  },
  {
    why: 'comments are dropped; text and attribute values are re-escaped',
    input: `<svg ${NS}><!-- c --><text x="1" class="a&amp;b &quot;q&quot;">1 &lt; 2 &amp;&amp; 3 &gt; 2 &#169;&#x41;</text></svg>`,
    expected: `<svg ${NS}><text x="1" class="a&amp;b &quot;q&quot;">1 &lt; 2 &amp;&amp; 3 &gt; 2 \u00a9A</text></svg>`,
    removed: [],
  },
  {
    why: 'CDATA in style becomes escaped text',
    input: `<svg ${NS}><style><![CDATA[g > rect { fill: red }]]></style></svg>`,
    expected: `<svg ${NS}><style>g &gt; rect { fill: red }</style></svg>`,
    removed: [],
  },
  {
    why: 'everything at once: kinds are reported once each, sorted',
    input: `<!DOCTYPE svg><svg ${NS} onload="x()"><script>y()</script><foreignObject/><set/><use href="//evil.example/a"/>${ANIMATION.slice(ANIMATION.indexOf('<style>'), -'</svg>'.length)}</svg>`,
    expected: ANIMATION.replace(' viewBox="0 0 10 10">', '><use/>'),
    removed: ['doctype', 'event-handler', 'external-href', 'foreignObject', 'script', 'smil'],
  },
];

describe('TC-144 cleanSvg (BR-056 file rule)', () => {
  it.each(ROWS)('$why', ({ input, expected, removed }) => {
    const result = cleanSvg(input);
    expect(result).toEqual({ ok: true, svg: expected, removed });
  });

  it('the cleaned output is stable when cleaned again', () => {
    for (const { input } of ROWS) {
      const first = cleanSvg(input);
      if (!first.ok) throw new Error(first.message);
      expect(cleanSvg(first.svg)).toEqual({ ok: true, svg: first.svg, removed: [] });
    }
  });

  it.each([
    ['not xml at all', 'hello'],
    ['mismatched end tag', `<svg ${NS}><g></svg>`],
    ['unclosed root', `<svg ${NS}><g/>`],
    ['root is not svg', '<html><body/></html>'],
    ['unterminated attribute', `<svg ${NS} width="1></svg>`],
    ['two roots', `<svg ${NS}/><svg ${NS}/>`],
    ['unterminated comment', `<svg ${NS}><!-- x</svg>`],
    ['bare ampersand', `<svg ${NS}><text>a & b</text></svg>`],
  ])('a parse error (%s) is returned with a position, never a partial file', (_why, input) => {
    const result = cleanSvg(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(typeof result.message).toBe('string');
      expect(result.position).toBeGreaterThanOrEqual(0);
    }
  });
});
