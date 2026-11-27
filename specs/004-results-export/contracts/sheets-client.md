# 合約：`exportAnswers(sheet, cells)`（`src/sheets/client.js`）

依 `docs/interfaces.md` 6.2、design D4。`createSheetsClient({ api, timeoutMs })` 同時回傳 `importSheet` 與 `exportAnswers`。
永不 reject。檢查順序與訊息見 [data-model.md](../data-model.md)。

## 步驟

1. `cells` 為空 → `ok { writtenCount: 0 }`。
2. 未注入 `api` 時檢查金鑰、載入 Sheets 模組（不計時）。
3. `spreadsheets.get({ spreadsheetId, fields: 'sheets(properties(sheetId,title),merges)' }, { signal })`。
4. 依 `sheet.sheetId` 找分頁，取目前名稱與 `merges`。
5. 每格 `resolveMergeTopLeft` → `toA1`；目標重複 → `INVALID_INPUT`。
6. `spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: 'RAW', data } }, { signal })`。
7. `ok { writtenCount: cells.length }`。

步驟 3–6 受 30 秒總時限約束。除步驟 6 外沒有任何寫入。錯誤分類同 002（research R4、R5），訊息用寫入版本。

## 必測案例（`test/export.test.js`，假 API）

| 類型 | 案例 | 預期 |
|---|---|---|
| 正常 | 合併填空格、非合併填空格 | 寫左上角／原格；一次呼叫；`RAW` |
| 正常 | 分頁改名 | 用目前名稱 |
| 正常 | 重複匯出 | 兩次參數相同 |
| 邊界 | `cells` 為空 | 寫入 0，API 完全未呼叫 |
| 邊界 | `=1+1`、`007`、`1/2`、引號、emoji | `values` 與原字串相同 |
| 邊界 | `sheetId` 0 且 API 省略 | 找得到 |
| 錯誤 | 分頁不存在、分頁清單缺漏 | 對應代碼，未寫入 |
| 錯誤 | 兩格換算到同一目標 | `INVALID_INPUT`，未寫入 |
| 錯誤 | 讀取或寫入回 400／401／403／404／429／500／網路／`invalid_grant`／`ERR_OSSL` | 對應代碼與寫入訊息；不含原始訊息 |
| 錯誤 | 讀取或寫入不回應 | 逾時訊息；`signal` 已中止；讀取逾時後不寫入 |
| 錯誤 | 金鑰不可用 | `SHEETS_AUTH` |
| 回歸 | 002 的 `test/import.test.js` | 全部通過，匯入訊息不變 |
