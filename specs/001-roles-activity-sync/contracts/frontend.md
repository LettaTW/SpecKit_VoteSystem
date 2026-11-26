# 合約：前端頁面、容器與 window.app

來源：`docs/interfaces.md` 2.3、2.4、7.1。

## 頁面

| 路徑 | 內容 |
|---|---|
| `/`（`index.html`） | 兩個連結：「我是老師」→ `/teacher.html`、「我是學生」→ `/student.html`。無任何輸入欄位。 |
| `/teacher.html` | 容器（皆預設 `hidden`）：`setup-section`、`import-section`、`control-section`、`monitor-section`、`results-section`、`export-section` |
| `/student.html` | 容器（皆預設 `hidden`）：`group-section`、`waiting-section`、`answer-section`、`results-section` |

### `<script>`／`<link>` 載入順序

```html
<!-- teacher.html -->
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="import.css">
<link rel="stylesheet" href="buzz.css">
<link rel="stylesheet" href="export.css">
<script src="/socket.io/socket.io.js"></script>
<script src="teacher.js"></script>
<script src="teacher-import.js"></script>
<script src="teacher-monitor.js"></script>
<script src="results.js"></script>
<script src="teacher-export.js"></script>

<!-- student.html -->
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="buzz.css">
<link rel="stylesheet" href="export.css">
<script src="/socket.io/socket.io.js"></script>
<script src="student.js"></script>
<script src="student-buzz.js"></script>
<script src="results.js"></script>
```

## window.app

```js
window.app = {
  socket,                 // 唯一的 io() 連線
  state: { phase: null, group: null },
  showError(error),       // 顯示 error.message（textContent），數秒後消失
};
```

- `teacher.js`／`student.js` 在建立 `app` 後**最先**註冊 `socket.on('phase')`，更新 `app.state.phase` 後重繪自己主責的容器。
- 學生端 `app.state.group` 改變時發出 `window.dispatchEvent(new CustomEvent('group-changed'))`。
- 使用者輸入的文字一律以 `textContent` 顯示。

## teacher.js 行為

- 每次 `connect`：送 `teacher:join`。
- `setup-section`：組數輸入框（`type="number" min="1" step="1"`）與「設定」按鈕，顯示目前組數；`ANSWERING`／`ENDED` 時停用。
- `control-section`：目前階段（繁中名稱）、「開始搶答」（僅 `READY` 啟用）、「結束搶答」（僅 `ANSWERING` 啟用，送出前 `confirm`）。
- 所有 ack 失敗以 `app.showError` 顯示。

## student.js 行為

- 每次 `connect`：若 `sessionStorage.group` 存在則送 `student:joinGroup`；失敗時清除紀錄、`app.state.group = null`、發出 `group-changed`。
- 容器顯示規則見 research R7。
- 選單由 `phase.groupCount` 產生「第 1 組」…「第 N 組」；重繪時保留目前的選擇。
