// BR-055 note type CSS scoping (part of TC-092 at unit level; TC-197 for url()). Plan IU-031.
import { describe, expect, it } from 'vitest';
import { scopeCss, ROOT_SELECTOR } from './scopeCss';

const R = ROOT_SELECTOR;
const mediaUrl = (name: string) => `/learning/media/${encodeURIComponent(name)}`;
const scope = (css: string, knownFamilies: string[] = []) =>
  scopeCss(css, { mediaUrl, fontPrefix: 'rc-', knownFamilies });
const squash = (css: string) => css.replace(/\s+/g, ' ').trim();

describe('selectors (BR-055)', () => {
  it.each([
    ['html', R],
    ['body', R],
    [':root', R],
    ['html body', R],
    ['html > body', R],
    ['body.nightMode', `${R}.nightMode`],
    ['html.mobile .card', `${R}.mobile .card`],
    ['body .front', `${R} .front`],
    ['.card', '.card'],
    ['.card1 b', '.card1 b'],
    ['.nightMode .x, body', `.nightMode .x, ${R}`],
    [':host', R],
    [':host(.x) p', `${R} p`],
    [':host-context(body) p', `${R} p`],
    ['div.body', 'div.body'],
    ['#html', '#html'],
    ['[data-x="body"]', '[data-x="body"]'],
    ['.tbody td', '.tbody td'],
    ['tbody td', 'tbody td'],
    ['a:not(body)', `a:not(${R})`],
    ['*', '*'],
  ])('%s', (selector, expected) => {
    expect(squash(scope(`${selector} { color: red }`).css)).toBe(`${expected} { color: red }`);
  });
});

describe('at-rules', () => {
  it('removes @import, @charset and @namespace', () => {
    const out = scope(
      '@charset "utf-8"; @import url("x.css"); @import "y.css" screen; @namespace svg url(x); b{color:red}',
    );
    expect(squash(out.css)).toBe('b { color:red }');
    expect(out.removed).toEqual(['cssImport']);
  });

  it('scopes inside @media and @supports and keeps @keyframes as written', () => {
    const out = scope(
      '@media (max-width: 600px) { body { font-size: 20px } } @supports (display:grid) { html .a { display:grid } } @keyframes k { from { opacity: 0 } to { opacity: 1 } }',
    );
    expect(squash(out.css)).toBe(
      `@media (max-width: 600px) { ${R} { font-size: 20px } } @supports (display:grid) { ${R} .a { display:grid } } @keyframes k { from { opacity: 0 } to { opacity: 1 } }`,
    );
  });

  it('moves @font-face to the document stylesheet with media URLs and prefixed family names', () => {
    const out = scope(
      "@font-face { font-family: 'Kanji Font'; src: url(kanji.woff2) format('woff2'), url(https://fonts.example/k.woff) } .card { font-family: 'Kanji Font', Arial; font: 12px \"Kanji Font\" } b { font-family: Arial }",
    );
    expect(squash(out.fontFaces)).toBe(
      '@font-face { font-family: "rc-Kanji Font"; src: url("/learning/media/kanji.woff2") format(\'woff2\'), none }',
    );
    expect(squash(out.css)).toBe(
      '.card { font-family: "rc-Kanji Font", Arial; font: 12px "rc-Kanji Font" } b { font-family: Arial }',
    );
    expect(out.families).toEqual(['Kanji Font']);
    expect(out.removed).toEqual(['remoteUrl']);
  });

  it('renames families defined elsewhere (knownFamilies)', () => {
    expect(squash(scope('p { font-family: Hand, serif }', ['Hand']).css)).toBe('p { font-family: "rc-Hand", serif }');
  });
});

describe('url() (BR-055, NFR-PRIV-002)', () => {
  it.each([
    ['url(bg.png)', 'url("/learning/media/bg.png")', []],
    ["url('my bg.png')", 'url("/learning/media/my%20bg.png")', []],
    ['url("a%20b.png")', 'url("/learning/media/a%20b.png")', []],
    ['url(data:image/png;base64,AAAA)', 'url("data:image/png;base64,AAAA")', []],
    ['url(data:font/woff2;base64,AAAA)', 'url("data:font/woff2;base64,AAAA")', []],
    ['url(blob:https://app/1)', 'url("blob:https://app/1")', []],
    ['url(#grad)', 'url("#grad")', []],
    ['url(https://tracker.example/p.gif)', 'none', ['remoteUrl']],
    ['url(//cdn.example/p.gif)', 'none', ['remoteUrl']],
    ['url(javascript:alert(1))', 'none', ['javascriptUrl']],
    ['url(data:text/html,x)', 'none', ['unsafeUrl']],
    ['image-set(url(https://x.example/a.png) 1x)', 'image-set(none 1x)', ['remoteUrl']],
  ])('%s', (value, expected, removed) => {
    const out = scope(`.a { background: ${value} }`);
    expect(squash(out.css)).toBe(`.a { background: ${expected} }`);
    expect(out.removed).toEqual(removed);
  });

  it('escapes in url() cannot break out of the declaration', () => {
    const out = scope('.a { background: url("x\\") } body { color: red") }');
    expect(out.css).not.toMatch(/}\s*body/);
  });
});

describe('robustness', () => {
  it('keeps comments out, strings with braces intact, and survives unbalanced input', () => {
    expect(squash(scope('/* body { } */ .a::before { content: "}{ body" }').css)).toBe(
      '.a::before { content: "}{ body" }',
    );
    expect(() => scope('body { color: red')).not.toThrow();
    expect(() => scope('}}} {{{ @media { ')).not.toThrow();
  });

  it('declarations of the root rule still apply; containment cannot be undone (host is outside)', () => {
    expect(squash(scope('body { position: fixed; inset: 0; z-index: 99999 }').css)).toBe(
      `${R} { position: fixed; inset: 0; z-index: 99999 }`,
    );
  });
});
