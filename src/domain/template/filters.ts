// Text filters of FR-057 that need no card context: text, hint, furigana, kana, kanji.
// cloze, cloze-only and type are applied by the renderer (they need the card number or side).

const RUBY = / ?([^ >]+?)\[(.+?)\]/g;

function ruby(text: string, replace: (base: string, reading: string) => string): string {
  return text.replace(RUBY, (whole, base: string, reading: string) =>
    reading.startsWith('sound:') ? whole : replace(base, reading),
  );
}

/** Applies one context-free filter; unknown filters return the text unchanged. */
export function applyFilter(filter: string, text: string, fieldName: string): string {
  switch (filter) {
    case 'text':
      return text.replace(/<[^>]*>/g, '');
    case 'hint':
      return text.trim() === '' ? '' : `<details class="hint"><summary>${fieldName}</summary>${text}</details>`;
    case 'furigana':
      return ruby(text, (base, reading) => `<ruby><rb>${base}</rb><rt>${reading}</rt></ruby>`);
    case 'kana':
      return ruby(text, (_, reading) => reading);
    case 'kanji':
      return ruby(text, (base) => base);
    default:
      return text;
  }
}
