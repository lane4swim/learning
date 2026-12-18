// TC-197: the BR-054 / BR-056 sanitiser table — kept and removed elements, attributes and URL
// schemes; remote URLs → placeholder; relative media → <base>media/; removed kinds reported.
// Plan IU-031 (FR-063, NFR-PRIV-002).
import { describe, expect, it } from 'vitest';
import { sanitizeCard, INDICATOR_KINDS, type RemovedKind } from './sanitize';

const mediaUrl = (name: string) => `/learning/media/${encodeURIComponent(name)}`;

function run(html: string, knownFamilies: string[] = []) {
  const result = sanitizeCard(html, { mediaUrl, fontPrefix: 'rc-', knownFamilies });
  const box = document.createElement('div');
  box.append(result.fragment);
  return { ...result, html: box.innerHTML, box };
}

describe('TC-197 removed active content (BR-054)', () => {
  const cases: Array<[name: string, html: string, removed: RemovedKind, mustNotContain: RegExp]> = [
    ['script element', '<b>a</b><script>alert(1)</script>', 'script', /script|alert/],
    ['inline handler', '<img src="x.png" onerror="alert(1)">', 'eventHandler', /onerror|alert/],
    ['handler on any element', '<div onclick="x()" onmouseover="y()">t</div>', 'eventHandler', /onclick|onmouseover/],
    ['javascript: link', '<a href="javascript:alert(1)">x</a>', 'javascriptUrl', /javascript/],
    ['javascript: with entities and spaces', '<a href=" jav&#x09;ascript:alert(1)">x</a>', 'javascriptUrl', /alert/],
    ['vbscript: link', '<a href="vbscript:msgbox">x</a>', 'javascriptUrl', /vbscript/],
    ['iframe', '<iframe src="https://evil.example/"></iframe>t', 'frame', /iframe|evil/],
    ['iframe srcdoc', '<iframe srcdoc="<script>alert(1)</script>"></iframe>', 'frame', /srcdoc|alert/],
    ['object', '<object data="x.swf"></object>', 'frame', /object|swf/],
    ['embed', '<embed src="x.swf">', 'frame', /embed/],
    ['applet', '<applet code="x"></applet>', 'frame', /applet/],
    ['form', '<form action="https://evil.example/"><input name="q"></form>', 'form', /form|evil/],
    ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.example/">', 'meta', /meta|evil/],
    ['base', '<base href="https://evil.example/">', 'meta', /base|evil/],
    ['link stylesheet', '<link rel="stylesheet" href="https://evil.example/x.css">', 'meta', /link|evil/],
    ['template', '<template><img src=x onerror=alert(1)></template>', 'template', /template|alert/],
    ['svg script', '<svg><script>alert(1)</script><rect/></svg>', 'script', /script|alert/],
    ['svg onload', '<svg onload="alert(1)"><rect/></svg>', 'eventHandler', /onload/],
    ['foreignObject', '<svg><foreignObject><p>x</p></foreignObject></svg>', 'svgActive', /foreignobject|<p>/i],
    ['SMIL animate', '<svg><rect><animate attributeName="x" to="9"/></rect></svg>', 'svgActive', /animate/],
    ['SMIL set', '<svg><rect><set attributeName="fill" to="red"/></rect></svg>', 'svgActive', /<set/],
    ['animateMotion', '<svg><animateMotion path="M0 0"/></svg>', 'svgActive', /animatemotion/i],
    ['animateTransform', '<svg><animateTransform type="rotate"/></svg>', 'svgActive', /animatetransform/i],
    ['external use href', '<svg><use href="https://evil.example/x.svg#a"/></svg>', 'svgActive', /evil/],
    ['external xlink:href', '<svg><use xlink:href="other.svg#a"/></svg>', 'svgActive', /other\.svg/],
    ['svg element outside the allowlist', '<svg><feImage href="x.png"/><rect/></svg>', 'svgActive', /feimage/i],
    ['remote svg image', '<svg><image href="https://evil.example/x.png"/></svg>', 'remoteUrl', /evil/],
    ['file: URL', '<a href="file:///etc/passwd">x</a>', 'unsafeUrl', /file:/],
    ['data: HTML', '<a href="data:text/html,<script>alert(1)</script>">x</a>', 'unsafeUrl', /data:/],
    ['data: on audio', '<audio src="data:audio/mp3;base64,AAAA"></audio>', 'unsafeUrl', /data:/],
    ['remote link', '<a href="https://example.org/page">read</a>', 'remoteUrl', /example\.org/],
    [
      '@import in a style element',
      '<style>@import url(https://evil.example/x.css); b{color:red}</style>',
      'cssImport',
      /@import|evil/,
    ],
    [
      'remote url() in a style attribute',
      '<div style="background:url(https://evil.example/t.gif)">x</div>',
      'remoteUrl',
      /evil/,
    ],
  ];
  it.each(cases)('%s', (_name, html, kind, forbidden) => {
    const out = run(html);
    expect(out.removed).toContain(kind);
    expect(out.html).not.toMatch(forbidden);
  });

  it('a stray <frame> is dropped by the HTML parser before sanitising', () => {
    expect(run('<frame src="x.html">t').html).toBe('t');
  });

  it('keeps the text around removed elements', () => {
    const out = run('<p>before<script>x()</script>after</p><iframe></iframe>');
    expect(out.html).toBe('<p>beforeafter</p>');
  });

  it('reports each kind once, sorted', () => {
    expect(run('<script></script><script></script><b onclick="x">y</b><iframe></iframe>').removed).toEqual([
      'eventHandler',
      'frame',
      'script',
    ]);
  });

  it('reports nothing for clean content', () => {
    expect(run('<div class="x">plain <b>text</b></div>').removed).toEqual([]);
  });

  it('the indicator kinds are all kinds except remote resources (they show placeholders)', () => {
    expect(INDICATOR_KINDS).not.toContain('remoteUrl');
    expect(INDICATOR_KINDS).toEqual(expect.arrayContaining(['script', 'eventHandler', 'javascriptUrl', 'frame']));
  });
});

describe('TC-197 kept content (BR-054)', () => {
  it.each([
    ['formatting', '<b>b</b><i>i</i><u>u</u><s>s</s><sub>1</sub><sup>2</sup><br><hr><span>s</span><div>d</div>'],
    ['tables', '<table><thead><tr><th>h</th></tr></thead><tbody><tr><td colspan="2">c</td></tr></tbody></table>'],
    ['lists', '<ul><li>a</li></ul><ol start="3"><li>b</li></ol><dl><dt>t</dt><dd>d</dd></dl>'],
    ['ruby', '<ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp></ruby>'],
    ['details', '<details open=""><summary>more</summary>hidden</details>'],
    ['class and style attributes', '<div class="front big" style="color: red; font-size: 2em">x</div>'],
    ['code and pre', '<pre><code>let x = 1;</code></pre>'],
  ])('%s', (_name, html) => {
    expect(run(html).html).toBe(html);
  });

  it('keeps style elements (scoped) and blob:/data: image URLs', () => {
    const out = run('<style>.x{color:red}</style><img src="blob:https://app/1"><img src="data:image/png;base64,AAAA">');
    expect(out.box.querySelector('style')?.textContent).toContain('.x');
    expect(out.box.querySelectorAll('img')[0]?.getAttribute('src')).toBe('blob:https://app/1');
    expect(out.box.querySelectorAll('img')[1]?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(out.removed).toEqual([]);
  });

  it('keeps audio and video with media sources', () => {
    const out = run('<audio controls src="a.mp3"></audio><video poster="p.jpg"><source src="v.mp4"></video>');
    expect(out.box.querySelector('audio')?.getAttribute('src')).toBe('/learning/media/a.mp3');
    expect(out.box.querySelector('video')?.getAttribute('poster')).toBe('/learning/media/p.jpg');
    expect(out.box.querySelector('source')?.getAttribute('src')).toBe('/learning/media/v.mp4');
  });
});

describe('TC-197 media and remote URLs (BR-054, NFR-PRIV-002)', () => {
  it('rewrites relative media names to <base>media/<encoded name>', () => {
    const out = run('<img src="my cat%20pic.jpg"><img src="ünï.png"><a href="sheet.pdf">pdf</a>');
    const imgs = out.box.querySelectorAll('img');
    expect(imgs[0]?.getAttribute('src')).toBe('/learning/media/my%20cat%20pic.jpg');
    expect(imgs[1]?.getAttribute('src')).toBe('/learning/media/%C3%BCn%C3%AF.png');
    expect(out.box.querySelector('a')?.getAttribute('href')).toBe('/learning/media/sheet.pdf');
  });

  it('replaces remote images with a placeholder and loads nothing', () => {
    const out = run('<img src="https://tracker.example/p.gif" alt="logo"><img src="//cdn.example/x.png">');
    expect(out.box.querySelectorAll('img')).toHaveLength(0);
    const placeholders = out.box.querySelectorAll('[data-recall-remote]');
    expect(placeholders).toHaveLength(2);
    expect(placeholders[0]?.getAttribute('data-recall-remote')).toBe('image');
    expect(out.html).not.toMatch(/tracker|cdn\.example/);
    expect(out.removed).toEqual(['remoteUrl']);
  });

  it('removes remote audio/video sources and srcset', () => {
    const out = run(
      '<video src="https://x.example/v.mp4"></video><img src="a.png" srcset="https://x.example/2x.png 2x">',
    );
    expect(out.html).not.toMatch(/x\.example/);
    expect(out.box.querySelector('img')?.getAttribute('src')).toBe('/learning/media/a.png');
  });

  it('rewrites url() in style attributes like note type CSS', () => {
    const out = run('<div style="background-image: url(\'bg.png\')">x</div>');
    expect(out.box.querySelector('div')?.getAttribute('style')).toContain('url("/learning/media/bg.png")');
  });
});

describe('TC-197 inline SVG (BR-056)', () => {
  it('keeps allowed elements, presentation attributes, CSS animation and fragment references', () => {
    const svg =
      '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="red"></stop></linearGradient>' +
      '<symbol id="s"><path d="M0 0L9 9"></path></symbol></defs>' +
      '<style>.st{stroke-dasharray:20;animation:draw 1s 0.5s forwards}@keyframes draw{to{stroke-dashoffset:0}}</style>' +
      '<g transform="scale(1)"><path class="st" d="M1 1L5 5" stroke="black" stroke-width="2" fill="none"></path>' +
      '<use href="#s"></use><circle cx="5" cy="5" r="2" fill="url(#g)"></circle>' +
      '<text x="1" y="9">t<tspan>s</tspan></text></g><title>t</title></svg>';
    const out = run(svg);
    expect(out.removed).toEqual([]);
    for (const tag of [
      'linearGradient',
      'stop',
      'symbol',
      'path',
      'style',
      'use',
      'circle',
      'text',
      'tspan',
      'title',
    ]) {
      expect(out.box.querySelector(tag), tag).not.toBeNull();
    }
    expect(out.box.querySelector('use')?.getAttribute('href')).toBe('#s');
    expect(out.box.querySelector('svg style')?.textContent).toContain('@keyframes draw');
  });

  it('keeps svg image elements only with relative media names', () => {
    const out = run('<svg><image href="pic.png"></image></svg>');
    expect(out.box.querySelector('image')?.getAttribute('href')).toBe('/learning/media/pic.png');
  });
});

describe('TC-197 the input is never modified', () => {
  it('returns new nodes; the string passed in is unchanged', () => {
    const html = '<b onclick="x()">t</b><script>1</script>';
    const copy = html.slice();
    run(html);
    expect(html).toBe(copy);
  });
});

describe('fonts in style elements', () => {
  it('moves @font-face out and renames known families', () => {
    const out = run('<style>@font-face{font-family:"Hand";src:url(hand.woff2)}.x{font-family:Hand, serif}</style>', []);
    expect(out.fontFaces).toMatch(/font-family:\s*"rc-Hand"/);
    expect(out.fontFaces).toContain('url("/learning/media/hand.woff2")');
    expect(out.box.querySelector('style')?.textContent).toContain('"rc-Hand", serif');
    expect(out.box.querySelector('style')?.textContent).not.toContain('@font-face');
  });
});
