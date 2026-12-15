# JSON Dotted CSV Flattener

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Gyokuen01/json-dotted-csv-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/Gyokuen01/json-dotted-csv-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Entry for the make.fun bounty
[Fastest Nested JSON Flattener to Dotted CSV](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce):
flatten a JSON array of objects into one deterministic CSV table, least
CPU time wins.

## How it works

`main.ts` (plain JavaScript, run by Node.js 22 as `node main.ts`) reads
the single file in `/input` and writes the matching file in `/output`:

- One `JSON.parse` of the whole input; V8's parser decodes every string
  escape, surrogate pair and number exactly as required.
- One recursive walk per row. Nested plain objects extend the dotted
  prefix (`a.b.c`); every other value is one cell. Arrays stay whole as
  compact JSON, `null` and missing fields are empty cells, and an empty
  object names no column.
- Column names are interned in a null-prototype object, so keys such as
  `__proto__` or `constructor` are ordinary columns. Rows keep only
  their present cells as flat index/value pairs.
- The header is every column name sorted with JavaScript's default
  string order. Dense rows are assembled with one array fill and join;
  sparse rows sort their few cells by header position and concatenate
  comma runs for the empty columns.
- A field is quoted exactly when it holds a comma, a double quote, a
  line feed or a carriage return, with inner quotes doubled. Every
  line, header included, ends with one LF.

For local testing, explicit input and output paths may be passed as
arguments: `node main.ts input.in output.out`. Grading passes none.

## License

MIT, see [LICENSE](LICENSE).
