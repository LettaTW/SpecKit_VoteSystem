# 合約：`POST /api/import`（`src/features/import.js`）

依 `docs/interfaces.md` 第 8 節。

```js
module.exports = createImportModule();             // 預設使用 createSheetsClient()
module.exports.createImportModule = createImportModule;   // createImportModule({ sheets })
```

模組只實作 `registerRoutes(app, ctx)`；不註冊 Socket.IO 事件、不實作 `emitState`（題號清單由 001 的 `phase` 推送）。

## 請求與回應

- Request：`Content-Type: application/json`，`{ "url": string }`
- 200：`{ "ok": true, "data": { "questionNumbers": number[] } }`
- 失敗：`{ "ok": false, "error": { "code", "message" } }`

| 情況 | code | HTTP |
|---|---|---|
| 非 JSON、解析失敗、`url` 缺少／非字串／只有空白 | `INVALID_INPUT` | 400 |
| `INVALID_URL`、`HEADER_NOT_FOUND`、`NO_QUESTIONS`、`DUPLICATE_QUESTION`、題號 `INVALID_INPUT` | 同左 | 400 |
| 階段不允許（呼叫 Google 前或套用時） | `INVALID_PHASE` | 409 |
| `SHEET_NOT_FOUND`、`SHEET_PERMISSION`、`SHEETS_AUTH`、`SHEETS_API_ERROR` | 同左 | 502 |
| 非預期例外 | `INTERNAL_ERROR` | 500 |

## 處理順序

1. 驗證 `url`。
2. `ctx.activity.checkCanImport()`。
3. `await sheets.importSheet(url)`。
4. `ctx.activity.importSheet(data)`（再次檢查階段）。步驟 4 與 3 的結果之間不得有其他 `await`。
5. 先回應呼叫者，再 `ctx.publishAll()`。

失敗時不呼叫 `publishAll()`。回應與推送都不含 `sheet`、`answerCell`、網址（FR-018）。
log 依 research R8。沒有身分檢查（interfaces 第 8 節）。

## 必測案例（`test/import.test.js`）

以 `createServer({ modules: [roles, createImportModule({ sheets })] })` 在隨機 port 啟動，用內建 `fetch` 呼叫。

| 類型 | 案例 | 預期 |
|---|---|---|
| 正常 | 匯入成功 | 200、階段 `READY`、`publishAll` 一次 |
| 正常 | `READY` 重新匯入、組數已設定 | 題目取代、組數保留 |
| 邊界 | 兩次匯入，後送出的先完成 | 最後完成者為準 |
| 邊界 | 讀取途中 `start()` | 409，題目不變 |
| 邊界 | 一次成功後另一次失敗 | 成功結果保留 |
| 錯誤 | 空 body、壞 JSON、`url` 非字串 | 400 `INVALID_INPUT`，client 未被呼叫 |
| 錯誤 | `ANSWERING`、`ENDED` | 409，client 未被呼叫 |
| 錯誤 | client 回各類錯誤、client throw | 對應狀態碼，狀態不變 |
