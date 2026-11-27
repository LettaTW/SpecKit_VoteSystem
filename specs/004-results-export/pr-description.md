# PR 說明：004 結果檢視與匯出

## 內容

- `src/features/export.js`：`results` 事件、`POST /api/export`
- `src/sheets/client.js`：`exportAnswers`；讀寫共用認證、時限與錯誤分類（匯入行為與訊息不變）
- `src/sheets/locator.js`：`toA1`、`resolveMergeTopLeft`
- `public/results.js`、`teacher-export.js`、`export.css`
- `README.md`：「結果檢視與匯出（004）」章節
- `specs/004-results-export/`、`diagrams/004-*`

沒有修改 001、003 的程式、HTML、`package.json` 或 `docs/`。

**動到 002 的部分**

- `SHEETS_AUTH` 訊息加上「若金鑰放在網路磁碟，請確認磁碟已連線後重試」（匯入也適用）。
- `test/import.test.js` 的請求改用 `node:http`：原本用 `fetch` 連 `listen(0)` 的連接埠，偶爾因 `bad port` 失敗。測試案例沒有增減。

## 測試

`npm test`：250 個全部通過（本功能新增 61 個），連跑 10 次沒有失敗，使用假的 Sheets API。

真實試算表：程式呼叫與瀏覽器手動驗收涵蓋 quickstart 情境 1–12，詳見 `quickstart.md`「驗收紀錄」。

**一項限制**：情境 10（斷網）在專案位於網路磁碟時顯示金鑰錯誤而非網路錯誤（推論是金鑰檔一併讀不到）；
訊息已補充說明，修改後沒有在瀏覽器複驗。

## 與共同規格、介面文件的差異（請組員 A 確認）

| 差異 | 說明 |
|---|---|
| 兩題換算到同一寫入格時整次拒絕（`INVALID_INPUT`） | design D4 沒有規定；避免一個答案無聲覆蓋另一個。組員 B 同意 |
| `createExportModule({ sheets })` 工廠 | 供測試注入假 client |
| 未選組學生不顯示結果 | `results` 仍依 D5 送給所有連線，只在畫面上不顯示（001 的決定） |

## 其他

- 匯出依匯入時記錄的位置寫入（design D2、D4）。匯入後若插入或刪除列欄會寫錯格，README 已註明。
