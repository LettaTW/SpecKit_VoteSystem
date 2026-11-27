# 合約：`src/sheets/locator.js`

依 `docs/interfaces.md` 6.1。純函式：不做 I/O、不引用外部模組、不修改輸入、不 throw。

```js
module.exports = { HEADER_NUMBER, HEADER_ANSWER, quoteSheetTitle, parseSheetUrl, locateQuestions };
// HEADER_NUMBER = '題號'、HEADER_ANSWER = '作答'
```

004 之後在同一檔案加入 `toA1`、`resolveMergeTopLeft`。

## `quoteSheetTitle(title)`

回傳加單引號的工作表名稱，名稱中的 `'` 寫成 `''`。直接回傳字串，不包 `ok`。供 `client.js` 與 004 的 `toA1` 共用。

## `parseSheetUrl(url)`

| 輸入 | 結果 |
|---|---|
| `…/spreadsheets/d/abc-1_X/edit#gid=123` | `ok { spreadsheetId: 'abc-1_X', gid: 123 }` |
| `…/d/abc/edit?gid=5#gid=7` | `gid: 7`（`#` 優先） |
| `…/d/abc/edit?gid=5` | `gid: 5` |
| `…/d/abc/edit#gid=0` | `gid: 0` |
| `…/d/abc`、`…/d/abc/edit?usp=sharing` | `gid: null` |
| `…/spreadsheets/u/1/d/abc/edit` | `ok` |
| 前後有空白 | 去除後解析 |
| 非字串、空字串、其他網域、`http` 以外的協定、Google 文件網址、`/spreadsheets/d/` 後沒有 ID | `INVALID_URL` |

`http` 與 `https` 皆接受。

## `locateQuestions(grid)`

`ok { questions: [{ number, answerCell: { row, col } }] }`，規則見 [data-model.md](../data-model.md) 第 2 節。

必測案例（`test/locator.test.js`）：

| 類型 | 案例 | 預期 |
|---|---|---|
| 正常 | 單題範本版面：標題在索引列 3，題號欄 1、作答欄 6，題號在索引列 4、6…14 | 6 題，`answerCell` 為 `{4,6}`…`{14,6}` |
| 正常 | 版面移位：標題列與兩欄位置都不同，作答欄在題號欄左側 | 依標題定位正確 |
| 邊界 | 標題含半形、全形空白與換行 | 可定位 |
| 邊界 | `1.0`、`01`、前後空白 | 視為整數 |
| 邊界 | `1.`、`(1)`、`Q1`、全形數字、`1-1`、`1.5`、`-1`、文字 | 略過 |
| 邊界 | 題號 3、1、7 | 依列順序保留原號 |
| 邊界 | 兩列都像標題列 | 取第一列 |
| 邊界 | 列長度不一、含空列 | 不出錯 |
| 錯誤 | 空陣列、只有其中一個標題、兩標題不同列、「答案」 | `HEADER_NOT_FOUND` |
| 錯誤 | 題號欄沒有任何純數字 | `NO_QUESTIONS` |
| 錯誤 | `1` 與 `1.0` | `DUPLICATE_QUESTION` |
| 錯誤 | `0`、超大數字 | `INVALID_INPUT` |
| 錯誤 | `grid` 不是陣列 | `HEADER_NOT_FOUND` |
