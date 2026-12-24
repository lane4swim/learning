// App styles inside the card's shadow root: they come before the note type CSS, so card CSS may
// restyle the content, but the input font size (IOS-08) is set inline with !important.
// .recall-night-default is set by nightDefaults.ts (D-77) only on night-mode cards that would stay
// light; it outweighs a plain `.card` rule such as the stock CSS.
export const SHADOW_CSS = `
.recall-root { display: block; min-height: 100%; box-sizing: border-box; overflow-wrap: anywhere; }
.recall-root.recall-night-default { color: var(--color-text, #e5e7eb); background-color: transparent; }
.recall-root img, .recall-root video, .recall-root svg { max-width: 100%; height: auto; }
.recall-sound {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 44px; min-height: 44px; margin: 0 0.25em; padding: 0 0.5em;
  border: 1px solid currentColor; border-radius: 22px; background: transparent; color: inherit;
  font: inherit; cursor: pointer; vertical-align: middle;
}
.recall-sound:focus-visible { outline: 2px solid #1d4ed8; outline-offset: 2px; }
.recall-type-answer { box-sizing: border-box; min-height: 44px; max-width: 100%; padding: 0.25em 0.5em; }
.recall-remote {
  display: inline-block; min-width: 2.5em; min-height: 1.5em; vertical-align: middle;
  border: 1px dashed currentColor; border-radius: 4px; opacity: 0.6;
}
.recall-remote::before { content: "⊘"; display: block; text-align: center; }
`;
