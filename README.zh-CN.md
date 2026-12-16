# Rowshift

**[在线试用](https://technology1521.github.io/rowshift/?lang=zh)** · [下载离线单文件](https://github.com/technology1521/rowshift/releases/latest/download/rowshift.html) · [English](README.md) · [MIT 许可](LICENSE)

两份表格的行序、列序都变了，照样能找出商品调价、补货和下架记录。Rowshift 按键匹配 CSV 或 TSV，把每个字段的旧值和新值并排显示。

![商品清单对比，LS-102 降价并售罄](docs/preview-zh.png)

打开示例，查看 **LS-102**。商品从第 2 行移到了第 4 行，单价、库存和状态均有变化。整份清单共有 **5 条修改、3 条新增、2 条删除**。切换到 **分店库存**，可以看到用「SKU + 门店」区分两家店里的同一件商品。

[查看同款商品在两家店的库存变化](https://technology1521.github.io/zh/notes/compare-csv-by-key/) · [English walkthrough](https://technology1521.github.io/notes/compare-csv-by-key/)

### 两份清单都是 27 件，哪里变了？

用下面三个链接对照同一组虚构订单。每次打开都会自动载入两份 CSV，选好匹配键。

1. [只用订单号](https://technology1521.github.io/rowshift/#zh/orders-id) 看不到变更。两张订单各有多条明细，两份表合计**排除 8 行**，比对结果不完整。
2. [加上明细号](https://technology1521.github.io/rowshift/#zh/orders-line) 找出 **4 项变化**。茶样和标签的数量变了，黑夹被删除，银夹被新增。
3. [仅重排行列](https://technology1521.github.io/rowshift/#zh/orders-reordered) 保留原表的所有值，**8 对明细全部匹配**，没有排除行，也没有变化。

点 **示例** 切换场景，或点 **返回商品清单**。离线时，在浏览器地址栏的 `rowshift.html` 或 `index.html` 后加上 `#zh/orders-id`、`#zh/orders-line` 或 `#zh/orders-reordered` 即可。将 `zh` 换成 `en` 可打开英文版。链接只选择内置数据。在同一标签页更改地址片段时，已导入的表格和打开的对话框都会保留。正在处理自己的文件时，可在新标签页打开示例。

[下载三份原表，核对实测结果](https://technology1521.github.io/zh/notes/csv-order-lines/)。

## 在终端对比库存和价格

准备好 Node.js 20 或更新版本，解压 [源码 ZIP](https://github.com/technology1521/rowshift/archive/refs/heads/main.zip)，在解压后的项目根目录运行下面的命令。无需安装 npm 依赖。单文件 HTML 提供网页版。

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store
```

两份虚构的[旧表](examples/before.csv)和[新表](examples/after.tsv)记录了两家门店。只有东店的橡果台灯售罄，价格从 64.00 降到 58.00。整张表有 **2 条修改、1 条新增、1 条删除、1 条未变**。命令返回 `1`，表示发现差异。

以后每次核对都可以保留相同的匹配键，替换两个输入路径。普通摘要和 JSON 摘要只显示统计结果、分隔符和从 1 开始的列号，不输出表头或单元格原文。导出明细可能含私人数据，每次导出请使用新的文件名。

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --summary-json
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --out inventory-changes.json
node cli.cjs examples/before.csv examples/after.tsv --key SKU --key Store --before-delimiter comma --after-delimiter tab --out inventory-changes.csv
```

每个 `--key` 后面写一个完整列名，重复使用可组成组合键。省略时采用网页版的建议键。两份文件默认分别识别分隔符。用 `--delimiter` 统一指定，或用 `--before-delimiter` 和 `--after-delimiter` 单独指定。可选值为 `auto`、`comma`、`tab` 和 `semicolon`。

| 退出码 | 含义 |
| --- | --- |
| 0 | 没有变更。单纯调整行序或列序也返回 0。 |
| 1 | 有记录变更，或有列被新增、删除。 |
| 2 | 参数、文件读取、表格格式或导出出错。原因写入标准错误流。 |
| 3 | 键缺失或重复导致部分行被排除。此状态优先于 1，JSON 明细会列出受影响的行号。 |

用示例文件试一下。只传 `--key SKU` 时，两张表中共 4 条台灯记录会被排除，命令返回 `3`。

```sh
node cli.cjs examples/before.csv examples/after.tsv --key SKU --summary-json --out review.json
```

先检查 `complete`，再解读摘要中的 `changed` 或明细中的空数组 `changes`。打开 `review.json`，可以看到 `complete` 为 `false`，`excluded` 为 `4`。`issues` 的第一项指出了两张表中 SKU 重复的位置。

```json
{ "reason": "duplicate", "beforeLines": [2, 3], "afterLines": [2, 4] }
```

再加上 `--key Store`，换个文件名导出，就能区分两家门店。新报告中会显示 `complete: true`、`excluded: 0` 和 `issues: []`。

## 对比自己的表格

在链接末尾加上 `?lang=zh` 或 `?lang=en`，可指定首屏显示中文或英文。省略参数或使用其他值时跟随浏览器语言，打开后仍可手动切换。

1. 点击 **对比文件**，同时拖入两份文件，或分别粘贴带表头的内容。请核对变更前后的顺序，可以用交换按钮调整。
2. 查看 **匹配键**。选取在两张表中都能唯一确定一条记录的列，也可以勾选多列组成组合键。预览会显示可匹配的记录对数，以及因键值缺失或重复而排除的行数。
3. 点击状态数字进行筛选。可以搜索键值、前后两侧的值和发生变更的字段名。选中一行即可查看数据来源和完整值。**显示空白符** 会标出空格、制表符和换行。上下方向键切换记录，按 `/` 搜索。
4. 点击 **导出变更**。**当前筛选** 包含所有页中符合条件的变更。如果筛选范围内没有变更，需要主动选择 **全部变更** 才能下载。如果整次比对有键异常且没有可确定的变更，仍可点击 **保存 JSON** 获取异常行号。

编辑后重新对比时，网页会保留你手动选过的匹配键，即使列顺序发生变化。如果缺少其中一列，需要先重选匹配键。取消重选会回到草稿。点击清空按钮后再导入，网页会重新推荐匹配键。使用命令行时，每次运行都可通过 `--key` 指定匹配键。

试着粘贴下面两张小表，选择 **SKU + 门店**。会看到一条库存变更，另一条记录保持不变。

```csv
SKU,门店,库存
A-10,NY,12
A-10,LA,9
```

```csv
门店,SKU,库存
LA,A-10,9
NY,A-10,14
```

## 怎样理解结果

- 按文本精确比较，保留大小写、空格和前导零。`0012` 和 `12` 属于不同的键。修改键值会表现为删除旧记录并新增一条记录。
- 两张表的列名需要完全相同才能对应。新增列和删除列单独列出，只有共有字段的变化计入修改数。
- 任一侧有重复键时，两侧所有同键记录一起排除。组合键的任一部分为空或只有空白字符时，也会排除该行。**键异常** 按重复键组和独立缺键行计数。点开可以查看各行的原始内容与实际行号。
- 匹配键建议综合考虑常用编号列名、唯一性和两表之间的重合程度。较大或较宽的表只评估部分单列和双列组合。请按业务含义确认匹配键，也可以手动选择任意多个共有列。

**CSV** 每个变更键占一行，包含源行号和各列的前后值。看起来像公式的值前会加一个单引号，负数也适用。电子表格软件仍可能自动推断日期或数字。**JSON** 保留原始字符串，用 `null` 表示缺失的值，已修改记录只列出实际发生变化的字段。两种格式都可能包含私人数据。

**JSON 明细** 保留原有的 `keys`、`columns` 和 `changes` 结构。筛选只影响 `changes`。以下四个字段描述整次比对。

- `complete` 为 `true` 表示没有因键异常而排除的行。
- `excluded` 是两张表中被排除的总行数。
- `issues` 列出异常原因（`missing` 缺失或 `duplicate` 重复）。`beforeLines` 和 `afterLines` 分别记录变更前后的物理起始行号，从 1 开始计数。某一侧没有相应记录时用 `[]` 表示。异常明细不带键值和单元格内容。
- `totalChanges` 是筛选前可确定的修改、新增和删除记录总数。与 `changes.length` 对照可判断是否导出了全部可确定的变更。列的增删另见 `columns`。

CSV 只包含可确定的变更。分享 CSV 前，可通过导出弹窗、命令退出码或 `--summary-json` 检查键异常。

## 离线使用与限制

下载单个 HTML 后直接打开，或解压 [源码 ZIP](https://github.com/technology1521/rowshift/archive/refs/heads/main.zip)，保留同目录的文件并双击 `index.html`。应用仅在本地浏览器中运行，无需安装依赖，不上传表格，也不使用统计脚本、远程字体或持久存储。请使用支持 JavaScript 的现代浏览器。

文件使用 UTF-8 编码，首行为表头，各行列数一致。自动识别逗号、制表符和分号，也可手选。支持带引号的多行字段和双引号转义，跳过空行。每张表最多 4 MiB、50,000 行数据、256 列、500,000 个单元格（含表头）。Excel 工作簿可先导出为 CSV，或直接复制粘贴单元格。粘贴时浏览器可能统一换行符，如需保留字段内的 CRLF，请直接导入文件。

使用 Node.js 20 或更新版本运行核心和命令行测试。

```sh
node --test tests/diff.test.cjs tests/cli.test.cjs
```

可选的离线浏览器验收需要 Chrome 和 Playwright。可在最后附加打包后的 HTML 路径进行单文件验收。

```sh
npm install --no-save --package-lock=false playwright
node tests/browser.cjs
```

[反馈问题](https://github.com/technology1521/rowshift/issues/new)时，请使用两份简短的虚构样例，说明匹配键、预期行为和实际结果，避免提供客户数据。
