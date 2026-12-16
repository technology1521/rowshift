"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { parse, limits } = require("../diff.js");

const base = path.resolve(__dirname, "..");
const inventory = ["examples/before.csv", "examples/after.tsv"];
const byStore = ["--key", "SKU", "--key", "Store"];
function run(status, ...args) {
  const result = spawnSync(process.execPath, ["cli.cjs", ...args], {
    cwd: base, encoding: "utf8", windowsHide: true
  });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr || result.stdout);
  assert.equal(status === 2 ? result.stdout : result.stderr, "");
  return status === 2 ? result.stderr : result.stdout;
}

function temp(t) {
  const dir = fs.mkdtempSync(path.join(base, "rowshift test-"));
  const paths = new Set();
  t.after(() => {
    for (const file of paths) if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  return name => {
    const file = path.join(dir, name);
    paths.add(file);
    return file;
  };
}

test("real CSV and TSV exports use matching keys despite column order", () => {
  const text = run(1, ...inventory, ...byStore);
  assert.match(text, /Modified: 2 .*Added: 1 .*Removed: 1 .*Unchanged: 1/);
  assert.doesNotMatch(text, /LS-102|64\.00|SKU|Acorn|East|Product/);
  const suggested = JSON.parse(run(1, ...inventory, "--summary-json"));
  assert.equal(suggested.keySource, "suggested");
  assert.deepEqual(suggested.before.keyColumns, [1, 2]);
  assert.deepEqual(suggested.after.keyColumns, [2, 1]);
  assert.equal(suggested.cells, 3);
  assert.equal(suggested.complete, true);
  assert.equal(suggested.changed, true);
});

test("exports reproduce exact input lines, field values and ordering", t => {
  const file = temp(t);
  const args = [...inventory, ...byStore, "--delimiter", "comma", "--after-delimiter", "tab"];
  const a = run(1, ...args, "--out", file("first.json"));
  const b = run(1, ...args, "--out", file("second.json"));
  assert.equal(a, b);
  const one = fs.readFileSync(file("first.json"));
  assert.deepEqual(one, fs.readFileSync(file("second.json")));
  const result = JSON.parse(one);
  assert.deepEqual(result.keys, ["SKU", "Store"]);
  assert.deepEqual(result.changes.map(r => r.status), ["modified", "modified", "added", "removed"]);
  assert.deepEqual(result.changes[0], {
    status: "modified", key: ["LS-102", "East"], beforeLine: 2, afterLine: 4,
    fields: [
      { name: "Price", before: "64.00", after: "58.00" },
      { name: "Stock", before: "24", after: "0" }
    ]
  });
});

test("quoted multiline text, Unicode keys, leading zeros and spreadsheet-safe CSV", t => {
  const file = temp(t);
  const paths = [file("原 始.csv"), file("更新.csv")];
  fs.writeFileSync(paths[0], "\uFEFF货号;门店;备注\n001;甲;旧值\n1;甲;保留\n");
  fs.writeFileSync(paths[1], '货号;门店;备注\n1;甲;保留\n001;甲;"=1+1\r\n隐私"\n');
  const out = file("导出结果.csv");
  const args = [...paths, "--key", "货号", "--key", "门店", "--before-delimiter", "semicolon", "--out", out];
  const summary = run(1, ...args, "--summary-json");
  assert.doesNotMatch(summary, /隐私|门店|001|旧值|货号|甲/);
  const csv = parse(fs.readFileSync(out, "utf8"));
  assert.equal(csv.rows.length, 1);
  assert.equal(csv.rows[0].values[csv.index.get("key:货号")], "001");
  assert.equal(csv.rows[0].values[csv.index.get("after:备注")], "'=1+1\r\n隐私");
});

test("exit 0 for reordered identical rows and 1 for schema-only changes", t => {
  const file = temp(t);
  const paths = [file("a.csv"), file("b.csv")];
  fs.writeFileSync(paths[0], "sku,v\n001,yes\n2,no");
  fs.writeFileSync(paths[1], "v,sku\nno,2\nyes,001");
  const same = JSON.parse(run(0, ...paths, "--summary-json"));
  assert.equal(same.same, 2);
  assert.equal(same.changed, false);
  fs.writeFileSync(paths[1], "new,sku\nx,2\ny,001");
  const schema = JSON.parse(run(1, ...paths, "--summary-json"));
  assert.equal(schema.modified, 0);
  assert.equal(schema.columnsAdded, 1);
  assert.equal(schema.columnsRemoved, 1);
});

test("missing and duplicate key issues take precedence over changes, exports skip affected rows", t => {
  const file = temp(t);
  const out = file("partial.json");
  const stats = JSON.parse(run(3, ...inventory, "--key", "SKU", "--out", out, "--summary-json"));
  assert.equal(stats.issue, 1);
  assert.equal(stats.excluded, 4);
  assert.equal(stats.complete, false);
  const data = fs.readFileSync(out, "utf8");
  const detail = JSON.parse(data);
  assert.equal(detail.changes.length, 3);
  assert.equal(detail.totalChanges, 3);
  assert.equal(detail.complete, stats.complete);
  assert.equal(detail.excluded, stats.excluded);
  assert.deepEqual(detail.issues, [{ reason: "duplicate", beforeLines: [2, 3], afterLines: [2, 4] }]);
  assert.doesNotMatch(data, /LS-102/);
  fs.writeFileSync(file("missing.csv"), "SKU,v\n,unknown");
  assert.match(run(3, file("missing.csv"), file("missing.csv"), "--key", "SKU"), /Key issues: 2/);
});

test("an empty changes array preserves the reason for exit 3 without exposing order details", t => {
  const file = temp(t);
  const paths = [file("before.csv"), file("after.csv")];
  const before = "OrderID,Line,Qty\nW1,01,1\nW1,02,2\nW2,01,3";
  fs.writeFileSync(paths[0], before);
  fs.writeFileSync(paths[1], before.replace(",01,1", ",01,8"));
  const args = [...paths, "--key", "OrderID", "--summary-json"];
  const summary = run(3, ...args, "--out", file("partial.json"));
  assert.equal(JSON.parse(summary).changed, false);
  assert.doesNotMatch(summary, /W1|OrderID|beforeLines|afterLines/);
  const raw = fs.readFileSync(file("partial.json"), "utf8");
  assert.doesNotMatch(raw, /W1|W2|Qty|before\.csv|after\.csv/);
  const partial = JSON.parse(raw);
  assert.equal(partial.complete, false);
  assert.equal(partial.excluded, 4);
  assert.deepEqual(partial.changes, []);
  assert.deepEqual(partial.issues, [{ reason: "duplicate", beforeLines: [2, 3], afterLines: [2, 3] }]);
  run(1, ...args, "--key", "Line", "--out", file("resolved.json"));
  const resolved = JSON.parse(fs.readFileSync(file("resolved.json"), "utf8"));
  assert.equal(resolved.complete, true);
  assert.equal(resolved.excluded, 0);
  assert.deepEqual(resolved.issues, []);
  assert.deepEqual(resolved.changes[0].fields, [{ name: "Qty", before: "1", after: "8" }]);
});

test("bad inputs identify the side and source line without echoing headers or values", t => {
  const file = temp(t);
  const input = file("bad.csv");
  for (const [body, pattern] of [
    ['SKU,v\n1,"first\nline"\nPRIVATE', /After line 4: field count/],
    ["PRIVATE,PRIVATE\n1,2", /After line 1: duplicate header/],
    ['SKU,v\n1,"PRIVATE', /After line 2: unclosed/],
    [Buffer.from([0xff, 0xfe]), /After file contains invalid UTF-8/],
    [Buffer.alloc(limits.bytes + 1), /After exceeds the 4 MiB/],
    ["a,b\nx,y", /No shared headers/]
  ]) {
    fs.writeFileSync(input, body);
    const err = run(2, inventory[0], input, "--out", file("result.csv"));
    assert.match(err, pattern);
    assert.doesNotMatch(err, /PRIVATE/);
    assert.equal(fs.existsSync(file("result.csv")), false);
  }
  assert.match(run(2, file("absent.csv"), input), /Before file cannot be read/);
  assert.match(run(2, inventory[0], base), /After must be a regular file/);
});

test("bad options fail and existing files are never overwritten", t => {
  const file = temp(t);
  assert.match(run(0, "--help"), /--summary-json/);
  for (const [args, pattern] of [
    [["--delimiter", "colon"], /delimiter/],
    [["--key", "BadHeader"], /--key #1/],
    [["--key", "SKU", "--key", "SKU"], /distinct/],
    [["--out", "result.txt"], /filename/],
    [["--unknown"], /Unknown option/],
    [["--key"], /option value/]
  ]) assert.match(run(2, ...inventory, ...args), pattern);
  const input = file("keep.csv");
  fs.copyFileSync(path.join(base, inventory[0]), input);
  const before = fs.readFileSync(input);
  assert.match(run(2, input, inventory[1], "--out", input), /already exists/);
  assert.deepEqual(fs.readFileSync(input), before);
});
