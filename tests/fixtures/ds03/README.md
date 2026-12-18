# DS-03 content corpus (starter)

Hand-made note types and notes that imitate what shared Anki decks contain: Anki's default CSS,
`html`/`body`/`:root` selectors, night mode, cloze styling, tables and ruby, media, `@font-face`,
a `position: fixed` overlay, scripts and click handlers, remote trackers, inline SVG stroke
animation, type-in answers and layout CSS.

- `notetypes/*.json` — one note type each: `{name, type, css, sortf, flds[], tmpls[{name, qfmt, afmt}], notes[{fields, tags}]}`.
- `media/` — media files referenced by relative name.
- `inventory.json` — every file with what it covers, its source and licence (TC-199).
- `load.ts` — builds full note type records (§8.4.2) for tests.

Spec §14.2 says DS-03 is "stored as backups"; this starter set is kept as JSON so it can be
reviewed and rendered without a database (see the IU-031 report).
