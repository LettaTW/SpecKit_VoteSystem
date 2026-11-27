# 研究紀錄：結果檢視與匯出

design D4（匯出方式）、D5（`results` 事件）已決定的事項不重複研究。

## R1. A1 座標換算

- **Decision**: `toA1(sheetTitle, cell)` = `quoteSheetTitle(title)` + `!` + 欄字母 + (row+1)。欄字母為 26 進位無零制（0→A、25→Z、26→AA、702→AAA）。
- **Rationale**: D4；沿用 002 的 `quoteSheetTitle`。

## R2. 合併範圍

- **Decision**: 範圍為 `[startRowIndex, endRowIndex) × [startColumnIndex, endColumnIndex)`；缺少的 `start*` 視為 0。落在範圍內回傳左上角，否則回傳原座標。
- **Rationale**: Sheets API 省略值為 0 的欄位（002 的 `sheetId` 也依此處理）。
- **待手動驗收**: 開頭列欄的合併範圍。

## R3. 寫入目標重複

- **Decision**: 換算後若兩個答案指向同一格，回 `INVALID_INPUT`，不呼叫寫入 API。
- **Rationale**: 照寫會讓一個勝出答案無聲遺失，與 FR-010、FR-015 衝突。此行為 design 未規定，組員 B 於 2026-11-27 同意（plan 差異表）。
- **Alternatives considered**: 照寫並以最後一筆為準 → 老師不會發現遺失；跳過衝突題目 → 部分寫入，違反 FR-014。

## R4. 一次寫入

- **Decision**: 一次 `spreadsheets.values.batchUpdate`，`requestBody = { valueInputOption: 'RAW', data: [{ range, values: [[answer]] }] }`。
- **Rationale**: D4。`RAW` 使 `=1+1`、`007`、`1/2` 保持原字串（FR-013）。
- **已驗證**（2026-11-27）: FR-014 的「全部成功或全部不寫入」成立。保護一個填空格後匯出，整次失敗且其他格沒有寫入（quickstart 情境 7，組員 B 回報）；一格超出工作表範圍時亦同（程式呼叫）。

## R5. 共用 002 的時限與錯誤分類

- **Decision**: 把 `client.js` 的 `withTimeLimit`、`toError` 改為接收一組訊息（讀取用、寫入用），匯入行為與訊息不變。
  `tabsOf` 一併回傳各分頁的 `merges`。匯出同樣先檢查金鑰、載入套件（不計時），再計時 30 秒。
- **Rationale**: 避免兩套分類規則不一致；002 的教訓是套件載入不可計入時限。
- **Alternatives considered**: 匯出另寫一份 → 重複且容易分歧。

## R6. 寫入逾時

- **Decision**: 逾時回 `SHEETS_API_ERROR`，訊息說明「答案可能已經寫入，請打開試算表確認後再重試」。
- **Rationale**: 中止連線無法保證 Google 端未執行；重試寫入相同內容不會造成損害（FR-017）。

## R7. 沒有勝者

- **Decision**: `cells` 為空時直接回 `ok { writtenCount: 0 }`，不檢查金鑰、不呼叫任何 API。
- **Rationale**: `docs/interfaces.md` 6.2。

## R8. 結果推送與顯示

- **Decision**: `export.emitState` 在 `getResults()` 非 `null` 時 `socket.emit('results', { results })`。
  `results.js` 以頁面上是否有 `#export-section` 判斷老師端；顯示條件為階段 `ENDED`、已收到結果，且為老師端或 `app.state.group !== null`；
  監聽 `results`、`phase`、`group-changed`。階段不是 `ENDED` 時清掉暫存結果。
- **Rationale**: 沿用 001 的推送路徑，新連線與重新整理自然取得（FR-005）。`results` 比 `phase` 晚到（模組順序固定），所以兩個事件都要重繪。
- **Alternatives considered**: 兩端各寫一個檔案 → 違反介面規定的共用 `results.js`。

## R10. 組別註記（2026-11-28 追加）

- **Decision**: 路由在呼叫 `exportAnswers` 前，把每個 `answer` 換成 `第 N 組：答案`。組別取自 `getResults()` 中有勝者的題目，
  與 `getExportData().cells` 依相同順序對應；數量或答案對不上時回 `INTERNAL_ERROR`，不寫入。
- **Rationale**: 兩個方法的順序由 003 的資料模型保證；不需要修改組員 A 的 `activity.js`。
- **Alternatives considered**: 讓 `getExportData()` 帶組別 → 要改 `activity.js` 與介面 4.3；寫在儲存格附註或另一格 → 使用者選擇寫在同一格。

## R9. 路由與紀錄

- **Decision**: `POST /api/export` 不讀 body；比照 002 註冊同路徑的錯誤處理器，不加匯出鎖定。log 只印 `[export] 成功：N 題` 或 `[export] 失敗：<code>`。
- **Rationale**: 同時匯出寫入相同內容，結果一致。
