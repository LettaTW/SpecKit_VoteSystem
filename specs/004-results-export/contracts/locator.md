# 合約：`src/sheets/locator.js` 的 004 擴充

依 `docs/interfaces.md` 6.1。純函式，直接回傳值（不包 `ok`），不修改輸入。002 既有匯出不變。

## `toA1(sheetTitle, cell)` → `string`

| 輸入 | 結果 |
|---|---|
| `('工作表1', {row:4,col:6})` | `'工作表1'!G5` |
| `col` 0、25、26、51、52、701、702 | `A`、`Z`、`AA`、`AZ`、`BA`、`ZZ`、`AAA` |
| 名稱含 `'` | 寫成 `''` |
| 名稱像 `A1`、含空格或 `!` | 仍以單引號包住 |

## `resolveMergeTopLeft(cell, merges)` → `{ row, col }`

| 案例 | 結果 |
|---|---|
| 儲存格在合併範圍內任一位置 | 範圍左上角 |
| 在範圍外、緊鄰 end 邊界 | 原座標 |
| `merges` 缺省或空陣列 | 原座標 |
| 範圍缺少 `startRowIndex` 或 `startColumnIndex` | 缺少者視為 0 |
| 多個範圍 | 使用包含該格的那一個 |

回傳新物件。
