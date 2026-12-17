// Scenario tables for the derived note fields (plan IU-006, spec BR-052, BR-053, BR-061, BR-070).
// Each row: input, expected value, and why. Expected values are written by hand from the rules,
// not produced by the code under test.

export interface StripRow {
  html: string;
  text: string;
  why: string;
}

/** TC-131, BR-053 (with the stripping decisions of docs/prompts/IU-006.md). */
export const STRIP: StripRow[] = [
  { html: '', text: '', why: 'empty field' },
  { html: 'plain', text: 'plain', why: 'nothing to strip' },
  { html: '<b>bold</b> text', text: 'bold text', why: 'inline tags removed' },
  { html: '<i>in</i>line', text: 'inline', why: 'inline tags leave no space' },
  { html: 'a<br>b<br/>c<BR />d', text: 'a b c d', why: '<br> in every spelling becomes a space' },
  { html: '<div>one</div><div>two</div>', text: 'one two', why: 'block elements separate words' },
  { html: '<ul><li>a</li><li>b</li></ul>', text: 'a b', why: 'list items separate words' },
  { html: '<p>x</p><hr><p>y</p>', text: 'x y', why: 'hr and p are block elements' },
  { html: '<span style="color: red">red</span>', text: 'red', why: 'attributes go with the tag' },
  { html: '<b><i><u>deep</u></i></b>', text: 'deep', why: 'nested tags' },
  { html: '&amp; &lt;tag&gt; &quot;q&quot; &#39;s&#39; &apos;', text: `& <tag> "q" 's' '`, why: 'basic entities' },
  { html: 'a&nbsp;&nbsp;b', text: 'a b', why: '&nbsp; is U+00A0, collapsed with other whitespace' },
  { html: '&#x41;&#66;&#X43;', text: 'ABC', why: 'decimal and hexadecimal numeric entities' },
  { html: '&eacute;t&eacute; &auml;&ouml;&uuml;&szlig;', text: 'été äöüß', why: 'common named entities' },
  {
    html: '&unknown; &#xD800; &#1114112;',
    text: '&unknown; &#xD800; &#1114112;',
    why: 'unknown or invalid entities stay',
  },
  { html: '&amp;lt;', text: '&lt;', why: 'decoding runs once' },
  { html: '1 < 2 and 3 > 2', text: '1 < 2 and 3 > 2', why: 'a bare < is not a tag' },
  { html: '<img src="dog.jpg">', text: 'dog.jpg', why: 'media reference becomes its file name' },
  {
    html: 'see<img src="my%20dog.jpg" alt="x">here',
    text: 'see my dog.jpg here',
    why: 'file name URL-decoded, spaced',
  },
  { html: "<img src='single.png'>", text: 'single.png', why: 'single-quoted source' },
  { html: '<img class=x src=bare.png>', text: 'bare.png', why: 'unquoted source' },
  { html: '<img src="a&amp;b.png">', text: 'a&b.png', why: 'entities in the source are decoded' },
  { html: '<img src="https://example.com/x.png">remote', text: 'remote', why: 'remote images are not media' },
  { html: '<img src="data:image/png;base64,AAAA">inline', text: 'inline', why: 'data: images are not media' },
  { html: 'x [sound:hello.mp3]', text: 'x hello.mp3', why: 'sound reference becomes its file name' },
  { html: '<style>.a { color: red }</style>text', text: 'text', why: 'style content removed' },
  { html: '<script>alert(1)</script>ok', text: 'ok', why: 'script content removed' },
  { html: '<!-- note -->text<!---->', text: 'text', why: 'comments removed' },
  { html: '  <p> spaced \n\t out </p> ', text: 'spaced out', why: 'whitespace collapsed and trimmed' },
  { html: 'Ünïcödé <u>straße</u> 日本語', text: 'Ünïcödé straße 日本語', why: 'non-ASCII text kept as is' },
];

export interface CsumRow {
  field: string;
  csum: number;
  why: string;
}

/**
 * TC-132, BR-061. Expected values computed outside the code under test from the stripped text:
 *   printf %s '<stripped text>' | sha1sum   → first 8 hex digits → decimal
 * e.g. printf %s 'dog' | sha1sum = e4951252… → 0xe4951252 = 3834974802.
 */
export const CSUM: CsumRow[] = [
  { field: '', csum: 3661210606, why: "sha1('') = da39a3ee…" },
  { field: 'dog', csum: 3834974802, why: "sha1('dog') = e4951252…" },
  { field: '<b>dog</b>', csum: 3834974802, why: 'tags are stripped first' },
  { field: 'el perro', csum: 365698787, why: "sha1('el perro') = 15cc1ee3…" },
  { field: 'Straße', csum: 2282514566, why: "UTF-8 bytes: sha1('Straße') = 880c6886…" },
  { field: '日本語', csum: 3240181920, why: "sha1('日本語') = c12140a0…" },
  { field: '<img src="a.jpg">', csum: 1456401296, why: "media name: sha1('a.jpg') = 56ceeb90…" },
  { field: 'a&nbsp;b', csum: 2109598005, why: "nbsp collapsed: sha1('a b') = 7dbde935…" },
  { field: 'x [sound:a.mp3]', csum: 897235358, why: "sha1('x a.mp3') = 357ab99e…" },
  { field: 'A &amp; B', csum: 3514484016, why: "sha1('A & B') = d17ac530…" },
];

export interface SortRow {
  fields: string[];
  sortf: number;
  sfld: string | number;
  why: string;
}

/** TC-133, BR-052: stripped sort field; decimal numbers are stored as numbers. */
export const SORT_FIELD: SortRow[] = [
  { fields: ['dog', 'x'], sortf: 0, sfld: 'dog', why: 'first field' },
  { fields: ['<b>Dog</b>', 'x'], sortf: 0, sfld: 'Dog', why: 'stripped, case kept' },
  { fields: ['x', '42'], sortf: 1, sfld: 42, why: 'AC-IU-006-3: numeric second field is a number' },
  { fields: ['x', '<b>12</b>'], sortf: 1, sfld: 12, why: 'stripped before the number test' },
  { fields: ['3.14'], sortf: 0, sfld: 3.14, why: 'decimal fraction' },
  { fields: ['-7'], sortf: 0, sfld: -7, why: 'negative' },
  { fields: ['+3'], sortf: 0, sfld: 3, why: 'explicit plus sign' },
  { fields: ['007'], sortf: 0, sfld: 7, why: 'leading zeros are lost, as in Anki (SQLite numeric affinity)' },
  { fields: ['1e3'], sortf: 0, sfld: 1000, why: 'exponent notation' },
  { fields: ['.5'], sortf: 0, sfld: 0.5, why: 'no integer part' },
  { fields: ['5.'], sortf: 0, sfld: 5, why: 'no fraction digits' },
  { fields: [' 42 '], sortf: 0, sfld: 42, why: 'trimmed by stripping' },
  { fields: ['12abc'], sortf: 0, sfld: '12abc', why: 'number followed by text' },
  { fields: ['1,5'], sortf: 0, sfld: '1,5', why: 'decimal comma is text' },
  { fields: ['1 000'], sortf: 0, sfld: '1 000', why: 'digit grouping is text' },
  { fields: ['0x1F'], sortf: 0, sfld: '0x1F', why: 'hexadecimal is text' },
  { fields: ['Infinity'], sortf: 0, sfld: 'Infinity', why: 'not a decimal number' },
  { fields: ['1e400'], sortf: 0, sfld: '1e400', why: 'not finite, so text' },
  { fields: ['-'], sortf: 0, sfld: '-', why: 'sign only' },
  { fields: [''], sortf: 0, sfld: '', why: 'empty field' },
  { fields: ['a'], sortf: 3, sfld: '', why: 'missing field counts as empty' },
];

export interface SearchRow {
  fields: string[];
  searchText: string;
  why: string;
}

/** TC-134, BR-070 step 3: stripped, NFC, lower-cased fields joined by U+001F. */
export const SEARCH_TEXT: SearchRow[] = [
  { fields: ['Hello <b>World</b>', 'Ä'], searchText: 'hello world\u001fä', why: 'AC-IU-006-4: HTML and case' },
  { fields: ['Cafe\u0301'], searchText: 'caf\u00e9', why: 'NFD input becomes NFC' },
  { fields: ['A&amp;B', '<img src="X.jpg">'], searchText: 'a&b\u001fx.jpg', why: 'entities and media names' },
  { fields: ['', ''], searchText: '\u001f', why: 'empty fields keep their separator' },
  { fields: ['STRASSE', 'Straße'], searchText: 'strasse\u001fstraße', why: 'lower-casing, no case folding' },
  { fields: ['one', 'two', 'three'], searchText: 'one\u001ftwo\u001fthree', why: 'field order kept' },
];
