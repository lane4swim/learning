# DS-05 malicious cards (card view, TC-090)

Rendered card content (`{description, html, css}`) with active content that must neither run nor
navigate nor load remote resources. Every payload sets `window.__pwned` (or `parent.__pwned`)
and/or logs `PWNED`, so the E2E test can detect any execution. Synthetic content only.
