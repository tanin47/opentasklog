# Decoding masked error messages

Error reports sent to GlitchTip are masked before they leave the user's machine so they don't leak table names, column names or values. The masking happens in `maskText` in `src/main/sentry.ts`, applied by `maskEvent` in the main process's `beforeSend` to the event message, the log entry message and params, exception values, breadcrumb messages and data, and extra data. Renderer errors go through the same `beforeSend`, so they're masked once, in the main process.

To look up a reported error, use the GlitchTip MCP. The app's project slug is `opentasklog`.

## How text is masked

Each letter, mark or number is replaced by its class, one character for one code point:

| Original | Masked as |
| --- | --- |
| ASCII uppercase `A`–`Z` | `A` |
| ASCII lowercase `a`–`z` | `a` |
| Any number, ASCII or not (`7`, `٣`, `Ⅻ`, `½`) | `N` |
| Non-ASCII uppercase letter (`É`, `Ж`) | `U` |
| Any other non-ASCII letter or combining mark (`é`, `中`, titlecase `ǅ`) | `u` |
| Everything else: punctuation, symbols, whitespace, emoji, `→`, `«` | unchanged |

So word lengths, casing, digit counts, punctuation, quotes, parentheses, operators, `^^^` markers and line structure all survive. A decomposed `é` (`e` plus a combining accent) becomes `au`, because each code point is masked separately.

Stack frames aren't masked, so file names, function names and line numbers are readable as they were sent.
