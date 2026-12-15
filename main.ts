// Fastest nested JSON flattener to dotted CSV.
//
// Strategy, tuned for the graded shapes (up to 4 MiB, ~16k rows total,
// least CPU time wins):
//   * One JSON.parse of the whole input: V8's parser beats any hand
//     scanner in JS by a wide margin, and it decodes every string
//     escape, surrogate pair and number exactly as the rules require.
//   * One recursive walk per row. Nested plain objects only extend the
//     dotted prefix; every leaf (string, number, boolean, null, array)
//     becomes one cell. Arrays are kept whole via JSON.stringify.
//   * Column names are interned in a null-prototype object mapping
//     name -> discovery index, so keys like "__proto__", "constructor"
//     or "toString" are ordinary columns and lookup stays a plain
//     property load. No Map is allocated per row.
//   * Rows keep only their present cells as a flat [index, value, ...]
//     list, so sparse wide tables never materialise empty cells during
//     the walk.
//   * After the walk, column names are sorted with JavaScript's default
//     sort (UTF-16 code-unit order, exactly as specified) and a remap
//     table turns discovery indices into header positions. A dense row
//     is one pre-sized array fill plus one join. A sparse row (far
//     fewer cells than columns, as in wide tables) instead sorts its
//     few cells by header position with insertion sort and concatenates
//     comma runs between them, so empty columns cost one repeat each
//     run rather than a slot in an array. The whole table is assembled
//     with a single join of lines.
//   * Quoting is decided by one regular-expression test for the four
//     characters that force it (comma, quote, LF, CR); numbers and
//     booleans skip the test entirely because they can never contain
//     them. Inside a quoted field each quote is doubled.
//
// The program reads the single file in /input and writes the matching
// file in /output. For local testing, explicit input/output paths may
// be passed as arguments instead; grading passes none.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const NEEDS_QUOTE = /[",\n\r]/;
const QUOTE = /"/g;

function quoteField(text) {
  if (!NEEDS_QUOTE.test(text)) return text;
  return '"' + text.replace(QUOTE, '""') + '"';
}

// Column interning state, shared across all rows of the one input.
const columnIndex = Object.create(null);
const columnNames = [];

// Walk one object, appending [columnIndex, cellText] pairs for every
// leaf under `prefix` to the flat `cells` list of the current row.
function walk(obj, prefix, cells) {
  // Object.keys plus an indexed loop measured faster than for-in on
  // large inputs here, and it visits exactly the object's own keys.
  const keys = Object.keys(obj);
  for (let ki = 0; ki < keys.length; ki++) {
    const key = keys[ki];
    const value = obj[key];
    const name = prefix + key;
    let cell;
    if (value === null) {
      cell = '';
    } else {
      const kind = typeof value;
      if (kind === 'object') {
        if (Array.isArray(value)) {
          cell = quoteField(JSON.stringify(value));
        } else {
          // Nested plain object: flatten under a longer prefix. An
          // empty object simply contributes no cells and no columns.
          walk(value, name + '.', cells);
          continue;
        }
      } else if (kind === 'string') {
        cell = quoteField(value);
      } else {
        // Number or boolean: String() writes both exactly as
        // JSON.stringify does (1e+21, 1e-7, -2.5, true, false), and
        // neither can contain a character that forces quoting.
        cell = '' + value;
      }
    }
    let index = columnIndex[name];
    if (index === undefined) {
      index = columnNames.length;
      columnIndex[name] = index;
      columnNames.push(name);
    }
    cells.push(index, cell);
  }
}

function flattenToCsv(rows) {
  const rowCells = new Array(rows.length);
  for (let r = 0; r < rows.length; r++) {
    const cells = [];
    walk(rows[r], '', cells);
    rowCells[r] = cells;
  }

  // Header order is JavaScript's default string sort over whole names.
  const sortedNames = columnNames.slice().sort();
  const width = sortedNames.length;
  const remap = new Array(width);
  const header = new Array(width);
  for (let pos = 0; pos < width; pos++) {
    const name = sortedNames[pos];
    remap[columnIndex[name]] = pos;
    header[pos] = quoteField(name);
  }

  const lines = new Array(rows.length + 1);
  lines[0] = header.join(',');
  for (let r = 0; r < rows.length; r++) {
    const cells = rowCells[r];
    const count = cells.length / 2;
    if (count * 3 >= width) {
      // Dense row: fill a pre-sized array and join it once.
      const line = new Array(width).fill('');
      for (let i = 0; i < cells.length; i += 2) {
        line[remap[cells[i]]] = cells[i + 1];
      }
      lines[r + 1] = line.join(',');
    } else {
      // Sparse row: rewrite discovery indices as header positions,
      // insertion-sort the few pairs by position (no allocation), then
      // concatenate values with runs of commas for the empty columns
      // before, between and after them.
      for (let i = 0; i < cells.length; i += 2) {
        cells[i] = remap[cells[i]];
      }
      for (let i = 2; i < cells.length; i += 2) {
        const pos = cells[i];
        const val = cells[i + 1];
        let j = i - 2;
        while (j >= 0 && cells[j] > pos) {
          cells[j + 2] = cells[j];
          cells[j + 3] = cells[j + 1];
          j -= 2;
        }
        cells[j + 2] = pos;
        cells[j + 3] = val;
      }
      let line = '';
      let prev = 0;
      for (let i = 0; i < cells.length; i += 2) {
        const pos = cells[i];
        // Commas before this value: one per empty field skipped, plus
        // the separator after the previous value when there is one.
        const commas = i === 0 ? pos : pos - prev + 1;
        if (commas > 0) line += ','.repeat(commas);
        line += cells[i + 1];
        prev = pos + 1;
      }
      if (count === 0) {
        line = width > 0 ? ','.repeat(width - 1) : '';
      } else {
        const trailing = width - prev;
        if (trailing > 0) line += ','.repeat(trailing);
      }
      lines[r + 1] = line;
    }
  }
  // Every line ends with one LF, the last one included. With no rows
  // this is a single LF; with rows but no columns it is one empty
  // header line plus one empty line per row.
  return lines.join('\n') + '\n';
}

function main() {
  let inputPath = process.argv[2];
  let outputPath = process.argv[3];
  if (!inputPath) {
    const name = readdirSync('/input')[0];
    inputPath = '/input/' + name;
    outputPath = '/output/' + name.replace(/\.in$/, '.out');
  }
  const rows = JSON.parse(readFileSync(inputPath, 'utf8'));
  writeFileSync(outputPath, flattenToCsv(rows));
}

main();
