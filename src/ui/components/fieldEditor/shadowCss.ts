// Styles inside the field editor's closed shadow root (D-51). `all: initial` with !important on
// the host stops inherited page styles; important declarations of a shadow tree win over the
// page's important ones, so page CSS cannot restyle the editor. Text is at least 16 px (IOS-08).
// Only the app's design tokens (custom properties) come through, by design. Because the host's
// own rules win, the frame, focus ring and error state are drawn here too (D-76).
export const EDITOR_CSS = `
:host {
  all: initial !important;
  display: block !important;
  box-sizing: border-box !important;
  color: var(--color-text, CanvasText) !important;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif !important;
  font-size: max(16px, 1rem) !important;
  font-style: normal !important;
  font-weight: 400 !important;
  line-height: 1.5 !important;
  text-align: start !important;
  letter-spacing: normal !important;
  word-spacing: normal !important;
  text-transform: none !important;
  white-space: normal !important;
  overflow-wrap: anywhere !important;
  min-height: var(--touch-target, 44px) !important;
  border: 1px solid var(--color-border, GrayText) !important;
  border-radius: var(--radius, 0.5rem) !important;
  background: var(--color-bg, Canvas) !important;
}
:host(:focus-within) {
  outline: 3px solid var(--color-focus, Highlight) !important;
  outline-offset: 1px !important;
}
:host([data-invalid]) {
  border: 2px solid #b91c1c !important;
}
.editable {
  box-sizing: border-box;
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  outline: none;
  font: inherit;
  color: inherit;
  cursor: text;
}
.editable:empty::before {
  content: '\\200b';
}
img {
  max-width: 100%;
  height: auto;
}
a {
  color: var(--color-accent, LinkText);
}
ul, ol {
  margin: 0.25rem 0;
  padding-inline-start: 1.5rem;
}
p {
  margin: 0;
}
pre, code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
table {
  border-collapse: collapse;
}
td, th {
  border: 1px solid var(--color-border, GrayText);
  padding: 0.125rem 0.25rem;
}
`;
