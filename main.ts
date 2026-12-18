// Flatten a JSON array of objects into a dotted-column CSV table.
//
// Reads the single case file in /input (or $MAKEFUN_INPUT_DIR) and writes
// the CSV to /output (or $MAKEFUN_OUTPUT_DIR). Column names are the
// dot-joined key paths of every non-object leaf (strings, numbers,
// booleans, nulls and arrays), sorted in JavaScript's default string
// order. Cells: strings as decoded text, numbers and booleans as
// JSON.stringify writes them, arrays as compact JSON.stringify text,
// null and missing as empty. Fields are quoted exactly when they hold a
// comma, a double quote, LF or CR, with inner quotes doubled; every line
// ends with one LF, including the last.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const name = readdirSync(inDir).filter((f) => f.endsWith(".in")).sort()[0];
const text = readFileSync(join(inDir, name), "utf8");
const rows = JSON.parse(text);

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cellText(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return JSON.stringify(v);
  // Arrays (the only remaining leaf kind) stay as compact JSON text.
  return JSON.stringify(v);
}

// Flatten one row into a Map from column name to cell text.
function flattenRow(row) {
  const cells = new Map();
  const walk = (obj, prefix) => {
    for (const key of Object.keys(obj)) {
      const col = prefix === "" ? key : prefix + "." + key;
      const v = obj[key];
      if (isPlainObject(v)) {
        walk(v, col);
      } else {
        cells.set(col, cellText(v));
      }
    }
  };
  walk(row, "");
  return cells;
}

const flatRows = rows.map(flattenRow);
const colSet = new Set();
for (const cells of flatRows) {
  for (const col of cells.keys()) colSet.add(col);
}
const columns = Array.from(colSet).sort();

function csvField(s) {
  // Quote exactly when the field holds a comma, a double quote, LF or
  // CR; scanning once for any of those four characters is the fast path
  // for the common unquoted case.
  let needsQuote = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "," || ch === '"' || ch === "\n" || ch === "\r") {
      needsQuote = true;
      break;
    }
  }
  if (!needsQuote) return s;
  return '"' + s.replace(/"/g, '""') + '"';
}

const lines = [];
lines.push(columns.map(csvField).join(","));
for (const cells of flatRows) {
  const parts = new Array(columns.length);
  for (let i = 0; i < columns.length; i++) {
    const v = cells.get(columns[i]);
    parts[i] = csvField(v === undefined ? "" : v);
  }
  lines.push(parts.join(","));
}

mkdirSync(outDir, { recursive: true });
const stem = name.slice(0, -3);
writeFileSync(join(outDir, stem + ".out"), lines.join("\n") + "\n", "utf8");
