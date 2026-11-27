# 研究紀錄：Guided Notes 匯入

D3（定位演算法）、D4（Sheets API 存取）已決定的事項不重複研究。以下是實作前需要補齊的決定。
「實測」指 2026-11-27 以本機已安裝的套件（`googleapis` 190.0.0、`gaxios` 8.3.3）連本機假伺服器的結果，沒有連線 Google。

## R1. 網址解析

- **Decision**: 只接受 `https://docs.google.com/spreadsheets/d/<id>…`（`<id>` 為 `[A-Za-z0-9_-]+`；允許 `/u/<n>/` 帳號路徑，前後空白先去除）。
  分頁取 `#gid=<n>`，沒有時取 `?gid=<n>`，都沒有則 `null`（用第一個分頁）。
- **Rationale**: D4。限定網域可讓貼錯網址時得到明確的 `INVALID_URL`。
- **Alternatives considered**: 接受只貼 ID → 規格要求貼網址；任何網域只要路徑符合就接受 → 錯誤網址會變成難懂的 API 錯誤。

## R2. 讀取整張工作表

- **Decision**: `values.get` 的 `range` 用加單引號的工作表名稱（名稱中的 `'` 寫成 `''`），`valueRenderOption: 'FORMATTED_VALUE'`。
  回傳的 `values` 缺省時視為空表；列長度不一、缺格視為空字串。
- **Rationale**: 只給工作表名稱時回傳範圍從 A1 起算，陣列索引即 0-based 座標；加引號可避免名稱像 `A1` 時被當成儲存格。
- **待手動驗收**: 開頭有空白列、空白欄時座標仍正確（quickstart 情境 2）。
- **Alternatives considered**: 指定固定範圍（如 `A1:Z200`）→ 等於寫死位置，違反 FR-006。

## R3. 認證與金鑰檢查

- **只載入 Sheets**: `require('googleapis/build/src/apis/sheets')`，不 `require('googleapis')`。手動驗收發現完整套件
  會載入全部 API（1075 個模組），在網路磁碟上實測約 36 秒且阻塞伺服器；只載入 Sheets 約 3 秒。
- **Decision**: 依 D4 用 `new auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] })`，
  由套件讀 `GOOGLE_APPLICATION_CREDENTIALS`。建立前先確認：環境變數有值、檔案可讀、是含 `client_email` 與 `private_key` 的 JSON；
  任一不符直接回 `SHEETS_AUTH`。檢查失敗不快取，修好檔案後可直接重試（改 `.env` 需重啟）。
- **Rationale**: 實測發現金鑰檔不存在時，套件的錯誤訊息含檔案路徑，不能原樣回傳（FR-013）。環境變數未設定時套件會改找本機其他憑證，結果難以排除問題。
- **權限範圍**: 使用讀寫範圍，004 匯出共用同一個 client。
- **Alternatives considered**: `GoogleAuth({ credentials })` → 實測出現棄用警告。

## R4. 錯誤分類

依序判斷，第一個符合者為準。原始錯誤物件與訊息一律不回傳、不寫 log。

| 條件 | code |
|---|---|
| 逾時（本功能的計時器，或 `code === 'TimeoutError'`／`name === 'AbortError'`） | `SHEETS_API_ERROR`（逾時訊息） |
| `response.data.error === 'invalid_grant'`、`code` 以 `ERR_OSSL` 開頭，或 HTTP 401 | `SHEETS_AUTH` |
| HTTP 403 | `SHEET_PERMISSION` |
| HTTP 404 | `SHEET_NOT_FOUND` |
| 其他（400 非原生 Sheets、429、5xx、網路錯誤、回傳內容缺少分頁清單） | `SHEETS_API_ERROR` |

- **實測**: HTTP 錯誤的 `err.status` 與 `err.response.status` 為狀態碼；無效私鑰的 `code` 為 `ERR_OSSL_UNSUPPORTED`。
- **未實測**: `invalid_grant`、未啟用 API、非原生檔案的真實回應，於手動驗收確認。

## R5. 30 秒逾時（FR-014a）

- **Decision**: `importSheet` 以一個總時限包住認證與兩次呼叫（`Promise.race` 加計時器；金鑰檔檢查與套件載入是本機工作，
  在計時之前完成，否則慢速磁碟會讓 403 等真實原因被蓋成逾時），同時把 `AbortSignal` 傳給兩次呼叫以中止連線。
  逾時即回傳失敗；之後完成的結果不會被回傳，因此不可能被套用。結束時清除計時器。
- **Rationale**: 實測 `timeout` 與 `signal` 都能中止單次請求，但認證取得權杖不受單次請求設定控制，且兩次呼叫各 30 秒會超過規格。
- **Alternatives considered**: 只設每個請求的 `timeout` → 無法保證總時間。

## R6. 題號比對

- **Decision**: 內容 `trim` 後符合 `^\d+(\.0+)?$`（`\d` 只含半形數字）才算題號。值小於 1 或超過安全整數範圍 → `INVALID_INPUT`。
  由上往下掃描，遇到第一個無效或重複的題號就回傳該錯誤。
- **Rationale**: D3；題號 `0` 的拒絕見 plan 的差異表。沿用 `INVALID_INPUT` 不需改 `interfaces.md`，訊息會指出是題號問題。
- **Alternatives considered**: 新增 `INVALID_QUESTION_NUMBER` → 需雙方同意修改介面，收益小。

## R7. 路由層

- **Decision**: `features/import.js` 匯出以 `createImportModule({ sheets })` 建立的預設模組，並掛上該工廠供測試注入假 client。
  在同一路徑註冊錯誤處理器，把 JSON 解析失敗轉成 `INVALID_INPUT`。不做匯入鎖定。
- **Rationale**: `express.json()` 在 `server.js`（001 主責），其解析錯誤只能由後面註冊的錯誤處理器接手。
  同時匯入以最後讀取完成者為準（Clarifications），Express 的自然行為即符合。
- **Alternatives considered**: 修改 `server.js` 加全域錯誤處理 → 超出本功能範圍。

## R8. 可觀測性

- **Decision**: 伺服器終端機印 `[import] 成功：N 題` 或 `[import] 失敗：<code>`。不印網址、試算表 ID、金鑰資訊、原始錯誤。
- **Rationale**: 老師或助教能從終端機確認失敗類型（原則 2、3）；階段轉移的紀錄 001 已有。

## R9. 前端錯誤呈現

- **Decision**: 匯入結果訊息固定顯示在 `#import-section` 內，直到下次匯入；不用 6 秒後消失的 `app.showError`。
- **Rationale**: 錯誤訊息含修正步驟，老師需要邊看邊操作。
