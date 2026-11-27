# 合約：`src/sheets/client.js`

依 `docs/interfaces.md` 6.2、design D4。

```js
const { createSheetsClient } = require('./sheets/client');
const sheets = createSheetsClient();                          // 正式使用
const fake = createSheetsClient({ api, timeoutMs: 50 });      // 測試
```

| 參數 | 說明 |
|---|---|
| `api` | 選填。具有 `spreadsheets.get`、`spreadsheets.values.get` 的物件（回傳 `{ data }`）。提供時略過金鑰檢查與認證 |
| `timeoutMs` | 選填，預設 `30000` |

建立 client 不讀金鑰、不載入 `googleapis`、不連線。

## `importSheet(url)` → `Promise<Result<ImportData>>`

永不 reject。步驟：

1. `parseSheetUrl(url)`；失敗直接回傳，不呼叫 API。
2. 未注入 `api` 時檢查金鑰檔並認證（research R3）。
3. `spreadsheets.get({ spreadsheetId, fields: 'sheets(properties(sheetId,title),merges)' }, { signal })`。
4. 依 `gid` 找分頁；`gid === null` 取第一個；找不到 → `SHEET_NOT_FOUND`（分頁訊息）。
5. `spreadsheets.values.get({ spreadsheetId, range: <加引號的名稱>, valueRenderOption: 'FORMATTED_VALUE' }, { signal })`。
6. `locateQuestions(data.values || [])`。
7. 回傳 `ok { sheet: { spreadsheetId, sheetId, sheetTitle }, questions }`。

步驟 2 包含載入 Sheets 模組（只載入 `googleapis/build/src/apis/sheets`），不計入時限；認證取得權杖與步驟 3–6 受同一個總時限約束。只呼叫讀取方法（FR-005）。錯誤分類見 research R4。

## 必測案例（`test/import.test.js`，假 API）

| 類型 | 案例 | 預期 |
|---|---|---|
| 正常 | 無 gid | 讀第一個分頁，回傳 ImportData |
| 正常 | 指定 gid | 讀該分頁；`range` 為加引號名稱 |
| 邊界 | 名稱含 `'` | `range` 中寫成 `''` |
| 邊界 | `values` 缺省 | `HEADER_NOT_FOUND` |
| 錯誤 | 網址錯誤 | `INVALID_URL`，API 未被呼叫 |
| 錯誤 | gid 不存在 | `SHEET_NOT_FOUND` |
| 錯誤 | 400／401／403／404／429／500／網路錯誤／`invalid_grant`／`ERR_OSSL` | 對應代碼 |
| 錯誤 | API 不回應（短 `timeoutMs`） | `SHEETS_API_ERROR` 逾時訊息；`signal` 已中止 |
| 錯誤 | 未注入 api 且環境變數未設定、檔案不存在、非 JSON、缺欄位 | `SHEETS_AUTH`，訊息不含路徑 |
| 安全 | API 錯誤訊息內含假的敏感字串 | 回傳訊息不含該字串 |

金鑰測試只使用測試中臨時產生的假內容，不放任何真實金鑰。
