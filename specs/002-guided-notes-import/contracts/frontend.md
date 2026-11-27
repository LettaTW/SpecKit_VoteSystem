# 合約：老師端匯入介面（`public/teacher-import.js`、`import.css`）

依 `docs/interfaces.md` 2.3、2.4。只在 `#import-section` 內建立與控制 DOM；使用 `window.app`，不呼叫 `io()`；以 IIFE 包住。

## 內容

| 元素 | 說明 |
|---|---|
| 標題 | 匯入 Guided Notes |
| 表單 | 網址輸入框與「匯入」按鈕；按 Enter 同按鈕 |
| 提示 | 請先把試算表共用給服務帳號 |
| 訊息區 | `role="status"`；顯示進行中、成功（「匯入成功」）或錯誤原因，保留到下次匯入 |
| 題號清單 | 「目前題目」：依 `app.state.phase.questionNumbers` 顯示；沒有時顯示「尚未匯入」 |

## 顯示與狀態

| 條件 | 區塊 | 輸入框與按鈕 |
|---|---|---|
| 尚未收到 `phase` | 隱藏 | — |
| `NOT_IMPORTED`、`READY` | 顯示 | 可用 |
| 匯入進行中 | 顯示 | 停用，訊息「匯入中…」 |
| `ANSWERING`、`ENDED` | 顯示 | 停用，註明搶答開始後不能匯入 |

- 請求結束後依**當下**階段決定是否恢復可用。
- 收到 `phase` 時只更新題號清單與可用狀態，不清掉輸入中的網址。
- 重新整理後題號清單由 `phase` 還原（FR-004）。

## 呼叫

`fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })`

- 非 2xx 仍解析 JSON，顯示 `error.message`。
- 連不上伺服器或回應不是 JSON：顯示「無法連線到伺服器，請確認伺服器仍在執行後再試。」
- 所有文字用 `textContent`。
