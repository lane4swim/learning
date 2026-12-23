# Rekal artwork proposals (release 1)

Three minimalistic directions for the app icon and its artwork. The owner picks one; the
chosen set then replaces the placeholder icons and colours (D-34) in a follow-up change.
`overview.png` shows all three side by side.

**Chosen: B · Interval** (2026-12-23, spec D-75). The app uses its icons, `favicon.svg`, a
transparent variant of `welcome.svg` (`public/icons/welcome.svg`) and its palette, with the dark-mode
soft accent `#173d3a`. A and C are kept for reference.

| Option         | Idea                                                       | Theme     | Accent    |
| -------------- | ---------------------------------------------------------- | --------- | --------- |
| A · Deck       | Two stacked cards: the deck you study.                     | `#2b4c7e` | `#f2b84b` |
| B · Interval   | Reviews that grow further apart as memory strengthens.     | `#0f6b63` | `#9be3d4` |
| C · Loop       | An open ring that closes on a point: recall, and return.   | `#4b3a8f` | `#ffb199` |

A keeps today's theme colour, so the app's tokens would barely change.

Each folder holds:

- `icon.svg`: the `any` icon (rounded square), also rendered as `png/icon-192.png` and `png/icon-512.png`.
- `icon-maskable.svg`: full bleed, glyph inside the 80 % safe zone (`png/icon-maskable-512.png`).
- `icon-full-bleed.svg`: the Apple touch icon, which iOS rounds itself (`png/apple-touch-icon-180.png`).
- `favicon.svg`: a slightly larger glyph for 16–32 px.
- `mark-mono.svg`: a one-colour mark (tinted icons, notifications, print).
- `banner.svg`: a 1200 × 630 banner with the wordmark (README, social preview, About header).
- `welcome.svg`: artwork for the welcome card of an empty collection.
- `palettes.json`: theme, deep, accent, dark-mode accent and soft colours for each option.

All shapes are plain SVG with no external references. The banner's wordmark uses Inter, or the
system sans-serif where Inter is missing; the rendered PNG is the reference.

Contrast: white on each theme colour is 8.6, 6.4 and 9.1 : 1. The dark-mode accents on the dark
background are 9.4, 10.7 and 9.0 : 1.
