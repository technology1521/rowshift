# Rowshift

**[Try the live demo](https://technology1521.github.io/rowshift/?lang=en)** · [Download one offline HTML file](https://github.com/technology1521/rowshift/releases/latest/download/rowshift.html) · [简体中文](README.zh-CN.md) · [MIT](LICENSE)

Find the edits between two CSV or TSV exports, even when someone sorted the rows or moved the columns. Rowshift matches records by key and shows the old and new values side by side.

![Rowshift comparing an inventory catalog. SKU LS-102 dropped from 64 to 58 and sold out.](docs/preview.png)

Open the demo and select **LS-102**. An item on line 2 moved to line 4. Its price, stock and status changed. The report finds **5 edited rows, 3 additions and 2 removals** across the catalog. Try **Stock by store** to see how matching on both SKU and Store distinguishes two shops selling the same product.

[Compare one SKU across two stores](https://technology1521.github.io/notes/compare-csv-by-key/) · [中文案例](https://technology1521.github.io/zh/notes/compare-csv-by-key/)

### Two packing lists total 27 units. What changed?

Open the same eight fictional order lines three ways. Each link loads both CSVs and sets the matching columns.

1. [Order ID only](https://technology1521.github.io/rowshift/#en/orders-id) shows no resolved changes. Two orders have multiple lines, so **8 input rows were excluded**. The comparison is incomplete.
2. [Order ID + line](https://technology1521.github.io/rowshift/#en/orders-line) reveals **4 changes**. Tea and label quantities changed. Silver clips replaced black clips.
3. [Reordered rows and columns](https://technology1521.github.io/rowshift/#en/orders-reordered) uses the original values in a different order. All **8 pairs match** with no exclusions or changes.

Use **Demo** to switch examples or **Back to catalog** to return. Offline, append `#en/orders-id`, `#en/orders-line` or `#en/orders-reordered` to the address of `rowshift.html` or `index.html`. Replace `en` with `zh` for Chinese. The links select built-in data only. A fragment change in the same tab leaves imported tables and open dialogs in place. Open the link in another tab to keep working on your own files.

[Download the original CSVs and check the results](https://technology1521.github.io/notes/csv-order-lines/).

## Compare inventory from the terminal

With Node.js 20 or later, extract the [source ZIP](https://github.com/technology1521/rowshift/archive/refs/heads/main.zip) and run the following command from its root. No npm packages are required. The standalone HTML contains the browser version.

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store
```

These [before](examples/before.csv) and [after](examples/after.tsv) files describe two fictional stores. Only the East store sold out of the Acorn lamp. Its price fell from 64.00 to 58.00. The command finds **2 edited rows, 1 addition, 1 removal and 1 unchanged row**. Exit code `1` means it found differences.

For repeated checks, keep the keys fixed and replace the input paths. The summary prints counts, delimiters and column positions starting at 1. Neither summary format prints cell values or header names. Use a new output path for each detailed export. The files can contain private data.

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --summary-json
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --out inventory-changes.json
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --before-delimiter comma --after-delimiter tab --out inventory-changes.csv
```

Repeat `--key` for each exact header in a composite key. Omit it to use the web app’s suggested key. Each file defaults to automatic detection. Set `--delimiter` for both files or override one side with `--before-delimiter` or `--after-delimiter`. Choices are `auto`, `comma`, `tab` and `semicolon`.

| Exit code | What happened |
| --- | --- |
| 0 | No changes, including when only the row or column order changed. |
| 1 | Rows changed or columns were added or removed. |
| 2 | Invalid arguments, unreadable input, malformed tables or an export error. See stderr. |
| 3 | Missing or duplicate keys excluded rows. This takes priority over 1. JSON exports list the affected lines. |

Using just `--key SKU` excludes four lamp rows and returns `3`. Try it with the sample files.

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --summary-json --out review.json
```

Check `complete` before acting on the summary’s `changed` flag or an empty `changes` array. In `review.json`, `complete` is `false`, `excluded` is `4` and the first entry in `issues` points to the repeated SKU in both files.

```json
{ "reason": "duplicate", "beforeLines": [2, 3], "afterLines": [2, 4] }
```

Add `--key Store` and choose a new output path to resolve the duplicate. The new report has `complete: true`, `excluded: 0` and `issues: []`.

## Compare your own exports

Use `?lang=en` or `?lang=zh` in a link to open the page in English or Chinese. Other values and links without a language use the browser default. You can switch languages on the page.

1. Choose **Compare files**. Drop two files together or paste a header and its rows from each spreadsheet. Confirm the before and after order. The swap button reverses the comparison.
2. Check **Match by**. A key should identify one record in each table. Select additional columns for a composite key. The preview counts matching pairs and rows excluded by missing or duplicate keys.
3. Click a status count to filter. Search keys, values on either side or edited column names. Select a row for source lines and full values. **Show whitespace** makes spaces, tabs and line breaks visible. Use the arrow keys to browse rows and `/` to search.
4. Choose **Export changes**. **Current filter** includes matches across every page. When the filter matches no changes, both download buttons stay disabled until you select **All changes**. If the entire comparison has key issues and no resolved changes, **Save JSON** still gives you the affected lines.

When you edit and compare again, Rowshift keeps your chosen key, even if columns move. If a key column disappears, choose a replacement before comparing. Cancel to return to your drafts. Clear both inputs to start with a fresh suggestion. The CLI takes `--key` on each run.

For a tiny example, paste these before and after tables. Match on **SKU + Store** to see one edited row and one unchanged row.

```csv
SKU,Store,Stock
A-10,NY,12
A-10,LA,9
```

```csv
Store,SKU,Stock
LA,A-10,9
NY,A-10,14
```

## How to read the result

- Text comparisons preserve case, spaces and leading zeros. `0012` and `12` are different keys. Changing a key appears as a removal and an addition.
- Header names must match exactly. Added and removed columns are listed separately. Only changes in shared fields count as row edits.
- If either side repeats a key, the entire group on both sides is set aside. A blank or whitespace-only key component also excludes that row. **Key issues** counts groups and individual missing-key rows. Open an issue to inspect the original records and physical line numbers.
- The suggested key is a heuristic. It considers familiar ID names, uniqueness and overlap across tables. On large or wide tables it examines a limited set of single columns and pairs. You can choose any combination of shared columns.

**CSV** produces one row per changed key, with source lines and before/after columns. Values that look like formulas get a leading apostrophe, including negative numbers. Spreadsheet software may still infer dates or numbers on import. **JSON** preserves the original strings, uses `null` for missing values and only includes edited fields for modified rows. Both exports can contain private data.

In a **JSON file**, `keys`, `columns` and `changes` keep their original format. Filtering narrows only `changes`. Four fields describe the whole comparison.

- `complete` is true when no input rows were excluded for key issues.
- `excluded` counts affected rows across both files.
- `issues` lists `missing` or `duplicate` with one-based physical starting lines in `beforeLines` and `afterLines`. An absent side uses `[]`. Issue entries omit key values and cell contents.
- `totalChanges` counts resolved row edits, additions and removals before filtering. Compare it with `changes.length` to check whether a file contains all resolved changes. Check `columns` separately for added or removed headers.

CSV contains only resolved changes. For key issues, check the export dialog, command exit code or `--summary-json` before sharing a CSV.

## Local use and limits

Open the downloaded HTML file directly, or extract the [source ZIP](https://github.com/technology1521/rowshift/archive/refs/heads/main.zip) and open `index.html` with its neighboring files. The app has no runtime dependencies, uploads, analytics, remote fonts or persistent storage. It runs in a modern browser with JavaScript enabled.

Use UTF-8 files with a header and consistent field counts. Comma, tab and semicolon delimiters are detected from the header and can be set manually. Quoted multiline fields and doubled quotes are supported. Blank physical records are skipped. Each table can contain up to 4 MiB, 50,000 data rows, 256 columns and 500,000 cells including headers. Export Excel workbooks as CSV or paste cells directly. Pasting into the editor can normalize line endings. Use file input to preserve embedded CRLFs.

Run the parser, matching and command-line tests with Node.js 20 or newer.

```sh
node --test tests/diff.test.cjs tests/cli.test.cjs
```

For the optional offline browser checks, use Chrome and Playwright. You may pass a path to a standalone HTML build as the last argument.

```sh
npm install --no-save --package-lock=false playwright
node tests/browser.cjs
```

[Report a problem](https://github.com/technology1521/rowshift/issues/new) with two small, fictional tables. Include the match key, expected result and actual result. Leave out customer data.
