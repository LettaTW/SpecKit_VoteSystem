# 合約：結果與匯出介面

依 `docs/interfaces.md` 2.3、2.4。以 IIFE 包住、使用 `window.app`、文字一律 `textContent`；樣式放 `export.css`，只用本功能容器底下的選擇器。

## `public/results.js`（`#results-section`，兩端共用）

| 項目 | 說明 |
|---|---|
| 顯示條件 | 階段 `ENDED`、已收到 `results`，且（頁面有 `#export-section` 或 `app.state.group !== null`） |
| 監聽 | socket `results`、socket `phase`、window `group-changed` |
| 內容 | 標題「搶答結果」；表格欄位：題號、勝出組別、勝出答案 |
| 無人作答 | 該列顯示「無人作答」 |
| 清除 | 階段不是 `ENDED` 時清掉暫存結果並隱藏 |
| 版面 | 長答案換行；手機寬度不橫向捲動 |

## `public/teacher-export.js`（`#export-section`）

| 狀態 | 畫面 |
|---|---|
| 非 `ENDED` | 區塊隱藏 |
| `ENDED` | 標題「匯出」、說明需要編輯權限、「匯出到 Google Sheet」按鈕 |
| 按下按鈕 | `window.confirm('匯出會覆蓋有勝出答案的題目在講義上的填空格內容，確定要匯出嗎？')`；取消則什麼都不做 |
| 進行中 | 按鈕停用，「匯出中…」；不可重複送出 |
| 成功 | 「已寫入 N 題的答案。」；N 為 0 時「沒有任何題目有勝出答案，試算表未變更。」 |
| 失敗 | 紅色訊息顯示 `error.message`，保留到下次匯出 |
| 連線失敗或回應不是 JSON | 「無法連線到伺服器，請確認伺服器仍在執行後再試。」 |

呼叫：`POST /api/export`，`Content-Type: application/json`，body `{}`。
