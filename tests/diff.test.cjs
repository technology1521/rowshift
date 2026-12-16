"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parse, suggest, compare, fields, filter, exportChanges, limits } = require("../diff.js");
const example = require("../examples.js");
const diff = (a, b, keys = ["id"]) => compare(parse(a), parse(b), keys);

test("quoted text, embedded newlines, trailing blanks, BOM and source line numbers", () => {
  const data = parse('\uFEFFid,name,note\r\n1,"Jane, A.","a""b\r\nc"\r\n\r\n2,B,\r\n');
  assert.deepEqual(data.headers, ["id", "name", "note"]);
  assert.deepEqual(data.rows, [
    { line: 2, values: ["1", "Jane, A.", 'a"b\r\nc'] },
    { line: 5, values: ["2", "B", ""] }
  ]);
  assert.equal(parse('id\n""').rows[0].values[0], "");
  assert.equal(parse('id\n""\n\n').rows.length, 1);
});

test("delimiter inference works for tabs and semicolons with quoted commas", () => {
  assert.equal(parse('id\t"a,b"\tname\n1\t2\t3').delimiter, "\t");
  assert.equal(parse('\n"id";"a,b";count\n9;x;2').delimiter, ";");
  assert.deepEqual(parse("id\tprice\n1\t19,99", "\t").rows[0].values, ["1", "19,99"]);
});

test("ambiguous input gets a diagnostic with the physical source line", () => {
  for (const [input, error, line] of [
    ["id,id\n1,2", "duplicateHeader", 1],
    ["id,  \n2,7", "blankHeader", 1],
    ['a,b\n1,"hi\nthere"\n2', "ragged", 4],
    ['a,b\n1,"hello', "unclosed", 2],
    ['a,b\n1,"o"x', "afterQuote", 2],
    ['a,b\n1,m"e', "unexpectedQuote", 2],
    ["id\0,col", "encoding", 1],
    ["\r\n", "empty", 1]
  ]) {
    assert.throws(() => parse(input), e => e.message === error && e.line === line);
  }
});

test("row and column shuffles preserve exact string keys and values", () => {
  const report = diff("id,p,n\n001,2.00,B\n1,2.0,A", "n,id,p\nA,1,2.0\nB,001,2.00");
  assert.equal(report.stats.same, 2);
  assert.equal(report.stats.modified, 0);
  assert.equal(report.stats.added, 0);
  assert.equal(report.stats.removed, 0);
});

test("trailing spaces, empty cells and Unicode remain distinct", () => {
  const r = diff("id,price,note\n0007,12.00,茶 ", "note,id,price\n茶,0007,12");
  assert.equal(r.stats.cells, 2);
  assert.deepEqual(fields(r, r.records[0]), [
    { name: "price", before: "12.00", after: "12" },
    { name: "note", before: "茶 ", after: "茶" }
  ]);
  const removed = diff("id,name\n4,", "id,name");
  assert.deepEqual(fields(removed, removed.records[0])[1], { name: "name", before: "", after: null });
});

test("column changes are reported separately without inflating row edits", () => {
  const r = diff("id,old,col\nA,a,yes\nB,b,no", "next,col,id\nz,yes,A\ny,yes,B");
  assert.deepEqual(r.columns, { shared: ["id", "col"], removed: ["old"], added: ["next"] });
  assert.equal(r.stats.same, 1);
  assert.equal(r.stats.modified, 1);
  assert.equal(r.stats.cells, 1);
  assert.deepEqual(fields(r, r.records[0]), [{ name: "col", before: "no", after: "yes" }]);
});

test("composite keys preserve field boundaries and reject blank components", () => {
  const r = diff("id,site,qty\na|b,c,1\na,b|c,2\nx, ,7", "site,id,qty\nb|c,a,3\nc,a|b,1", ["id", "site"]);
  assert.equal(r.stats.same, 1);
  assert.deepEqual(r.records[0].key, ["a", "b|c"]);
  assert.equal(r.stats.issue, 1);
  assert.equal(r.stats.excluded, 1);
  assert.equal(r.stats.removed, 0);
});

test("duplicate keys quarantine both sides and allow unrelated matches", () => {
  const r = diff("id,v\nA,1\nA,2\nB,2\nC,3\n,9", "id,v\nA,3\nB,3\nD,4\nD,4\nE,5");
  assert.deepEqual(r.stats, { modified: 1, added: 1, removed: 1, same: 0, issue: 3, excluded: 6, cells: 1 });
  const dups = filter(r, "issue");
  assert.deepEqual(dups[0].before.map(row => row.line), [2, 3]);
  assert.deepEqual(dups[0].after.map(row => row.line), [2]);
  assert.equal(dups[2].reason, "missing");
});

test("automatic keys resolve store inventory and diagnose incomplete identity", () => {
  for (const lang of ["en", "zh"]) {
    for (const id of ["catalog", "region", "conflict"]) {
      const [a, b] = example(id, lang).map(txt => parse(txt));
      const [candidate] = suggest(a, b);
      assert.deepEqual(candidate.names, id === "region" ? ["SKU", lang === "en" ? "Store" : "门店"] : ["SKU"]);
      const r = compare(a, b, candidate.names);
      assert.equal(candidate.matches, r.stats.same + r.stats.modified);
      assert.equal(candidate.conflicts, r.stats.excluded);
      if (id === "catalog")
        assert.deepEqual(r.stats, { modified: 5, added: 3, removed: 2, same: 6, issue: 0, excluded: 0, cells: 8 });
    }
  }
});

test("unique quantities cannot hide duplicate ID rows by becoming the default key", () => {
  const a = parse("id,qty\nA,1\nA,2\nB,3");
  const b = parse("id,qty\nA,1\nB,3\nC,2");
  assert.deepEqual(suggest(a, b)[0].names, ["id"]);
  assert.equal(compare(a, b, ["id"]).stats.excluded, 3);
});

test("search checks old and new values and changed field names", () => {
  const r = diff("id,Name\n1,Hannah\n2,Doc", "id,Name\n1,RUTH\n3,Paul");
  assert.equal(filter(r, "changes", "hAN").length, 1);
  assert.equal(filter(r, "modified", "ruth").length, 1);
  assert.equal(filter(r, "modified", "name").length, 1);
  assert.equal(filter(r, "removed", "paul").length, 0);
  assert.equal(filter(r, "all").length, 3);
});

test("arbitrary property names are data and unsupported keys fail clearly", () => {
  const r = diff("__proto__,constructor\nA,a", "constructor,__proto__\nb,A", ["__proto__"]);
  assert.equal(r.stats.modified, 1);
  assert.throws(() => diff("id,a", "uid,b"), /noShared/);
  assert.throws(() => diff("id,a", "id,b", ["missing"]), /badKey/);
  assert.throws(() => diff("id,a", "id,b", []), /badKey/);
  assert.throws(() => diff("id,a", "id,b", ["id", "id"]), /badKey/);
});

test("CSV guards formula prefixes, quotes delimiter content, JSON preserves exact values", () => {
  const risky = ["=1+1", " +SUM()", "-1", "@X", "\tname", "\ntext", "＝A", " \u200b@B", 'a,"b"'];
  const body = risky.map((v, i) => i + ',"' + v.replace(/"/g, '""') + '"').join("\n");
  const r = diff("id,note", "id,note\n" + body);
  const csv = parse(exportChanges(r, r.records));
  const json = JSON.parse(exportChanges(r, r.records, "json"));
  assert.equal(json.changes.length, risky.length);
  for (const [i, value] of risky.entries()) {
    assert.equal(csv.rows[i].values.at(-1), i === risky.length - 1 ? value : "'" + value);
    assert.equal(json.changes[i].fields[1].after, value);
    assert.equal(json.changes[i].beforeLine, null);
  }
});

test("exports honor the filter and exclude unchanged or unresolved rows", () => {
  const r = diff("id,n\n1,Old\n2,Keep\n3,Z\n3,Y\n,?", "id,n\n2,Keep\n1,New\n4,Add");
  const csv = parse(exportChanges(r, r.records));
  assert.equal(csv.rows.length, 2);
  const json = JSON.parse(exportChanges(r, filter(r, "changes", "old"), "json"));
  assert.equal(json.changes.length, 1);
  assert.equal(json.totalChanges, 2);
  assert.equal(json.complete, false);
  assert.equal(json.excluded, 3);
  assert.deepEqual(json.issues, [
    { reason: "duplicate", beforeLines: [4, 5], afterLines: [] },
    { reason: "missing", beforeLines: [6], afterLines: [] }
  ]);
  assert.deepEqual(json.changes[0].fields, [{ name: "n", before: "Old", after: "New" }]);
});

test("JSON distinguishes an equal pair from a comparison with no resolved changes", () => {
  const same = diff("id,n\n1,Keep", "id,n\n1,Keep");
  const equal = JSON.parse(exportChanges(same, same.records, "json"));
  assert.equal(equal.complete, true);
  assert.equal(equal.excluded, 0);
  assert.deepEqual(equal.issues, []);
  assert.deepEqual(equal.changes, []);
  assert.equal(equal.totalChanges, 0);

  const r = diff('id,n\nprivate-id,"private\ntext"\n\nprivate-id,hidden\n1,Keep',
    "id,n\n1,Keep\nprivate-id,updated\n,blank");
  const body = exportChanges(r, r.records, "json");
  assert.doesNotMatch(body, /private|hidden|updated|blank|Keep/);
  const json = JSON.parse(body);
  assert.equal(json.complete, false);
  assert.equal(json.excluded, 4);
  assert.deepEqual(json.changes, []);
  assert.equal(json.totalChanges, 0);
  assert.deepEqual(json.issues, [
    { reason: "duplicate", beforeLines: [2, 5], afterLines: [3] },
    { reason: "missing", beforeLines: [], afterLines: [4] }
  ]);
});

test("size and width limits fail before partial results are returned", () => {
  assert.throws(() => parse("中".repeat(Math.ceil(limits.bytes / 3))), /size/);
  assert.throws(() => parse("a,".repeat(limits.columns) + "b"), /limits/);
  assert.throws(() => parse("id\n" + "1\n".repeat(limits.rows + 1)), /limits/);
});
