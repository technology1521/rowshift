"use strict";

const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { parse } = require("../diff.js");

(async function run() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ offline: true, locale: "en-US", acceptDownloads: true });
    await page.addInitScript(() => {
      const block = () => { throw new Error("Unexpected clipboard access"); };
      Object.defineProperty(navigator, "clipboard", { value: {
        read: block, readText: block, write: block, writeText: block
      } });
      for (const event of ["copy", "cut", "paste"]) window.addEventListener(event, e => e.preventDefault(), true);
    });
    const errors = [];
    const requests = [];
    page.setDefaultTimeout(5000);
    page.on("console", x => { if (x.type() === "error") errors.push(x.text()); });
    page.on("pageerror", x => errors.push(x.message));
    page.on("request", r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    const url = pathToFileURL(resolve(__dirname, "..", process.argv[2] || "index.html")).href;
    await page.goto(url);
    const text = q => page.locator(q).textContent();
    const click = q => page.locator(q).click();
    const counts = () => page.locator(".count b").allTextContents();
    const paste = async (a, b) => {
      await click("#import");
      await page.fill("#draftA", a);
      await page.fill("#draftB", b);
      await click("#compare");
    };
    const save = async (which, all = false) => {
      if (!await page.isVisible("#download")) await click("#save");
      if (all) await click("#every");
      await page.waitForSelector("#download[open]");
      const [result] = await Promise.all([page.waitForEvent("download"), click("#" + which)]);
      assert.equal(result.suggestedFilename(), "rowshift-changes." + which);
      const contents = await readFile(await result.path(), "utf8");
      await result.delete();
      return contents;
    };

    assert.deepEqual(await counts(), ["5", "3", "2", "6", "0"]);
    assert.equal(await text("#selectedTitle"), "LS-102");
    assert.deepEqual(await page.locator(".field-row .new").allTextContents(), ["58.00", "0", "Sold out"]);
    await click(".show-all");
    assert.equal(await page.locator(".field-row").count(), 6);
    await click("#nextPage");
    assert.equal(await text("#range"), "9–10 / 10");
    await click("#prevPage");
    await page.keyboard.press("ArrowDown");
    assert.equal(await text("#selectedTitle"), "CO-218");
    await page.keyboard.press("/");
    await page.keyboard.type("Acorn");
    assert.equal(await text("#range"), "1–1 / 1");
    assert.equal(parse(await save("csv")).rows.length, 1);
    assert.equal(JSON.parse(await save("json", true)).changes.length, 10);
    await page.fill("#search", "no-matching-row-49218");
    await click("#save");
    assert.ok(await page.isDisabled("#visible"));
    assert.equal(await page.isChecked("#every"), false);
    assert.ok(await page.isDisabled("#json") && await page.isDisabled("#csv"));
    assert.match(await text("#scopeInfo"), /No changes match/);
    const all = JSON.parse(await save("json", true));
    assert.equal(all.changes.length, 10);
    await click("#save");
    assert.equal(await page.isChecked("#every"), false);
    await page.keyboard.press("Escape");
    await page.fill("#search", "");
    await page.selectOption("#filter", "same");
    await click("#save");
    assert.ok(await page.isDisabled("#csv") && await page.isDisabled("#json"));
    await page.keyboard.press("Escape");
    await click("#reverse");
    assert.deepEqual(await counts(), ["5", "2", "3", "6", "0"]);
    console.log("Passed · stock edits, pagination, keyboard navigation, filtered and full downloads, reversal");

    await page.selectOption("#demo", "region");
    assert.equal(await text("#keyValue"), "SKU + Store");
    await click("#keyButton");
    await page.locator('#choices input[value="Store"]').uncheck();
    await click("#apply");
    assert.equal(await text("#keyValue"), "SKU");
    assert.ok(await page.isVisible("#diagnosis"));
    await click("#keyButton");
    await page.locator(".suggestion").first().click();
    await click("#apply");
    assert.deepEqual(await counts(), ["2", "1", "1", "1", "0"]);
    await page.selectOption("#demo", "conflict");
    await page.fill("#search", "A-10");
    await click("#save");
    assert.match(await text("#issueInfo"), /4.*JSON/);
    const subset = JSON.parse(await save("json"));
    assert.equal(subset.changes.length, 1);
    assert.equal(subset.totalChanges, 2);
    assert.equal(subset.complete, false);
    assert.equal(subset.excluded, 4);
    assert.deepEqual(subset.issues, [
      { reason: "duplicate", beforeLines: [3, 4], afterLines: [2] },
      { reason: "missing", beforeLines: [5], afterLines: [] }
    ]);
    assert.doesNotMatch(JSON.stringify(subset), /B-20|D-40/);
    await page.fill("#search", "");
    await click("#checkIssues");
    assert.match(await text("#warnings"), /4 input rows/);
    assert.equal(await page.locator(".conflict-row").count(), 3);
    await click("#nextRow");
    assert.equal(await text("#context"), "Missing key");
    await click("#lang");
    assert.equal(await text("#title"), "缺失或重复的键");
    await click("#checkIssues");
    await click("#save");
    assert.match(await text("#scopeInfo"), /当前筛选/);
    assert.match(await text("#issueInfo"), /4.*JSON/);
    assert.ok(await page.isDisabled("#csv") && await page.isDisabled("#json"));
    await page.keyboard.press("Escape");
    await click("#lang");
    console.log("Passed · composite key preview and correction, conflict drill-down, both languages");

    await paste("id,a\n1", "id,a\n1,a");
    assert.match(await text("#problems"), /Line 2.*field count/);
    await page.fill("#draftA", "id,price\n0001,01");
    await page.fill("#draftB", "other,name\n0001,Foo");
    await click("#compare");
    assert.match(await text("#problems"), /No matching headers/);
    await page.fill("#draftA", "id,value,old\n0001,abc ,a\n0002,abc,b");
    await page.fill("#draftB", "value\tid\textra\n=1+1\t0001\tz\nabc\t0002\tx");
    await click("#compare");
    assert.equal(await text("#selectedTitle"), "0001");
    assert.match(await text("#schemaTitle"), /\+1.*−1/);
    await click("#spaces");
    assert.equal(await text(".field-row .old"), "abc·");
    await click("#lang");
    assert.equal(await text("#selectedTitle"), "0001");
    await click("#lang");
    const csv = parse(await save("csv"));
    assert.equal(csv.rows[0].values[csv.index.get("after:value")], "'=1+1");
    const json = JSON.parse(await save("json"));
    assert.deepEqual(json.changes[0].fields, [{ name: "value", before: "abc ", after: "=1+1" }]);
    await click("#before");
    await page.setInputFiles("#sources input[type=file] >> nth=0", {
      name: "before.tsv", mimeType: "text/plain", buffer: Buffer.from('id\tvalue\n0001\t"Line 1\r\nLine 2"')
    });
    await page.waitForFunction(() => document.querySelector(".filename").textContent === "before.tsv");
    await click("#compare");
    assert.equal(JSON.parse(await save("json")).changes[0].fields[0].before, "Line 1\r\nLine 2");
    console.log("Passed · paste, file input, malformed tables, schema differences, whitespace and exact JSON");

    await page.evaluate(() => {
      const dt = new DataTransfer();
      for (const [name, value] of [["a.csv", "old"], ["b.csv", "<b>literal</b>"]]) {
        dt.items.add(new File(["id,name\n1," + value], name, {type:"text/csv"}));
      }
      document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => document.querySelector(".filename")?.textContent === "a.csv");
    await click("#compare");
    assert.equal(await text(".field-row .new"), "<b>literal</b>");
    assert.equal(await page.locator(".field-row .new b").count(), 0);
    await page.selectOption("#demo", "catalog");
    await page.selectOption("#demo", "localData");
    assert.equal(await text("#fileB"), "b.csv");

    for (const width of [320, 390, 630, 768, 810, 940, 1080, 1280, 1440]) {
      await page.setViewportSize({ width, height: 860 });
      for (const name of ["catalog", "region", "conflict", "localData"]) {
        await page.selectOption("#demo", name);
        const over = await page.evaluate(() => {
          return ["html", "header", ".inputs", "#counts", ".data-row", ".field-row", ".panel", ".tools", ".summary-head"]
            .filter(q => [...document.querySelectorAll(q)].some(n => n.scrollWidth > n.clientWidth + 1));
        });
        assert.deepEqual(over, [], "Unexpected overflow at " + width + " " + name + " " + over.join(", "));
      }
      if (width === 320) {
        await click(".data-row");
        assert.equal(await page.evaluate(() => document.activeElement.id), "detail");
        await click("#back");
        assert.equal(await page.evaluate(() => document.activeElement.className), "data-row");
      }
    }
    const a = "ID,Product,Qty\n1,Tea,4\n2,Coffee,5\n3,Water,6";
    const b = "ID,Product,Qty\n1,Water,6\n2,Tea,4\n3,Coffee,5";
    await paste(a, b);
    assert.equal(await text("#keyValue"), "ID");
    await click("#keyButton");
    await page.uncheck('#choices input[value="ID"]');
    await page.check('#choices input[value="Product"]');
    await click("#apply");
    const manual = JSON.parse(await save("json"));
    assert.deepEqual(manual.changes[0].fields, [{ name: "ID", before: "1", after: "2" }]);
    await click("#after");
    await click("#compare");
    assert.equal(await text("#keyValue"), "Product");
    assert.deepEqual(JSON.parse(await save("json")), manual);
    await click("#keyButton");
    await page.check('#choices input[value="Qty"]');
    await click("#apply");
    await click("#import");
    await page.fill("#draftA", "Qty,ID,Product\n4,1,Tea\n5,2,Coffee\n6,3,Water");
    await click("#compare");
    assert.deepEqual(JSON.parse(await save("json")).keys, ["Product", "Qty"]);

    await click("#after");
    const renamed = b.replace("Product", "Item");
    await page.fill("#draftB", renamed);
    await click("#compare");
    assert.ok(await page.isVisible("#keyDialog"));
    assert.match(await text("#keyDialog"), /Product/);
    assert.ok(await page.isDisabled("#apply"));
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("#draftB"), renamed);
    await page.keyboard.press("Escape");
    assert.equal(await text("#keyValue"), "Product + Qty");
    await paste(a, renamed);
    await page.check('#choices input[value="ID"]');
    await click("#apply");
    assert.equal(await text("#keyValue"), "ID");
    assert.equal(await page.isVisible("#editor"), false);
    await click("#import");
    await click("#clear");
    await page.fill("#draftA", "sku,cost\nA,1");
    await page.fill("#draftB", "sku,cost\nA,2");
    await click("#compare");
    assert.equal(await text("#keyValue"), "sku");
    console.log("Passed · stable manual keys and exports, replacement, cancellation and clear");

    await page.selectOption("#demo", "catalog");
    await paste("id,n\nA,1\nA,2\nB,3", "id,n\nA,8\nA,2\nB,3");
    await click("#keyButton");
    await page.uncheck('#choices input[value="n"]');
    await page.check('#choices input[value="id"]');
    await click("#apply");
    assert.equal(await text("#keyValue"), "id");
    await click("#save");
    assert.ok(await page.isHidden("#every"));
    assert.ok(await page.isDisabled("#csv") && await page.isEnabled("#json"));
    const partial = JSON.parse(await save("json"));
    assert.equal(partial.complete, false);
    assert.equal(partial.excluded, 4);
    assert.deepEqual(partial.changes, []);
    await page.selectOption("#demo", "catalog");
    await click("#save");
    assert.ok(await page.isHidden("#issueInfo"));
    assert.ok(await page.isEnabled("#csv") && await page.isChecked("#visible"));
    await page.keyboard.press("Escape");
    console.log("Passed · explicit scope after empty filters, private issue details and JSON without resolved changes");

    for (const [query, expected] of [["zh", "zh-CN"], ["en", "en"], ["other", "en"]]) {
      await page.goto(url + "?lang=" + query);
      assert.equal(await page.locator("html").getAttribute("lang"), expected);
      await click("#lang");
      assert.notEqual(await page.locator("html").getAttribute("lang"), expected);
    }
    // Each link must work in a fresh document, independent of the browser
    // language, the query language and any previously selected demo.
    const hash = value => page.evaluate(fragment => new Promise(done => {
      if (location.hash === fragment) return done();
      window.addEventListener("hashchange", () => done(), { once: true });
      location.hash = fragment;
    }), value);
    let reference;
    for (const lang of ["en", "zh"]) {
      for (const [name, expected] of [
        ["orders-id", ["0", "0", "0", "4", "2"]],
        ["orders-line", ["2", "1", "1", "5", "0"]],
        ["orders-reordered", ["0", "0", "0", "8", "0"]]
      ]) {
        await page.goto("about:blank");
        await page.goto(url + "?lang=" + (lang === "en" ? "zh" : "en") + "#" + lang + "/" + name);
        assert.equal(await page.getAttribute("html", "lang"), lang === "zh" ? "zh-CN" : "en");
        assert.equal(await page.inputValue("#demo"), name);
        assert.match(await text("#title"), lang === "zh" ? /订单/ : /Orders/);
        assert.equal(await text("#keyValue"), name === "orders-id" ? "OrderID" : "OrderID + Line");
        assert.equal(await text("#fileA"), "before.csv");
        assert.equal(await text("#fileB"), name === "orders-reordered" ? "reordered.csv" : "after.csv");
        assert.deepEqual(await counts(), expected);
        if (name === "orders-id") {
          assert.match(await text("#warnings"), /8/);
          const partial = JSON.parse(await save("json"));
          assert.equal(partial.complete, false);
          assert.equal(partial.excluded, 8);
          assert.deepEqual(partial.changes, []);
        } else if (name === "orders-line") {
          const body = await save("json");
          reference ??= body;
          assert.equal(body, reference);
          const full = JSON.parse(body);
          assert.deepEqual(full.keys, ["OrderID", "Line"]);
          assert.equal(full.changes.length, 4);
          assert.equal(full.complete, true);
          assert.equal(full.excluded, 0);
        } else {
          assert.ok(await page.isDisabled("#save"));
          assert.ok(await page.isHidden("#diagnosis"));
        }
        for (const width of [320, 390, 800, 1440]) {
          await page.setViewportSize({ width, height: 860 });
          const overflow = await page.evaluate(() =>
            ["html", ".summary-head", "#orderGuide", "#counts", ".inputs", ".data-row", ".field-row"]
              .filter(q => [...document.querySelectorAll(q)].some(n => n.scrollWidth > n.clientWidth + 1)));
          assert.deepEqual(overflow, [], lang + " " + name + " at " + width);
        }
      }
    }
    await click("#orderNext");
    assert.equal(new URL(page.url()).hash, "#zh/orders-id");
    await click("#orderNext");
    assert.equal(new URL(page.url()).hash, "#zh/orders-line");
    await click("#lang");
    assert.equal(new URL(page.url()).hash, "#en/orders-line");
    await click("#reverse");
    assert.equal(await text("#fileA"), "after.csv");
    assert.equal(new URL(page.url()).hash, "");
    await click("#lang");
    assert.equal(await text("#fileA"), "after.csv");
    await click("#orderNext");
    assert.equal(await text("#fileA"), "before.csv");
    await click("#backCatalog");
    assert.equal(await text("#title"), "商品清单");
    assert.equal(new URL(page.url()).hash, "");
    assert.ok(await page.isHidden("#orderGuide"));
    await page.selectOption("#demo", "orders-id");
    await click("#keyButton");
    await page.check('#choices input[value="Line"]');
    await click("#apply");
    assert.equal(new URL(page.url()).hash, "#zh/orders-line");
    assert.deepEqual(await counts(), ["2", "1", "1", "5", "0"]);
    for (const invalid of ["#zh/orders-id?file=private", "#en/orders-line&url=https://example.invalid",
      "#en/orders%2Did", "#orders-line", "#zh/orders-line/"]) {
      await hash(invalid);
      assert.equal(await page.inputValue("#demo"), "catalog");
      assert.ok(await page.isHidden("#orderGuide"));
      assert.doesNotMatch(await text("body"), /example\.invalid|file=private/);
    }
    console.log("Passed · bilingual packing list links, CSV stats, exact exports, reordering and catalog fallback");

    await hash("#en/orders-id");
    await click("#before");
    const privateDraft = "OrderID,Line,Note\n1234,01,private draft";
    await page.fill("#draftA", privateDraft);
    await hash("#zh/orders-reordered");
    assert.equal(await page.inputValue("#draftA"), privateDraft);
    assert.equal(await page.getAttribute("html", "lang"), "en");
    await page.keyboard.press("Escape");
    assert.equal(await page.inputValue("#demo"), "orders-id");
    await hash("#zh/orders-line");
    assert.equal(await page.inputValue("#demo"), "orders-line");
    await paste("ID,Name\n1,private old", "ID,Name\n1,private new");
    await page.fill("#search", "private");
    await hash("#en/orders-id");
    assert.equal(await page.inputValue("#demo"), "localData");
    await click("#lang");
    assert.equal(await page.inputValue("#search"), "private");
    assert.equal(await text(".field-row .new"), "private new");
    assert.doesNotMatch(page.url(), /private/);
    await page.selectOption("#demo", "orders-reordered");
    await page.selectOption("#demo", "localData");
    assert.equal(await text(".field-row .old"), "private old");
    console.log("Passed · fragment and language changes preserve drafts, imported files and current filters");
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log("Passed · two-file drop, text-only display, mobile focus, nine widths, zero external requests");
  } finally {
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
