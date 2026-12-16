(() => {
  "use strict";

  const api = window.Rowshift;
  const $ = id => document.getElementById(id);
  const zh = () => lang === "zh";
  const t = key => window.rowshiftText[key][zh() ? 1 : 0];
  const fmt = n => n.toLocaleString(lang);
  const types = ["modified", "added", "removed", "same", "issue"];
  const icons = ["pencil", "plus", "minus", "check", "warn"];
  const demo = window.rowshiftDemo;
  const ids = ["catalog", "region", "conflict", ...demo.orderIds];
  const perPage = 8;
  const requested = new URLSearchParams(location.search).get("lang");
  const defaultLang = ["zh", "en"].includes(requested) ? requested : /^zh/i.test(navigator.language) ? "zh" : "en";
  let lang = defaultLang;
  let active = "catalog";
  let original;
  let local;
  let report;
  let previewName;
  let filter = "changes";
  let results = [];
  let cursor = 0;
  let drafts = [];
  let draftKey;
  let loadToken = 0;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function icon(id) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#" + id);
    svg.append(use);
    return svg;
  }
  function translate() {
    document.documentElement.lang = zh() ? "zh-CN" : "en";
    document.title = zh() ? "Rowshift · 按键比对 CSV 文件" : "Rowshift · Compare CSV files by key";
    $("lang").textContent = zh() ? "EN" : "中文";
    $("lang").lang = zh() ? "en" : "zh-CN";
    document.querySelectorAll("[data-t]").forEach(n => { n.textContent = t(n.dataset.t); });
    document.querySelectorAll("[data-label]").forEach(n => {
      n.title = t(n.dataset.label);
      n.setAttribute("aria-label", t(n.dataset.label));
    });
    searchPlaceholder();
    $("filter").replaceChildren(...["all", "changes", ...types].map(k => new Option(t(k), k)));
  }
  function preview(text, max = 110) {
    return text.length > max ? text.slice(0, max) + "…" : text;
  }
  function searchPlaceholder() {
    $("search").placeholder = matchMedia("(max-width: 450px)").matches ? (zh() ? "搜索记录" : "Search rows") : t("search");
  }
  function keyText(values) {
    return values.map(v => v.trim() ? preview(v, 64) : "∅").join(" · ");
  }
  function keyName(names) {
    return names.map(n => preview(n, 48)).join(" + ");
  }
  function line(n) {
    return zh() ? "第 " + n + " 行" : "Line " + n;
  }
  function info(pair) {
    return zh() ? pair.matches + " 对匹配记录，排除 " + pair.conflicts + " 行" :
      pair.matches + (pair.matches === 1 ? " matching pair · " : " matching pairs · ") +
        pair.conflicts + (pair.conflicts === 1 ? " excluded row" : " excluded rows");
  }

  function session(sources) {
    const sheets = sources.map(s => api.parse(s.text, s.delim));
    const suggestions = api.suggest(...sheets);
    return { sources, sheets, suggestions, names: suggestions[0].names };
  }
  function load(name) {
    active = name;
    if (name === "localData") original = local;
    else {
      const ext = name === "region" ? ".tsv" : ".csv";
      const prefix = { catalog: "catalog", region: "stores", conflict: "orders" }[name];
      const order = demo.order(name);
      original = session(demo(name, lang).map((text, idx) => ({
        name: order ? (idx ? order.filename : "before.csv") : prefix + (idx ? "-new" : "-old") + ext,
        text, delim: "auto"
      })));
      if (order) {
        original.names = order.keys.slice();
        original.manual = true;
      }
    }
    render();
  }
  function openLink() {
    // A fragment only selects a built-in example. Never replace a working
    // comparison, unsubmitted draft, key selection or pending download.
    if (active === "localData" || document.querySelector("dialog[open]")) return;
    const link = demo.readOrderLink(location.hash);
    lang = link?.lang ?? defaultLang;
    translate();
    load(link?.name ?? "catalog");
  }
  function showExample() {
    const order = demo.order(active);
    $("orderGuide").hidden = !order;
    let preset;
    if (order) {
      preset = demo.orderIds.find(name => {
        const candidate = demo.order(name);
        return original.sources[1].name === candidate.filename && candidate.keys.length === original.names.length &&
          candidate.keys.every((key, i) => key === original.names[i]);
      });
      if (preset) active = preset;
      const current = preset || "ordersCustom";
      const next = preset ? demo.orderIds[(demo.orderIds.indexOf(preset) + 1) % demo.orderIds.length] : active;
      $("orderHint").textContent = t(current + "Hint");
      $("orderNext").textContent = t(preset ? preset + "Next" : "ordersReset");
      $("orderNext").onclick = () => load(next);
    }
    $("title").textContent = t(active === "localData" ? "report" : order && !preset ? "ordersCustom" : active);
    $("exampleName").textContent = active === "localData" ? t("localData") : t("sample");
    $("demo").replaceChildren(...[...ids, ...(local ? ["localData"] : [])].map(k => new Option(t(k), k)));
    $("demo").value = active;
    // Update only fixed public fragments. File contents and custom keys stay local.
    const hash = preset ? "#" + lang + "/" + preset : "";
    if (hash !== location.hash && (preset || demo.readOrderLink(location.hash))) {
      history.replaceState(null, "", location.href.split("#")[0] + hash);
    }
  }
  function render(keep = false) {
    report = api.compare(...original.sheets, original.names);
    const { stats: s, columns, names, a, b } = report;
    $("fileA").textContent = original.sources[0].name || t("pasted");
    $("fileB").textContent = original.sources[1].name || t("pasted");
    $("shapeA").textContent = fmt(a.rows.length) + " × " + a.headers.length;
    $("shapeB").textContent = fmt(b.rows.length) + " × " + b.headers.length;
    $("keyValue").textContent = keyName(names);
    $("keyButton").title = t("chooseKey") + " · " + names.join(" + ");
    showExample();
    $("counts").replaceChildren();
    types.forEach((kind, i) => {
      const button = el("button", "count " + kind);
      button.classList.toggle("large", s[kind] >= 1000);
      button.dataset.kind = kind;
      const mark = el("span", "mark");
      mark.append(icon(icons[i]));
      button.append(mark, el("span", "count-name", t(kind)), el("b", "", fmt(s[kind])));
      button.onclick = () => selectFilter(filter === kind ? "all" : kind);
      $("counts").append(button);
    });
    const noneMatched = !s.same && !s.modified && a.rows.length && b.rows.length;
    $("diagnosis").hidden = !s.issue && !noneMatched;
    $("warnings").textContent = s.issue ? (zh() ?
      s.issue + " 组键异常，已从变更统计中排除 " + s.excluded + " 行。" :
      s.issue + (s.issue === 1 ? " key issue · " : " key issues · ") + s.excluded +
        (s.excluded === 1 ? " input row" : " input rows") + " excluded from change counts.") : t("noMatch");
    $("checkIssues").textContent = t(s.issue ? "review" : "showKey");
    $("checkIssues").onclick = () => s.issue ? selectFilter("issue") : openKeys();
    $("schema").hidden = !columns.removed.length && !columns.added.length;
    $("schema").open = false;
    $("schemaTitle").textContent = t("schemaTitle") + "  ·  +" + columns.added.length + " / −" + columns.removed.length;
    $("columnDiff").replaceChildren(el("p", "", t("schemaNote")));
    for (const kind of ["added", "removed"]) {
      if (columns[kind].length) $("columnDiff").append(el("p", "", t(kind + "Columns") + " · " + columns[kind].join(", ")));
    }
    $("save").disabled = !report.totalChanges && report.complete;
    $("keyHeading").textContent = keyName(names);
    const nonKey = columns.shared.filter(n => !names.includes(n));
    previewName = nonKey.find(n => /^(name|product|item|title|商品|名称|商品名|姓名|标题)$/i.test(n)) || nonKey[0];
    if (!keep) {
      $("search").value = "";
      $("allFields").checked = false;
      filter = report.totalChanges ? "changes" : s.issue ? "issue" : "all";
      cursor = 0;
    }
    refresh(keep);
  }

  function selectFilter(name) {
    filter = name;
    refresh(false);
  }
  function refresh(keep) {
    $("filter").value = filter;
    $("filterText").textContent = t(filter);
    $("previewHeading").textContent = filter === "issue" ? t("issue") :
      previewName ? preview(previewName) : t("preview");
    for (const btn of $("counts").children) btn.setAttribute("aria-pressed", String(filter === btn.dataset.kind));
    results = api.filter(report, filter, $("search").value);
    cursor = keep ? Math.min(cursor, Math.max(0, results.length - 1)) : 0;
    renderList();
    renderDetail();
  }
  function selectRow(index, moveFocus = false, reveal = false) {
    if (index < 0 || index >= results.length) return;
    const page = Math.floor(cursor / perPage);
    cursor = index;
    if (page !== Math.floor(cursor / perPage)) renderList();
    else paint();
    renderDetail();
    if (reveal && matchMedia("(max-width: 800px)").matches) {
      $("detail").focus({ preventScroll: true });
      $("detail").scrollIntoView({ block: "start" });
    } else if (moveFocus) $("rows").children[cursor % perPage]?.focus();
  }
  function badge(record) {
    const tag = el("span", "badge " + record.kind);
    tag.append(icon(icons[types.indexOf(record.kind)]), el("span", "", t(record.kind)));
    return tag;
  }
  function paint() {
    const begin = Math.floor(cursor / perPage) * perPage;
    Array.from($("rows").children).forEach((button, i) => {
      button.setAttribute("aria-current", String(i + begin === cursor));
      button.tabIndex = i + begin === cursor ? 0 : -1;
    });
  }
  function renderList() {
    const panel = $("rows");
    panel.replaceChildren();
    const begin = Math.floor(cursor / perPage) * perPage;
    const end = Math.min(begin + perPage, results.length);
    for (let i = begin; i < end; i++) {
      const r = results[i];
      const row = el("button", "data-row");
      const value = r.after[0]?.values[report.b.index.get(previewName)] ??
        r.before[0]?.values[report.a.index.get(previewName)] ?? "";
      const name = r.reason ? t(r.reason) : preview(value) || "—";
      const extra = r.changes.length ? el("span", "edit-count", String(r.changes.length)) : el("span");
      if (r.changes.length) extra.title = r.changes.length + " " + (zh() || r.changes.length !== 1 ? t("edited") : "field edited");
      row.append(badge(r), el("b", "key", keyText(r.key)), el("span", "item", name), extra, icon("next"));
      row.onclick = () => selectRow(i, false, true);
      panel.append(row);
    }
    if (!results.length) {
      const blank = el("div", "empty");
      blank.append(el("p", "", t(report.records.length ? "noRows" : "noData")));
      if (report.records.length) {
        const reset = el("button", "basic", t("reset"));
        reset.onclick = () => { $("search").value = ""; selectFilter("all"); };
        blank.append(reset);
      }
      panel.append(blank);
    } else paint();
    $("prevPage").disabled = begin === 0;
    $("nextPage").disabled = end === results.length;
    $("range").textContent = (end ? fmt(begin + 1) + "–" + fmt(end) : "0") + " / " + fmt(results.length);
  }

  function display(value) {
    const node = el("span", "cell");
    if (value === null || value === "") {
      node.classList.add("placeholder");
      node.textContent = t(value === null ? "absent" : "noValue");
    } else {
      node.dir = "auto";
      node.textContent = $("spaces").checked ? value.replace(/ /g, "·").replace(/\t/g, "⇥")
        .replace(/\r/g, "␍").replace(/\n/g, "↵\n").replace(/\u00A0/g, "⍽") : value;
    }
    return node;
  }
  function issueLines(record) {
    const node = $("fields");
    node.append(el("p", "issue-note", t(record.reason + "Help")));
    for (const [sheet, rows, side] of [[report.a, record.before, "before"], [report.b, record.after, "after"]]) {
      if (!rows.length) continue;
      node.append(el("h3", "", t(side) + " · " + fmt(rows.length)));
      let index = 0;
      const more = el("button", "basic", t("more"));
      function addLines() {
        more.remove();
        const end = Math.min(index + 15, rows.length);
        for (; index < end; index++) {
          const row = rows[index];
          const item = el("details", "conflict-row");
          item.open = rows.length < 4;
          item.append(el("summary", "", line(row.line)));
          for (const [col, name] of sheet.headers.entries()) {
            const pair = el("div", "pair");
            pair.append(el("b", "", name), display(row.values[col]));
            item.append(pair);
          }
          node.append(item);
        }
        if (index < rows.length) node.append(more);
      }
      more.onclick = addLines;
      addLines();
    }
  }
  function renderDetail() {
    const r = results[cursor];
    const holder = $("fields");
    holder.replaceChildren();
    $("selectedTitle").textContent = r ? r.key.map(k => k.trim() ? k : "∅").join(" · ") : "—";
    $("selectedKind").replaceChildren();
    $("prevRow").disabled = !cursor;
    $("nextRow").disabled = cursor >= results.length - 1;
    $("detailTools").hidden = !r;
    $("context").textContent = "";
    if (!r) {
      holder.append(el("div", "empty", t("noRows")));
      return;
    }
    $("selectedKind").append(badge(r));
    $("allFields").parentElement.hidden = r.kind !== "modified";
    if (r.reason) {
      $("context").textContent = t(r.reason);
      issueLines(r);
      return;
    }
    const first = r.before[0];
    const last = r.after[0];
    const product = last?.values[report.b.index.get(previewName)] ?? first?.values[report.a.index.get(previewName)];
    const context = [preview(product || "", 110), r.changes.length ? (zh() ?
      "修改了 " + r.changes.length + " 个字段" : r.changes.length + (r.changes.length === 1 ? " field edited" : " fields edited")) : ""];
    $("context").textContent = context.filter(Boolean).join("  ·  ");
    const head = el("div", "field-head");
    head.append(el("span", "", t("field")), el("span", "", t("before") + (first ? " · L" + first.line : "")),
      el("span", ""), el("span", "", t("after") + (last ? " · L" + last.line : "")));
    holder.append(head);
    const data = api.fields(report, r, $("allFields").checked);
    for (const { name, before, after } of data) {
      const item = el("div", "field-row" + (before !== after ? " changed" : ""));
      const oldValue = display(before);
      const newValue = display(after);
      oldValue.classList.add("old");
      newValue.classList.add("new");
      item.append(el("b", "", name), oldValue, icon("arrow"), newValue);
      holder.append(item);
    }
    if (r.kind === "modified" && !$("allFields").checked) {
      const unchanged = report.columns.shared.length - r.changes.length;
      const show = el("button", "show-all", zh() ?
        "查看其余 " + unchanged + " 个共有字段" : "Show " + unchanged + (unchanged === 1 ? " unchanged field" : " unchanged fields"));
      show.append(icon("down"));
      show.onclick = () => { $("allFields").checked = true; renderDetail(); };
      holder.append(show);
    }
  }

  function openKeys(target = original, missing = []) {
    const [a, b] = target.sheets;
    $("keyHint").textContent = missing.length ? t("missingColumns") + " " + keyName(missing) : t("keyHint");
    $("keyHint").classList.toggle("problem", !!missing.length);
    $("choices").replaceChildren();
    $("suggestions").replaceChildren();
    const boxes = [];
    const selected = () => boxes.filter(b => b.checked).map(b => b.value);
    function update() {
      const names = selected();
      $("apply").disabled = !names.length;
      $("keyStatus").textContent = names.length ? info(api.estimate(a, b, names)) : t("badKey");
    }
    for (const name of api.schema(a, b).shared) {
      const label = el("label", "choice");
      const box = el("input");
      box.type = "checkbox";
      box.checked = !missing.length && target.names.includes(name);
      box.value = name;
      box.onchange = update;
      boxes.push(box);
      label.append(box, el("span", "", name));
      $("choices").append(label);
    }
    for (const pair of target.suggestions) {
      const button = el("button", "suggestion");
      button.append(el("b", "", keyName(pair.names)), el("span", "", info(pair)));
      button.onclick = () => {
        for (const box of boxes) box.checked = pair.names.includes(box.value);
        update();
      };
      $("suggestions").append(button);
    }
    $("apply").onclick = () => {
      target.names = selected();
      target.manual = true;
      $("keyDialog").close();
      if (target === original) render();
      else acceptDraft(target);
    };
    update();
    $("keyDialog").showModal();
  }

  function showProblem(err, side) {
    const message = [side, err.line && line(err.line), t(Object.hasOwn(window.rowshiftText, err.message) ? err.message : "encoding"),
      preview(err.detail || "", 90)].filter(Boolean).join(" · ");
    $("problems").textContent = message;
  }
  function sourceEditor(item, index) {
    const side = t(index ? "after" : "before");
    const box = el("section", "draft");
    const head = el("div", "draft-head");
    const filename = el("span", "filename", item.name);
    const select = el("select");
    select.setAttribute("aria-label", side + " " + t("delimiterLabel"));
    for (const [label, value] of [["auto", "auto"], ["comma", ","], ["tab", "\t"], ["semi", ";"]])
      select.add(new Option(t(label), value));
    select.value = item.delim;
    const text = el("textarea");
    text.id = index ? "draftB" : "draftA";
    text.value = item.text;
    text.placeholder = t("drop");
    text.setAttribute("aria-label", side);
    text.spellcheck = false;
    text.autocomplete = "off";
    text.wrap = "off";
    const open = el("button", "basic", t("pick"));
    const file = el("input");
    file.type = "file";
    file.accept = ".tsv,.csv,.txt,text/*";
    file.hidden = true;
    open.onclick = () => file.click();
    text.oninput = () => {
      filename.textContent = "";
      $("problems").textContent = "";
    };
    file.onchange = () => {
      if (file.files.length) readFiles(Array.from(file.files), index);
      file.value = "";
    };
    box.dataset.slot = index;
    head.append(el("b", "", side), select);
    const foot = el("div", "draft-foot");
    foot.append(open, filename, file);
    box.append(head, text, foot);
    $("sources").append(box);
    return { text, select, filename, open, original: item.text };
  }
  function openEditor(side) {
    $("sources").replaceChildren();
    $("problems").textContent = "";
    const blank = () => ({ name: "", text: "", delim: "auto" });
    const base = side === undefined ? local : original;
    draftKey = base?.manual ? base.names : undefined;
    drafts = (base?.sources ?? [blank(), blank()]).map(sourceEditor);
    $("editor").showModal();
    const field = drafts[side ?? 0].text;
    field.focus();
    field.select();
  }
  function busy(value) {
    $("compare").disabled = value;
    $("clear").disabled = value;
    for (const draft of drafts) {
      draft.open.disabled = value;
      draft.text.readOnly = value;
    }
  }
  async function readFiles(files, index) {
    if (!$("editor").open) openEditor(index);
    const token = ++loadToken;
    if (files.length < 1 || files.length > 2) {
      busy(false);
      return showProblem(new Error("oneFile"));
    }
    busy(true);
    $("problems").textContent = t("loading");
    let side;
    try {
      const ready = [];
      for (const [i, file] of files.entries()) {
        const pos = files.length === 2 ? i : index ?? 0;
        side = t(pos ? "after" : "before");
        if (file.size > api.limits.bytes) throw new Error("size");
        const bytes = await file.arrayBuffer();
        const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (body.includes("\0")) throw new Error("encoding");
        ready.push({ pos, name: file.name, body });
      }
      if (token !== loadToken) return;
      for (const item of ready) {
        const draft = drafts[item.pos];
        draft.text.value = item.body;
        // Textareas normalize line breaks. Retain file bytes as decoded
        // text until a user actually edits the draft.
        draft.original = item.body;
        draft.filename.textContent = item.name;
        draft.select.value = "auto";
      }
      $("problems").textContent = "";
    } catch (err) {
      if (token === loadToken) showProblem(err, side);
    } finally {
      if (token === loadToken) busy(false);
    }
  }
  function compareDrafts() {
    const sources = drafts.map(d => ({
      text: d.filename.textContent ? d.original ?? d.text.value : d.text.value,
      delim: d.select.value,
      name: d.filename.textContent
    }));
    const sheets = [];
    for (const [i, source] of sources.entries()) {
      try {
        sheets.push(api.parse(source.text, source.delim));
      } catch (err) {
        showProblem(err, t(i ? "after" : "before"));
        drafts[i].text.focus();
        return;
      }
    }
    let suggestions;
    try {
      suggestions = api.suggest(...sheets);
    } catch (err) {
      showProblem(err);
      return;
    }
    const candidate = { sources, sheets, suggestions, names: draftKey ?? suggestions[0].names, manual: !!draftKey };
    const missing = candidate.names.filter(name => !sheets.every(sheet => sheet.index.has(name)));
    if (missing.length) return openKeys(candidate, missing);
    acceptDraft(candidate);
  }
  function acceptDraft(candidate) {
    local = candidate;
    $("editor").close();
    load("localData");
  }

  function openDownload() {
    const n = results.filter(api.changed).length;
    const onlyIssues = !report.totalChanges && !report.complete;
    $("scopes").hidden = onlyIssues;
    $("visible").disabled = !n;
    $("visible").checked = !!n;
    $("every").checked = false;
    $("visibleLabel").textContent = t("visible") + " · " + fmt(n);
    $("everyLabel").textContent = t("every") + " · " + fmt(report.totalChanges);
    $("scopeInfo").textContent = t(onlyIssues ? "issuesOnly" : n ? "exportNote" : "noChangesInFilter");
    $("issueInfo").hidden = report.complete;
    $("issueInfo").textContent = report.complete ? "" : $("warnings").textContent + (zh() ? "" : " ") + t("issueExport");
    updateDownload();
    $("download").showModal();
  }
  function updateDownload() {
    const ready = $("visible").checked || $("every").checked;
    $("csv").disabled = !ready;
    $("json").disabled = !ready && !$("scopes").hidden;
  }
  function save(type) {
    if ($(type).disabled) return;
    const selected = $("every").checked ? report.records : results;
    const body = api.exportChanges(report, selected, type);
    const mime = type === "csv" ? "text/csv" : "application/json";
    const url = URL.createObjectURL(new Blob([body], { type: mime + ";charset=utf-8" }));
    const a = el("a");
    a.href = url;
    a.download = "rowshift-changes." + type;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    $("download").close();
  }

  $("lang").onclick = () => {
    if (document.querySelector("dialog[open]")) return;
    lang = zh() ? "en" : "zh";
    translate();
    if (active === "localData" || demo.order(active)) render(true);
    else load(active);
  };
  $("backCatalog").onclick = () => load("catalog");
  $("demo").onchange = e => load(e.target.value);
  $("reverse").onclick = () => {
    original.sources.reverse();
    original.sheets.reverse();
    render();
  };
  $("keyButton").onclick = () => openKeys();
  $("keyDialog").onclose = () => {
    if ($("keyDialog").open) return;
    $("apply").onclick = null;
    $("choices").replaceChildren();
    $("suggestions").replaceChildren();
    $("keyHint").textContent = "";
  };
  $("prevPage").onclick = () => selectRow(Math.floor(cursor / perPage) * perPage - perPage);
  $("nextPage").onclick = () => selectRow(Math.floor(cursor / perPage) * perPage + perPage);
  $("prevRow").onclick = () => selectRow(cursor - 1);
  $("nextRow").onclick = () => selectRow(cursor + 1);
  $("back").onclick = () => $("rows").children[cursor % perPage]?.focus();
  $("filter").onchange = e => selectFilter(e.target.value);
  $("search").oninput = () => refresh(false);
  $("spaces").onchange = $("allFields").onchange = renderDetail;
  $("import").onclick = () => openEditor();
  $("before").onclick = () => openEditor(0);
  $("after").onclick = () => openEditor(1);
  $("editor").onclose = () => {
    loadToken++;
    busy(false);
    $("sources").replaceChildren();
    drafts = [];
    draftKey = undefined;
  };
  $("clear").onclick = () => {
    draftKey = undefined;
    for (const draft of drafts) {
      draft.text.value = "";
      draft.filename.textContent = "";
      draft.select.value = "auto";
    }
    $("problems").textContent = "";
    drafts[0].text.focus();
  };
  $("compare").onclick = compareDrafts;
  $("save").onclick = openDownload;
  $("scopes").onchange = updateDownload;
  $("csv").onclick = () => save("csv");
  $("json").onclick = () => save("json");
  document.querySelectorAll("[data-close]").forEach(button => {
    button.onclick = () => button.closest("dialog").close();
  });
  window.addEventListener("dragover", e => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    const target = e.target.closest(".draft,.source");
    document.querySelectorAll(".over").forEach(n => n.classList.remove("over"));
    target?.classList.add("over");
  });
  window.addEventListener("dragleave", e => {
    if (!e.relatedTarget) document.querySelectorAll(".over").forEach(n => n.classList.remove("over"));
  });
  window.addEventListener("drop", e => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    document.querySelectorAll(".over").forEach(n => n.classList.remove("over"));
    if ($("download").open || $("keyDialog").open) return;
    const slot = e.target.closest(".draft")?.dataset.slot;
    const side = slot != null ? +slot : e.target.closest("#after") ? 1 : e.target.closest("#before") ? 0 : undefined;
    readFiles(Array.from(e.dataTransfer.files), side);
  });
  document.addEventListener("keydown", e => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (e.target.matches("input,textarea,select")) return;
    if (e.key === "/") {
      e.preventDefault();
      $("search").focus();
    } else if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      selectRow(cursor + (e.key === "ArrowDown" ? 1 : -1), !$("detail").contains(e.target));
    }
  });
  matchMedia("(max-width: 450px)").addEventListener("change", searchPlaceholder);
  window.addEventListener("hashchange", openLink);
  openLink();
})();
