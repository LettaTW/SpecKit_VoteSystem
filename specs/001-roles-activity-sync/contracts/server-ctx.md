# 合約：server.js 與 feature 模組

來源：`docs/interfaces.md` 第 5 節。001 實作 `server.js` 與 `features/roles.js`，並建立其餘三個模組的空殼。

## server.js 職責

1. 建立唯一的 `Activity`。
2. `express.json()`、`express.static('public')`。
3. 建立 Socket.IO，依序載入 `roles → import → buzz → export`。
4. 對每個模組呼叫 `registerRoutes(app, ctx)`（若有）。
5. 每個新連線：設定 `socket.data = { role:'guest', group:null }` → 對每個模組呼叫 `registerSocket(socket, ctx)`（若有）→ `emitAllTo(socket)`。
6. 匯出 `createServer()` 供測試或其他程式使用；只有 `require.main === module` 時才 `listen(PORT)`。

```js
function emitAllTo(socket) {
  for (const m of modules) {
    if (m.emitState) m.emitState(socket, audienceOf(socket), ctx); // 每個模組前重新計算 audience（research R5）
  }
}
```

## ctx

```js
ctx = {
  activity,
  publishAll(),        // 走訪所有連線，依序 emitAllTo
  publishTeacher(),    // 只走訪 room 'teacher'
  publishGroup(group), // 只走訪 room `group:${group}`
};
```

- 走訪方式為同步（research R4），保證同一次推送中 `phase` 先送出。
- **001 內部補充**：`ctx.emitTo(socket)` 對單一連線依序執行所有模組的 `emitState`，供 `roles.js` 在 `teacher:join`、`student:joinGroup` 成功後使用（interfaces 7.1「ack → 對該連線執行 emitState」）。這不是 interfaces 5.1 的約定欄位，002–004 不應依賴它；若日後需要，再提出修改 interfaces。
- `audienceOf(socket)` = `{ role: socket.data.role, group: socket.data.group }`。

## 模組介面

```js
module.exports = {
  registerRoutes(app, ctx) {},
  registerSocket(socket, ctx) {},
  emitState(socket, audience, ctx) {},
};
```

三個函式皆可省略。空殼模組為 `module.exports = {};`。

## roles.js

- `registerSocket`：註冊 `teacher:join`、`teacher:setGroupCount`、`teacher:start`、`teacher:end`、`student:joinGroup`（見 [socket-events.md](./socket-events.md)）。
- `emitState`：先對學生執行 `evictIfOutOfRange(socket, activity)`，再 `socket.emit('phase', activity.getPhaseSnapshot())`。
- 設定組數、開始、結束成功後呼叫 `ctx.publishAll()`。
