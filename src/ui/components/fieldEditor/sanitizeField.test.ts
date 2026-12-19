// TC-244 (AC-IU-042-2; D-51, SEC-002): the rich-text profile keeps formatting, lists, links and
// local images and removes scripts, event handlers, javascript: and remote URLs, iframes, forms
// and style elements, both for storage and for display in the editor.
import { describe, expect, it } from 'vitest';
import { clozeNumber, displayToField, fieldToDisplay, mediaNameOf, mediaUrl, sanitizeField } from './sanitizeField';

const serialise = (fragment: DocumentFragment): string => {
  const div = document.createElement('div');
  div.append(fragment);
  return div.innerHTML;
};

describe('TC-244 rich-text profile (D-51)', () => {
  it('keeps the formatting Anki notes use', () => {
    const html =
      '<b>b</b><strong>s</strong><i>i</i><em>e</em><u>u</u><s>s</s><sub>2</sub><sup>3</sup>' +
      '<font color="#ff0000">red</font><span style="color: rgb(0, 0, 255);">blue</span>' +
      '<ul><li>one</li></ul><ol><li>two</li></ol><br><div>line</div><p>para</p><hr>' +
      '<a href="https://example.org/x">link</a><a href="mailto:a@example.org">mail</a>' +
      '<img src="cat.png" alt="cat"><table><tbody><tr><td colspan="2">cell</td></tr></tbody></table>' +
      '<pre><code>x</code></pre><blockquote>q</blockquote>{{c1::Paris}} [sound:a.mp3]';
    expect(sanitizeField(html)).toBe(html);
  });

  it('removes scripts, event handlers, javascript: URLs, iframes, forms and style elements', () => {
    const html =
      '<script>alert(1)</script><b onclick="alert(2)" onmouseover="x()">bold</b>' +
      '<a href="javascript:alert(3)">js</a><iframe src="x.html"></iframe>' +
      '<form action="https://evil.example"><input name="q"><button>go</button></form>' +
      '<style>body { display: none }</style><svg onload="alert(4)"><circle r="1"></circle></svg>' +
      '<object data="x.swf"></object><embed src="x.swf"><div data-x="1" id="clobber">text</div>';
    const out = sanitizeField(html);
    expect(out).not.toMatch(
      /script|onclick|onmouseover|onload|javascript:|iframe|form|input|button|style|svg|object|embed|data-x|id=/i,
    );
    expect(out).toContain('<b>bold</b>');
    expect(out).toContain('<a>js</a>');
    expect(out).toContain('<div>text</div>');
  });

  it('removes remote and unsafe image URLs and CSS that loads anything', () => {
    const html =
      '<img src="https://tracker.example/p.gif"><img src="//cdn.example/x.png"><img src="/abs.png">' +
      '<img src="javascript:alert(1)"><img src="local.png" onerror="alert(1)">' +
      '<span style="background: url(https://tracker.example/x.png)">bg</span>' +
      '<span style="color: red">red</span><a href="ftp://example.org/f">ftp</a>';
    const out = sanitizeField(html);
    expect(out).toBe('<img src="local.png"><span>bg</span><span style="color: red">red</span><a>ftp</a>');
  });

  it('shows images through the media route and stores bare names again', () => {
    const display = serialise(fieldToDisplay('<img src="my cat.png"> and <b>text</b>'));
    expect(display).toBe(`<img src="${mediaUrl('my cat.png')}"> and <b>text</b>`);
    expect(mediaNameOf(mediaUrl('my cat.png'))).toBe('my cat.png');
    expect(mediaNameOf(`${location.origin}${mediaUrl('a&b.png')}`)).toBe('a&b.png');
    expect(mediaNameOf('https://example.org/media/x.png')).toBeNull();
    expect(displayToField(display)).toBe('<img src="my cat.png"> and <b>text</b>');
  });

  it('cleans display HTML on its way out as well', () => {
    expect(displayToField('<b onclick="x()">a</b><img src="https://example.org/x.png"><script>1</script>')).toBe(
      '<b>a</b>',
    );
  });
});

describe('TC-218 cloze numbering', () => {
  it('takes the next number, or the highest with Alt (as Anki)', () => {
    expect(clozeNumber([], false)).toBe(1);
    expect(clozeNumber([''], true)).toBe(1);
    expect(clozeNumber(['{{c1::a}} {{c3::b}}', '{{c2::c}}'], false)).toBe(4);
    expect(clozeNumber(['{{c1::a}} {{c3::b}}', '{{c2::c}}'], true)).toBe(3);
  });
});
