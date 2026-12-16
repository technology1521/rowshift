(function (root) {
  "use strict";

  // All data is fictional. The second snapshot deliberately reorders keys and columns.
  const inventory = [
    ["LS-102", "Acorn desk lamp", "橡果台灯", "Lighting", "灯具", "64.00", "24", "Live", "在售"],
    ["CO-218", "Dune coffee mug", "沙丘咖啡杯", "Tableware", "餐具", "18.00", "150", "Live", "在售"],
    ["ST-440", "Arc stool", "弧形矮凳", "Furniture", "家具", "120.00", "8", "Live", "在售"],
    ["TX-508", "Cove linen throw", "海湾亚麻毯", "Textiles", "纺织品", "52.00", "15", "Live", "在售"],
    ["FR-322", "Field oak bench", "原野橡木长凳", "Furniture", "家具", "248.00", "4", "Live", "在售"],
    ["CO-119", "Pond bowl", "池塘瓷碗", "Tableware", "餐具", "26.00", "56", "Live", "在售"],
    ["TX-431", "Grid towel", "方格毛巾", "Textiles", "纺织品", "16.00", "62", "Live", "在售"],
    ["LS-319", "Kite pendant", "风筝吊灯", "Lighting", "灯具", "118.00", "9", "Live", "在售"],
    ["ST-403", "Slope chair", "斜背椅", "Furniture", "家具", "218.00", "7", "Live", "在售"],
    ["CO-765", "Wisp glass", "微风玻璃杯", "Tableware", "餐具", "14.00", "75", "Live", "在售"],
    ["LS-510", "Loop sconce", "环形壁灯", "Lighting", "灯具", "75.00", "13", "Live", "在售"],
    ["FR-882", "Fold side table", "折叠边几", "Furniture", "家具", "192.00", "11", "Live", "在售"],
    ["TX-134", "Meadow cushion", "草地靠垫", "Textiles", "纺织品", "38.00", "19", "Live", "在售"],
    ["CO-301", "Drift water jug", "漂流壶", "Tableware", "餐具", "42.00", "60", "Live", "在售"],
    ["LS-612", "Shell night light", "贝壳夜灯", "Lighting", "灯具", "32.00", "44", "Live", "在售"],
    ["FR-404", "Reed bookcase", "芦苇书架", "Furniture", "家具", "384.00", "6", "Live", "在售"]
  ];
  function demo(type, lang) {
    const zh = lang === "zh";
    if (type === "region") {
      const header = zh ? "SKU\t门店\t库存" : "SKU\tStore\tStock";
      const flat = a => [header, ...a.map(r => r.join("\t"))].join("\n");
      return [
        flat([["A-10", "NY", "12"], ["A-10", "LA", "9"], ["B-20", "LA", "50"], ["B-20", "NY", "12"]]),
        flat([["B-20", "NY", "50"], ["A-10", "LA", "9"], ["A-10", "NY", "14"], ["C-30", "LA", "9"]])
      ];
    }
    if (type === "conflict") {
      const header = zh ? "SKU,库存\n" : "SKU,Stock\n";
      return [header + "A-10,6\nB-20,12\nB-20,12\n,4\nC-30,6", header + "B-20,12\nA-10,8\nC-30,6\nD-40,8"];
    }
    const rows = inventory.map(r => [r[0], r[zh ? 2 : 1], r[zh ? 4 : 3], r[5], r[6], r[zh ? 8 : 7]]);
    const headers = zh ? ["SKU", "商品", "品类", "单价", "库存", "状态"] :
      ["SKU", "Product", "Category", "Price", "Stock", "Status"];
    const first = [headers, ...rows.slice(0, 13)].map(row => row.join(",")).join("\n");
    rows[0].splice(3, 3, "58.00", "0", zh ? "售罄" : "Sold out");
    rows[1][4] = "190";
    rows[2][3] = "135.00";
    rows[3][4] = "32";
    rows[4][3] = "235.00";
    rows[4][4] = "6";
    const second = [headers, ...[7, 5, 0, 13, 10, 8, 1, 2, 4, 3, 6, 14, 9, 15].map(i => rows[i])]
      .map(row => [1, 0, 2, 4, 3, 5].map(i => row[i]).join(",")).join("\n");
    return [first, second];
  }

  if (typeof module === "object" && module.exports) module.exports = demo;
  else root.rowshiftDemo = demo;
})(globalThis);
