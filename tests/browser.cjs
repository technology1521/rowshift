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
    const errors = [];
    const requests = [];
    page.setDefaultTimeout(5000);
    page.on("console", x => { if (x.type() === "error") errors.push(x.text()); });
    page.on("pageerror", x => errors.push(x.message));
    page.on("request", r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await page.goto(pathToFileURL(resolve(__dirname, "..", process.argv[2] || "index.html")).href);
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
      await click("#save");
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
    await click("#checkIssues");
    assert.match(await text("#warnings"), /4 input rows/);
    assert.equal(await page.locator(".conflict-row").count(), 3);
    await click("#nextRow");
    assert.equal(await text("#context"), "Missing key");
    await click("#lang");
    assert.equal(await text("#title"), "缺失或重复的键");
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
