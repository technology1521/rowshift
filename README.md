# Rowshift

**[Try the live demo](https://technology1521.github.io/rowshift/)** · [Download one offline HTML file](https://github.com/technology1521/rowshift/releases/latest/download/rowshift.html) · [简体中文](README.zh-CN.md) · [MIT](LICENSE)

Find the edits between two CSV or TSV exports, even when someone sorted the rows or moved the columns. Rowshift matches records by key and shows the old and new values side by side.

![Rowshift comparing an inventory catalog. SKU LS-102 dropped from 64 to 58 and sold out.](docs/preview.png)

Open the demo and select **LS-102**. An item on line 2 moved to line 4. Its price, stock and status changed. The report finds **5 edited rows, 3 additions and 2 removals** across the catalog. Try **Stock by store** to see how matching on both SKU and Store distinguishes two shops selling the same product.

## Compare your own exports

1. Choose **Compare files**. Drop two files together or paste a header and its rows from each spreadsheet. Confirm the before and after order. The swap button reverses the comparison.
2. Check **Match by**. A key should identify one record in each table. Select additional columns for a composite key. The preview counts matching pairs and rows excluded by missing or duplicate keys.
3. Click a status count to filter. Search keys, values on either side or edited column names. Select a row for source lines and full values. **Show whitespace** makes spaces, tabs and line breaks visible. Use the arrow keys to browse rows and `/` to search.
4. Choose **Export changes** to save all changed records or just those matching the filter across every page. Exports exclude unchanged and unresolved rows.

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

## Local use and limits

Open the downloaded HTML file directly, or extract the [source ZIP](https://github.com/technology1521/rowshift/archive/refs/heads/main.zip) and open `index.html` with its neighboring files. The app has no runtime dependencies, uploads, analytics, remote fonts or persistent storage. It runs in a modern browser with JavaScript enabled.

Use UTF-8 files with a header and consistent field counts. Comma, tab and semicolon delimiters are detected from the header and can be set manually. Quoted multiline fields and doubled quotes are supported. Blank physical records are skipped. Each table can contain up to 4 MiB, 50,000 data rows, 256 columns and 500,000 cells including headers. Export Excel workbooks as CSV or paste cells directly. Pasting into the editor can normalize line endings. Use file input to preserve embedded CRLFs.

Run the parser and matching tests with Node.js 20 or newer.

```sh
node --test tests/diff.test.cjs
```

For the optional offline browser checks, use Chrome and Playwright. You may pass a path to a standalone HTML build as the last argument.

```sh
npm install --no-save --package-lock=false playwright
node tests/browser.cjs
```

A small fictional before/after pair, the expected key and the observed result make a helpful issue report. Please leave customer data out of bug reports.
