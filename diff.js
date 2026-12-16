(function (root) {
  "use strict";

  const limits = Object.freeze({ bytes: 4 * 1024 * 1024, rows: 50000, cells: 500000, columns: 256 });
  const delimiters = [",", "\t", ";"];

  class SheetError extends Error {
    constructor(code, line = 1, detail = "") {
      super(code);
      this.line = line;
      this.detail = detail;
    }
  }

  // Count separators outside quotes on the first nonempty logical record.
  function guess(text) {
    const counts = [0, 0, 0];
    let quote = false;
    let content = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (quote && text[i + 1] === '"') i++;
        else quote = !quote;
      } else if (!quote) {
        if (c === "\r" || c === "\n") {
          if (content) break;
          continue;
        }
        const index = delimiters.indexOf(c);
        if (index >= 0) counts[index]++;
      }
      content = true;
    }
    return delimiters[counts.indexOf(Math.max(...counts))];
  }

  function parse(input, delimiter = "auto") {
    if (typeof input !== "string") throw new SheetError("empty");
    if (input.length > limits.bytes || new TextEncoder().encode(input).length > limits.bytes)
      throw new SheetError("size");
    const text = input.replace(/^\uFEFF/, "");
    if (text.includes("\0")) throw new SheetError("encoding");
    if (delimiter === "auto") delimiter = guess(text);
    if (!delimiters.includes(delimiter)) throw new SheetError("delimiter");
    let fields = [];
    let value = "";
    let quoted = false;
    let closing = false;
    let line = 1;
    let start = 1;
    let headers;
    let cells = 0;
    const rows = [];
    function field() {
      fields.push(value);
      if (fields.length > limits.columns || ++cells > limits.cells) throw new SheetError("limits", start);
      value = "";
      closing = false;
    }
    function record() {
      if (!fields.length && !value && !closing) return;
      field();
      if (!headers) {
        headers = fields;
        const used = new Set();
        for (const name of headers) {
          if (!name.trim()) throw new SheetError("blankHeader", start);
          if (used.has(name)) throw new SheetError("duplicateHeader", start, name);
          used.add(name);
        }
      } else {
        if (fields.length !== headers.length)
          throw new SheetError("ragged", start, fields.length + " / " + headers.length);
        if (rows.length >= limits.rows) throw new SheetError("limits", start);
        rows.push({ line: start, values: fields });
      }
      fields = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "\r" || c === "\n") {
        const pair = c === "\r" && text[i + 1] === "\n";
        if (pair) i++;
        if (quoted) value += pair ? "\r\n" : c;
        else record();
        line++;
        if (!quoted) start = line;
      } else if (quoted) {
        if (c !== '"') value += c;
        else if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closing = true;
        }
      } else if (c === delimiter) field();
      else if (closing) throw new SheetError("afterQuote", line);
      else if (c === '"') {
        if (value) throw new SheetError("unexpectedQuote", line);
        quoted = true;
      } else value += c;
    }
    if (quoted) throw new SheetError("unclosed", start);
    record();
    if (!headers) throw new SheetError("empty");
    return { headers, rows, delimiter, index: new Map(headers.map((name, i) => [name, i])) };
  }

  function schema(a, b) {
    return {
      shared: a.headers.filter(name => b.index.has(name)),
      removed: a.headers.filter(name => !b.index.has(name)),
      added: b.headers.filter(name => !a.index.has(name))
    };
  }

  function keyReader(sheet, names) {
    const indexes = names.map(name => sheet.index.get(name));
    return row => indexes.map(i => row.values[i]);
  }

  // A JSON tuple preserves component boundaries even for keys containing
  // commas, newlines, separators or arbitrary Unicode.
  function groups(sheet, names) {
    const read = keyReader(sheet, names);
    const buckets = new Map();
    const missing = [];
    for (const row of sheet.rows) {
      const parts = read(row);
      if (parts.some(v => !v.trim())) {
        missing.push({ parts, row });
        continue;
      }
      const id = JSON.stringify(parts);
      if (!buckets.has(id)) buckets.set(id, { parts, rows: [] });
      buckets.get(id).rows.push(row);
    }
    return { buckets, missing };
  }

  const identity = /(?:^|[\s_.-])(id|sku|uuid|code|isbn|email|number|ref|key|no|barcode|编号|编码|条码|工号|邮箱|货号|订单号|单号|主键|序号)$/i;
  const attribute = /(?:price|cost|balance|total|amount|stock|quantity|date|name|status|time|qty|count|价格|销量|状态|库存|日期|时间|金额|名称)/i;
  function priority(name) {
    const n = name.trim().replace(/([a-z])([A-Z])/g, "$1_$2");
    return identity.test(n) || /(?:编号|编码|单号|ID)$/.test(n) ? 1 : attribute.test(n) ? -1 : 0;
  }

  function estimate(a, b, names) {
    const x = groups(a, names);
    const y = groups(b, names);
    let conflicts = x.missing.length + y.missing.length;
    let matches = 0;
    for (const [id, left] of x.buckets) {
      const right = y.buckets.get(id);
      if (left.rows.length > 1 || right?.rows.length > 1) conflicts += left.rows.length + (right?.rows.length || 0);
      else if (right) matches++;
    }
    for (const [id, right] of y.buckets) {
      if (!x.buckets.has(id) && right.rows.length > 1) conflicts += right.rows.length;
    }
    const quality = names.reduce((n, name) => n + priority(name), 0);
    const overlap = matches / Math.max(1, Math.min(a.rows.length, b.rows.length));
    const coverage = 1 - conflicts / Math.max(1, a.rows.length + b.rows.length);
    const score = coverage * 42 + overlap * 45 + quality * 8 +
      (conflicts === 0 ? 7 : 0) - (names.length - 1) * 12;
    return { names, matches, conflicts, score };
  }

  function suggest(a, b) {
    const shared = schema(a, b).shared;
    if (!shared.length) throw new SheetError("noShared");
    // Bound work on wide sheets. Test candidate identities first, then
    // likely dimensions, then measures. Match quality always uses full rows.
    const rank = shared.slice().sort((x, y) => priority(y) - priority(x));
    const size = a.rows.length + b.rows.length;
    const max = size > 30000 ? 8 : size > 6000 ? 14 : 28;
    const singles = rank.slice(0, max).map(name => estimate(a, b, [name]));
    const candidates = [...singles];
    const sort = (x, y) => y.score - x.score;
    const best = [...singles].sort(sort)[0];
    if (best.conflicts || priority(best.names[0]) < 1 || !best.matches) {
      const dimensions = [...singles].sort((x, y) =>
        priority(y.names[0]) - priority(x.names[0]) || sort(x, y)
      ).slice(0, size > 30000 ? 4 : 8);
      for (const [i, one] of dimensions.entries()) {
        for (const two of dimensions.slice(i + 1)) {
          if (!one.conflicts && !two.conflicts) continue;
          const names = [one.names[0], two.names[0]].sort((x, y) => a.index.get(x) - a.index.get(y));
          candidates.push(estimate(a, b, names));
        }
      }
    }
    // A changing measure can accidentally be unique. Preserve an explicit
    // ID column as the default when its only competition is a measure.
    candidates.sort(sort);
    const identityCandidate = candidates.find(x => x.names.every(name => priority(name) === 1));
    if (identityCandidate && candidates[0].names.some(name => priority(name) < 0)) {
      candidates.splice(candidates.indexOf(identityCandidate), 1);
      candidates.unshift(identityCandidate);
    }
    return candidates.slice(0, 4);
  }

  function compare(a, b, names) {
    const columns = schema(a, b);
    if (!columns.shared.length) throw new SheetError("noShared");
    if (!Array.isArray(names) || !names.length || new Set(names).size !== names.length ||
        names.some(n => !columns.shared.includes(n))) throw new SheetError("badKey");
    const dataColumns = columns.shared.filter(n => !names.includes(n));
    const { buckets: left, missing: blankLeft } = groups(a, names);
    const { buckets: right, missing: blankRight } = groups(b, names);
    const stats = { modified: 0, added: 0, removed: 0, same: 0, issue: 0, excluded: 0, cells: 0 };
    const records = [];
    function emit(kind, key, before, after, changes = [], reason = "") {
      stats[kind]++;
      stats.cells += changes.length;
      if (kind === "issue") stats.excluded += before.length + after.length;
      records.push({ kind, key, before, after, changes, reason });
    }
    function pair(key, before, after) {
      if (before.length > 1 || after.length > 1) return emit("issue", key, before, after, [], "duplicate");
      if (!before.length) return emit("added", key, before, after);
      if (!after.length) return emit("removed", key, before, after);
      const changes = dataColumns.filter(n =>
        before[0].values[a.index.get(n)] !== after[0].values[b.index.get(n)]);
      emit(changes.length ? "modified" : "same", key, before, after, changes);
    }
    for (const [id, l] of left) pair(l.parts, l.rows, right.get(id)?.rows || []);
    for (const [id, r] of right) if (!left.has(id)) pair(r.parts, [], r.rows);
    for (const item of blankLeft) emit("issue", item.parts, [item.row], [], [], "missing");
    for (const item of blankRight) emit("issue", item.parts, [], [item.row], [], "missing");
    const order = ["modified", "added", "removed", "issue", "same"];
    records.sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
    const totalChanges = stats.modified + stats.added + stats.removed;
    return { a, b, names, columns, records, stats, totalChanges, complete: stats.issue === 0 };
  }

  function filter(report, kind, search = "") {
    const needle = search.toLowerCase();
    return report.records.filter(r => {
      if (kind === "changes") {
        if (r.kind === "same" || r.kind === "issue") return false;
      } else if (kind !== "all" && kind !== r.kind) return false;
      if (!needle || r.changes.some(v => v.toLowerCase().includes(needle))) return true;
      return [r.before, r.after].some(rows => rows.some(row =>
        row.values.some(value => value.toLowerCase().includes(needle))));
    });
  }

  function get(sheet, row, name) {
    return row?.values[sheet.index.get(name)] ?? null;
  }

  function fields(report, record, all = false) {
    if (record.kind === "issue") return [];
    const columns = record.kind === "modified" && !all ? record.changes :
      record.kind === "added" ? report.b.headers : record.kind === "removed" ? report.a.headers :
      [...report.a.headers, ...report.columns.added];
    return columns.map(name => ({
      name,
      before: get(report.a, record.before[0], name),
      after: get(report.b, record.after[0], name)
    }));
  }

  function changed(record) {
    return ["modified", "added", "removed"].includes(record.kind);
  }

  // Quote every cell and neutralize spreadsheet formula prefixes. Offer
  // JSON separately when exact strings or explicit nulls matter.
  function csvCell(value) {
    let text = value == null ? "" : String(value);
    if (/^[\s\u0000-\u001f\u200b]*[=+\-@＝＋－＠]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function exportChanges(report, selected, type = "csv") {
    const rows = selected.filter(changed);
    if (type === "json") {
      // Filtering narrows the changes only. Keep issue locations for the whole
      // comparison without copying keys or cell values from excluded rows.
      const issues = report.records.filter(r => r.kind === "issue").map(r => ({
        reason: r.reason,
        beforeLines: r.before.map(row => row.line),
        afterLines: r.after.map(row => row.line)
      }));
      return JSON.stringify({
        keys: report.names,
        columns: { added: report.columns.added, removed: report.columns.removed },
        complete: report.complete, excluded: report.stats.excluded, issues,
        totalChanges: report.totalChanges,
        changes: rows.map(r => ({
          status: r.kind, key: r.key, beforeLine: r.before[0]?.line ?? null,
          afterLine: r.after[0]?.line ?? null, fields: fields(report, r)
        }))
      }, null, 2);
    }
    // A single row per changed key avoids repeating long composite keys
    // once per field and keeps output size proportional to the inputs.
    const names = [...report.a.headers, ...report.columns.added];
    const header = ["status", "before_line", "after_line", ...report.names.map(n => "key:" + n),
      ...names.flatMap(n => ["before:" + n, "after:" + n])];
    const line = values => values.map(csvCell).join(",");
    const out = [line(header)];
    for (const r of rows) {
      out.push(line([r.kind, r.before[0]?.line, r.after[0]?.line, ...r.key,
        ...names.flatMap(n => [get(report.a, r.before[0], n), get(report.b, r.after[0], n)])]));
    }
    return "\uFEFF" + out.join("\r\n") + "\r\n";
  }

  const api = { limits, parse, schema, estimate, suggest, compare, fields, filter, changed, exportChanges };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Rowshift = api;
})(globalThis);
