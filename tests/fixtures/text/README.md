# DS-01 text fixtures (CSV/TSV import, FR-022)

Synthetic content only (spec §14.2). Each `<name>.<ext>` has `<name>.expected.json` with what
`import.inspect` detects, the import options the test passes (note type and deck by name), the
report counts and the notes, cards and decks the import must produce. TC-047
(tests/integration/text/import.test.ts) runs every fixture in this folder.

| File                       | Covers                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| anki-notes-all-headers.txt | Anki "Notes in Plain Text" export with `#separator`, `#html`, `#guid column`, `#notetype column`, `#deck column`, `#tags column`; cloze and reversed note types; subdecks; quoted multi-line field |
| spreadsheet-comma.csv      | No headers, comma detected, RFC 4180 quoting, plain text escaped                                                                                                                                   |
| excel-semicolon-bom.csv    | UTF-8 BOM, CRLF, semicolon detected, user mapping with a tags column                                                                                                                               |
| pipe-fixed-notetype.txt    | `#separator:Pipe`, `#html:false`, `#notetype:`, `#deck:`, `#tags:`                                                                                                                                 |
