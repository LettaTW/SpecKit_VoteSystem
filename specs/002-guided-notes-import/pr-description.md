# PR 說明：002 Guided Notes 匯入

## 內容

- `src/sheets/locator.js`：`parseSheetUrl`、`locateQuestions`、`quoteSheetTitle`（純函式）
- `src/sheets/client.js`：`createSheetsClient().importSheet(url)`，含金鑰檢查、錯誤分類、30 秒總時限
- `src/features/import.js`：`POST /api/import`
- `public/teacher-import.js`、`import.css`：老師端匯入區
- `README.md`：「Google Sheets 設定（002）」章節
- `specs/002-guided-notes-import/`、`diagrams/002-*`

沒有修改 001、003 的程式、`package.json` 或 `docs/`。

## 測試

`npm test`：189 個全部通過（本功能新增 102 個）。測試使用假的 Sheets API，不連線 Google。

真實試算表（以程式呼叫）：情境 1、2、5、7、9、10 通過，3、4 部分通過，終端機輸出沒有網址或金鑰資訊。
詳見 `quickstart.md`「驗收紀錄」。

瀏覽器手動驗收與組員 A 依 README 匯入（SC-007）通過。手動驗收發現「未共用顯示逾時」
（完整 `googleapis` 在網路磁碟上載入過久），已改為只載入 Sheets 模組。

修正後的瀏覽器複驗通過，quickstart 情境 1–10 皆已通過。版控範圍沒有金鑰、`.env` 或測試試算表 ID。

## 與共同規格、介面文件的差異（請組員 A 確認）

| 差異 | 說明 |
|---|---|
| 題號 `0` 拒絕匯入 | design D3 的比對式允許 `0`；已與其他組溝通完成 |
| 網址的 `?gid=` 也接受 | design D4 只寫 `#gid=`；`#gid=` 優先 |
| `locateQuestions` 可回傳 `INVALID_INPUT` | interfaces 6.1 只列三種定位錯誤；用於題號 `0` 或過大 |
| `locator.js` 多匯出 `quoteSheetTitle` | 供 `client.js` 與 004 的 `toA1` 共用 |
| `createSheetsClient` 多一個選填 `timeoutMs` | 供測試縮短逾時，預設 30000 |

## 給 004

- 在 `src/sheets/client.js` 加 `exportAnswers`；可沿用 `withTimeLimit`、`hasUsableCredentials`、`createGoogleApi`、`toError`、`tabsOf`。
- 匯出需要同樣的認證範圍（已是讀寫範圍），服務帳戶需有試算表的編輯權限。
- `toError`、`TIMEOUT` 等訊息目前用「讀取」的措辭，匯出需要自己的寫入訊息。
