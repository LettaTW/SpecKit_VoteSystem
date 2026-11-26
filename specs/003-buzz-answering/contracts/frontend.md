# 合約：003 前端（answer-section、monitor-section）

來源：`docs/interfaces.md` 2.3、2.4；001 提供的 `window.app`（`specs/001-roles-activity-sync/contracts/frontend.md`）。

兩個檔案都以 IIFE 包住，只使用 `window.app.socket`、`window.app.state`、`window.app.showError`，不得自行呼叫 `io()`；只控制自己主責的容器；使用者文字一律 `textContent`。

## student-buzz.js → `#answer-section`

- **顯示**：`app.state.group !== null && app.state.phase?.phase === 'ANSWERING'`，否則 `hidden`。
- **更新時機**：`phase`、`group:state`、`window` 的 `group-changed`。
- **每題一列**（依 `phase.questionNumbers`，題號清單不變時不重建）：
  - 未送出：「第 n 題」、`<input type="text">`、「送出」按鈕、狀態文字。
  - 已送出：「第 n 題」、「已送出：<答案>」，輸入框與按鈕隱藏。
- **送出**：按鈕 `click`，或輸入框 `keydown` 的 Enter 且非輸入法組字中（research R6）→ `app.socket.emit('student:submit', { questionNumber, answer: input.value }, ack)`。
  - 送出中：該題輸入框與按鈕 `disabled`。
  - ack 失敗：解除停用、保留輸入內容、`app.showError(ack.error)`。
  - ack 成功：**立即**把 `ack.data.answer` 寫入 `submitted`（以 `ack.data.questionNumber` 為鍵）並重繪，讓送出者最快看到「已送出」（SC-001）；之後收到的 `group:state` 以伺服器資料為準覆蓋 `submitted`。
- **不跳確認視窗**（FR-025）。
- 收到 `group:state` 但 `group` 與 `app.state.group` 不同 → 忽略。

## teacher-monitor.js → `#monitor-section`

- **顯示**：`app.state.phase?.phase` 為 `ANSWERING` 或 `ENDED`。
- **更新時機**：`phase`、`teacher:state`。
- **每題一個區塊**：
  - 標題「第 n 題」。
  - 有作答：醒目顯示「第 x 組 勝出」與答案。
  - 無作答：「尚無作答」。
  - 後到答案 ≥ 1 筆：`<details>`，`<summary>` 為「另有 N 組作答」，展開後依序列出「第 k 位：第 y 組 — 答案」（小字）。
  - 已展開的題號記錄在 `expanded`，重繪時保持展開（FR-016a）。

## buzz.css

- 作答列、已送出狀態、勝出醒目樣式（較大字、強調色）、後到答案小字與縮排。
- 不覆寫 `style.css` 的全站樣式，只用 `#answer-section`、`#monitor-section` 底下的選擇器。
