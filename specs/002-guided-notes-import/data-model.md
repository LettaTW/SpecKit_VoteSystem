# 資料模型：Guided Notes 匯入

座標一律 0-based `{ row, col }`。回傳格式依 `docs/interfaces.md` 第 3 節。

## 1. 實體

### ParsedUrl

| 欄位 | 型別 | 規則 |
|---|---|---|
| `spreadsheetId` | `string` | 非空，`[A-Za-z0-9_-]+` |
| `gid` | `number \| null` | 非負整數；`0` 是合法分頁識別 |

### Grid

`string[][]`，工作表顯示值，索引即座標。列長度可不同；缺少的格視為空字串。

### Question

| 欄位 | 型別 | 規則 |
|---|---|---|
| `number` | `number` | 1 以上的安全整數，同一次匯入不重複 |
| `answerCell` | `{ row, col }` | `row` 為題號所在列（大於標題列），`col` 為標題列「作答」所在欄 |

### SheetRef

| 欄位 | 型別 | 來源 |
|---|---|---|
| `spreadsheetId` | `string` | 網址 |
| `sheetId` | `number` | `spreadsheets.get` 的分頁屬性 |
| `sheetTitle` | `string` | 同上 |

### ImportData

`{ sheet: SheetRef, questions: Question[] }`，`questions` 至少一筆、依列由上到下。
即 `Activity.importSheet` 的輸入（001 會再驗證一次）。

## 2. 定位規則（`locateQuestions`）

1. 逐列由上往下。儲存格移除所有空白後，同一列同時有等於 `題號` 與 `作答` 的格 → 標題列；同列有多個相同標題時取最左欄。
2. 沒有標題列 → `HEADER_NOT_FOUND`。
3. 自標題列下一列掃描題號欄到最後一列。`trim` 後符合 `^\d+(\.0+)?$` 才算題目，其他略過。
4. 遇到小於 1 或超過安全整數的值 → `INVALID_INPUT`；遇到已出現過的值 → `DUPLICATE_QUESTION`。
5. 掃完沒有任何題目 → `NO_QUESTIONS`。

## 3. 狀態

本功能不新增狀態欄位。對 `Activity` 的唯一寫入是 `importSheet`（001 實作）：

| 匯入前階段 | 結果 |
|---|---|
| `NOT_IMPORTED` | 成功 → `READY` |
| `READY` | 成功 → `READY`（取代題目、清空 `submissions`、保留組數）；失敗 → 不變 |
| `ANSWERING`、`ENDED` | `INVALID_PHASE`，不呼叫 Google |

## 4. 錯誤訊息

訊息中的 `{n}`、`{row}` 為執行時填入的值；`{row}` 是工作表上看到的列號（索引加 1）。

| code | message |
|---|---|
| `INVALID_INPUT`（請求） | 請輸入 Google Sheets 網址後再匯入。 |
| `INVALID_INPUT`（題號） | 第 {row} 列的題號「{n}」無效，題號必須是 1 以上的整數。請修正講義後重新匯入。 |
| `INVALID_URL` | 這不是 Google Sheets 網址。請貼上 https://docs.google.com/spreadsheets/d/… 開頭的完整網址。 |
| `HEADER_NOT_FOUND` | 找不到同一列同時含「題號」與「作答」的標題列。請確認講義格式與所選分頁。 |
| `NO_QUESTIONS` | 標題列下方找不到任何題號。題號欄需填半形純數字（例如 1、2、3）。 |
| `DUPLICATE_QUESTION` | 題號 {n} 重複出現（第 {row} 列）。請修正講義後重新匯入。 |
| `SHEET_NOT_FOUND`（試算表） | 找不到這份試算表。請確認網址是否完整、檔案是否仍存在。 |
| `SHEET_NOT_FOUND`（分頁） | 找不到網址指定的分頁。請切到要匯入的分頁後重新複製網址。 |
| `SHEET_PERMISSION` | 沒有讀取權限。請把試算表共用給服務帳號的電子郵件，並確認已啟用 Google Sheets API。 |
| `SHEETS_AUTH` | 服務帳號金鑰未設定或無效。請依 README 設定 GOOGLE_APPLICATION_CREDENTIALS；若金鑰放在網路磁碟，請確認磁碟已連線後重試。 |
| `SHEETS_API_ERROR` | 讀取 Google Sheets 失敗。請確認檔案是 Google 試算表（不是上傳的 Excel 檔）、網路正常，稍後再試。 |
| `SHEETS_API_ERROR`（逾時） | 讀取超過 30 秒沒有回應。請檢查網路後重試。 |
| `INVALID_PHASE` | 沿用 001 的訊息：搶答已經開始或已結束，不能再匯入題目。 |
| `INTERNAL_ERROR` | 系統發生錯誤，請稍後再試。 |
