# 合約：`src/features/export.js`

依 `docs/interfaces.md` 5.1、7.2、8。

```js
module.exports = createExportModule();                    // 預設使用 createSheetsClient()
module.exports.createExportModule = createExportModule;   // createExportModule({ sheets })
```

## `emitState(socket, audience, ctx)`

`ctx.activity.getResults()` 非 `null` 時 `socket.emit('results', { results })`；否則不送任何東西。不依 audience 過濾（D5）。

## `POST /api/export`

- Request：`{}`（內容不使用）
- 200：`{ ok: true, data: { writtenCount } }`

| 情況 | code | HTTP |
|---|---|---|
| 壞 JSON | `INVALID_INPUT` | 400 |
| 非 `ENDED` | `INVALID_PHASE` | 409 |
| 寫入目標重複 | `INVALID_INPUT` | 400 |
| `SHEET_NOT_FOUND`、`SHEET_PERMISSION`、`SHEETS_AUTH`、`SHEETS_API_ERROR` | 同左 | 502 |
| 非預期例外 | `INTERNAL_ERROR` | 500 |

處理順序：`getExportData()` → 以 `getResults()` 在每個答案前加上 `第 N 組：`（research R10）→ `sheets.exportAnswers(sheet, cells)` → 回應。
兩者對不上時回 `INTERNAL_ERROR`，不呼叫 client。
不修改 `Activity`、不呼叫 `publish*`。回應不含試算表資訊與填空格位置。

## 必測案例（`test/export.test.js`）

| 類型 | 案例 | 預期 |
|---|---|---|
| 正常 | `ENDED` 匯出 | 200、client 收到只含勝者的 cells，答案為 `第 N 組：答案` |
| 邊界 | 前面題目無人作答、答案本身像組別註記、重複匯出 | 組別對到正確答案；不重複加註 |
| 錯誤 | 結果與匯出資料對不上 | 500，client 未呼叫 |
| 正常 | `ENDED` 時連線與結束當下 | 收到 `results`，且在 `phase` 之後 |
| 邊界 | 全部無人作答 | 200、`writtenCount: 0` |
| 邊界 | 失敗後重試 | 第二次成功；`getResults` 不變 |
| 邊界 | 無人作答題目 | `winner: null` |
| 邊界 | 後到答案 | 不在 `results` 與 `cells` |
| 錯誤 | 其他三個階段 | 409、client 未呼叫、沒有 `results` 事件 |
| 錯誤 | client 回各類錯誤、throw、壞 JSON | 對應狀態；log 只有代碼 |
