#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const { extname } = require("node:path");
const { parseArgs } = require("node:util");
const { parse, suggest, compare, exportChanges, limits } = require("./diff.js");

const help = [
  "Rowshift — compare two local UTF-8 tables",
  "",
  "  node cli.cjs BEFORE AFTER [options]",
  "  node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store",
  "",
  "  --key NAME              Exact header. Repeat to build a composite key.",
  "                          Omit to use the same suggestion as the web app.",
  "  --delimiter TYPE        auto (default), comma, tab or semicolon",
  "  --before-delimiter TYPE Override the delimiter for BEFORE only.",
  "  --after-delimiter TYPE  Override the delimiter for AFTER only.",
  "  --summary-json          Print a machine-readable summary without cell values.",
  "  --out FILE              Save changes to a new .json or .csv file.",
  "  -h, --help              Show this help.",
  "",
  "Exit status: 0 unchanged, 1 rows or columns changed, 2 error,",
  "             3 incomplete comparison (missing or duplicate keys).",
  "Exports may contain private values. Only resolved rows appear in changes.",
  "JSON files include complete, excluded, issues (reasons and source lines)",
  "and totalChanges. Check complete even when changes is empty.",
  "For CSV, check the exit status or --summary-json for excluded rows."
].join("\n");

const separators = new Map([["auto", "auto"], ["comma", ","], ["tab", "\t"], ["semicolon", ";"]]);
const diagnostics = new Map([
  ["size", "exceeds the 4 MiB input limit"],
  ["limits", "exceeds 50,000 rows, 256 columns or 500,000 cells"],
  ["encoding", "expected UTF-8 text without NUL bytes"],
  ["empty", "expected a header row"],
  ["blankHeader", "empty header name"],
  ["duplicateHeader", "duplicate header name"],
  ["ragged", "field count differs from the header"],
  ["afterQuote", "unexpected character after a closing quote"],
  ["unexpectedQuote", "unexpected quote inside an unquoted field"],
  ["unclosed", "unclosed quoted field"]
]);

class CliError extends Error {}

function delimiter(value) {
  if (!separators.has(value)) throw new CliError("Use auto, comma, tab or semicolon for the delimiter.");
  return separators.get(value);
}

function options(args) {
  const string = { type: "string" };
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true, tokens: true,
      options: {
        key: { type: "string", multiple: true },
        delimiter: string, "before-delimiter": string, "after-delimiter": string,
        out: string, "summary-json": { type: "boolean" }, help: { type: "boolean", short: "h" }
      }
    });
  } catch (err) {
    throw new CliError(err.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION"
      ? "Unknown option. Run node cli.cjs --help for usage."
      : "Missing or invalid option value. Run node cli.cjs --help for usage.");
  }
  const { values, positionals, tokens } = parsed;
  if (values.help) return { help: true };
  if (positionals.length !== 2 || positionals.some(name => !name))
    throw new CliError("Expected BEFORE and AFTER file paths. Run node cli.cjs --help for usage.");
  const seen = new Set();
  for (const token of tokens) {
    if (token.kind !== "option" || token.name === "key") continue;
    if (seen.has(token.name)) throw new CliError("Repeated --" + token.name + " option.");
    seen.add(token.name);
  }
  const keys = values.key;
  if (keys && (keys.some(k => !k.trim()) || new Set(keys).size !== keys.length))
    throw new CliError("Each --key must name a distinct, nonempty column.");
  const format = values.out === undefined ? undefined : extname(values.out).slice(1).toLowerCase();
  if (values.out !== undefined && format !== "json" && format !== "csv")
    throw new CliError("Use a new filename ending in .json or .csv for --out.");
  const common = delimiter(values.delimiter ?? "auto");
  return {
    before: positionals[0], after: positionals[1], keys,
    beforeDelimiter: values["before-delimiter"] === undefined ? common : delimiter(values["before-delimiter"]),
    afterDelimiter: values["after-delimiter"] === undefined ? common : delimiter(values["after-delimiter"]),
    summaryJson: values["summary-json"], out: values.out, format
  };
}

function load(file, side, sep) {
  let bytes;
  try {
    const info = fs.statSync(file);
    if (!info.isFile()) throw new CliError(side + " must be a regular file.");
    if (info.size > limits.bytes) throw new CliError(side + " exceeds the 4 MiB input limit.");
    bytes = fs.readFileSync(file);
  } catch (err) {
    if (err instanceof CliError) throw err;
    throw new CliError(side + " file cannot be read (" + (err.code || "I/O error") + ").");
  }
  // Pass the original BOM to the same parser used in the browser.
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new CliError(side + " file contains invalid UTF-8.");
  }
  try {
    return parse(text, sep);
  } catch (err) {
    if (!diagnostics.has(err.message)) throw err;
    // Parser details can include header text. Keep diagnostics safe for logs.
    throw new CliError(side + " line " + err.line + ": " + diagnostics.get(err.message) + ".");
  }
}

function summarize(report, auto) {
  const { a, b, names, columns, stats } = report;
  function side(sheet) {
    return {
      rows: sheet.rows.length,
      delimiter: [...separators].find(([, char]) => char === sheet.delimiter)[0],
      keyColumns: names.map(n => sheet.index.get(n) + 1)
    };
  }
  const changed = Boolean(report.totalChanges || columns.added.length || columns.removed.length);
  return {
    before: side(a), after: side(b), keySource: auto ? "suggested" : "explicit",
    ...stats, columnsAdded: columns.added.length, columnsRemoved: columns.removed.length,
    changed, complete: report.complete
  };
}

function display(summary) {
  const s = summary;
  const describe = table => table.rows + " rows, " + table.delimiter + ", key columns " + table.keyColumns.join("+");
  return [
    "Before: " + describe(s.before),
    "After:  " + describe(s.after),
    "Key: " + s.keySource + " (column numbers start at 1)",
    "Modified: " + s.modified + " | Added: " + s.added + " | Removed: " + s.removed + " | Unchanged: " + s.same,
    "Edited cells: " + s.cells + " | Added columns: " + s.columnsAdded + " | Removed columns: " + s.columnsRemoved,
    "Key issues: " + s.issue + " | Excluded rows: " + s.excluded,
    ...(s.complete ? [] : ["Incomplete comparison. Check for blank or duplicate keys, or add another --key."])
  ].join("\n");
}

function run(args) {
  const opts = options(args);
  if (opts.help) {
    console.log(help);
    return 0;
  }
  const a = load(opts.before, "Before", opts.beforeDelimiter);
  const b = load(opts.after, "After", opts.afterDelimiter);
  if (!a.headers.some(name => b.index.has(name)))
    throw new CliError("No shared headers. Check both delimiters and header names.");
  const keys = opts.keys || suggest(a, b)[0].names;
  const missing = keys.findIndex(name => !a.index.has(name) || !b.index.has(name));
  if (missing !== -1) throw new CliError("--key #" + (missing + 1) + " must match a header in both files.");
  const report = compare(a, b, keys);
  const summary = summarize(report, !opts.keys);
  if (opts.out) {
    const changes = exportChanges(report, report.records, opts.format);
    try {
      fs.writeFileSync(opts.out, changes, { flag: "wx", mode: 0o600 });
    } catch (err) {
      if (err.code === "EEXIST") throw new CliError("Output file already exists. Choose a new --out path.");
      throw new CliError("Cannot write the output file (" + (err.code || "I/O error") + ").");
    }
  }
  console.log(opts.summaryJson ? JSON.stringify(summary) : display(summary));
  return !summary.complete ? 3 : summary.changed ? 1 : 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (err) {
  console.error("Rowshift: " + (err instanceof CliError ? err.message : "Comparison failed. Check file sizes and format."));
  process.exitCode = 2;
}
