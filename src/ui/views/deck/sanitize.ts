// FR-032: deck descriptions are collection data (untrusted HTML). Only text formatting survives:
// no attributes, no links, images, media, forms, styles or scripts.
import DOMPurify from 'dompurify';

const TEXT_TAGS = [
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'sub',
  'sup',
  'small',
  'mark',
  'br',
  'p',
  'div',
  'span',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'hr',
];

export function sanitizeDescription(html: string): string {
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: TEXT_TAGS, ALLOWED_ATTR: [], KEEP_CONTENT: true });
}
