# 資料模型：結果檢視與匯出

本功能不新增狀態。資料由 003 的查詢方法提供（`specs/003-buzz-answering/data-model.md`），座標一律 0-based。

## 1. 實體

### QuestionResult（`getResults()` 的元素）

| 欄位 | 型別 | 規則 |
|---|---|---|
| `number` | `number` | 順序與匯入題目一致 |
| `winner` | `{ group, answer } \| null` | `null` 顯示「無人作答」 |

### ExportData（`getExportData()`）

| 欄位 | 型別 | 規則 |
|---|---|---|
| `sheet` | `{ spreadsheetId, sheetId, sheetTitle }` | 匯入時記錄；`sheetTitle` 匯出時以目前名稱取代 |
| `cells` | `Array<{ answerCell: { row, col }, answer: string }>` | 只含有勝者的題目；可為空 |

兩個方法在非 `ENDED` 時回傳 `null`。

### MergeRange（Sheets API）

`{ startRowIndex?, endRowIndex, startColumnIndex?, endColumnIndex }`，end 不含；缺少的 start 視為 0。

### WriteTarget（匯出時暫時產生）

`{ range: string, values: [[answer]] }`。一次匯出中 `range` 不得重複。

## 2. 匯出流程的檢查順序

1. `getExportData()` 非 `null`，否則 `INVALID_PHASE`。
2. `cells` 為空 → 成功，寫入 0。
3. 金鑰可用 → 否則 `SHEETS_AUTH`。
4. 分頁資訊格式正確，且找得到 `sheetId` → 否則 `SHEETS_API_ERROR`／`SHEET_NOT_FOUND`。
5. 換算所有目標且互不重複 → 否則 `INVALID_INPUT`。
6. 一次寫入。

步驟 1–5 失敗時沒有任何寫入。

## 3. 錯誤訊息

| code | message |
|---|---|
| `INVALID_PHASE` | 搶答尚未結束，結束後才能匯出。 |
| `INVALID_INPUT`（目標重複） | 有兩題以上的填空格位在同一個合併儲存格，無法分別寫入。請取消該合併後再匯出。 |
| `INVALID_INPUT`（請求） | 匯出請求格式不正確，請重新整理頁面後再試。 |
| `SHEET_NOT_FOUND`（試算表） | 找不到匯入時的試算表。請確認檔案仍存在。 |
| `SHEET_NOT_FOUND`（分頁） | 找不到匯入時的分頁，可能已被刪除。請從版本紀錄復原後再匯出。 |
| `SHEET_PERMISSION` | 沒有編輯權限。請把試算表以「編輯者」共用給服務帳號的電子郵件後再匯出。 |
| `SHEETS_AUTH` | 服務帳號金鑰未設定或無效。請依 README 設定 GOOGLE_APPLICATION_CREDENTIALS；若金鑰放在網路磁碟，請確認磁碟已連線後重試。 |
| `SHEETS_API_ERROR` | 寫入 Google Sheets 失敗。請確認填空格沒有被保護、網路正常，稍後再試。 |
| `SHEETS_API_ERROR`（逾時） | 寫入超過 30 秒沒有回應。答案可能已經寫入，請打開試算表確認後再重試。 |
| `INTERNAL_ERROR` | 系統發生錯誤，請稍後再試。 |
