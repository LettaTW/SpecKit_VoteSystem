# Phase 0 研究與技術決策：角色與活動階段同步

Technical Context 沒有待釐清項目；技術選型已由 `docs/shared-spec/design.md` D1 與 `docs/interfaces.md` 決定。本文件記錄 interfaces 沒有寫到、但實作 001 時必須決定的細節。

## R1. 執行環境與套件版本

- **Decision**: `engines.node >= 22`；本機使用 Node v26.13.1。依 interfaces 1.2 一次安裝 `express@^5.3.0`、`socket.io@^4.8.4`、`googleapis@^190.0.0`。`npm start` = `node --env-file-if-exists=.env src/server.js`，`npm test` = `node --test`。
- **Rationale**: interfaces 2.2 規定 `package.json` 由 001 一次寫好，之後原則上不再修改，以免 002–004 的分支在這個檔案上產生衝突。
- **Alternatives considered**: 只裝 001 用得到的兩個套件，`googleapis` 留給 002 → 會讓 002 修改 001 主責的檔案，不採用。

## R2. 組數驗證與錯誤代碼的分界

- **Decision**:
  - `roles.js`：payload 不是物件，或缺少 `count` 欄位 → `INVALID_INPUT`。
  - `Activity.setGroupCount(count)`：依序檢查階段（`INVALID_PHASE`）→ `Number.isInteger(count) && count >= 1`（否則 `INVALID_GROUP_COUNT`；字串、`NaN`、`null`、小數、0、負數都屬此類）。
  - `teacher.js`：輸入框為 `type="number"`，空白時送 `null`，否則送 `Number(value)`。最終判斷一律在伺服器端。
- **Rationale**: interfaces 4.2 規定 `setGroupCount` 只回傳 `INVALID_PHASE`、`INVALID_GROUP_COUNT`；把「值不合法」歸到 `INVALID_GROUP_COUNT`，老師看到的訊息（「組數必須是正整數」）比「格式錯誤」更好理解。檢查順序依 interfaces 表格。
- **Alternatives considered**: 前端擋掉不合法值 → 仍需伺服器驗證（原則 2），前端只做輔助。

## R3. 測試策略（不引入額外套件）

- **Decision**:
  - `test/activity.test.js`：直接測 `Activity` 的所有方法與轉移。
  - `test/roles.test.js`：以假的 socket（記錄 `join/leave/emit`、可觸發已註冊事件）與假的 `ctx`（記錄 `publishAll` 呼叫）測試 `roles.registerSocket` 與 `roles.emitState`，涵蓋 `NOT_TEACHER`、`INVALID_INPUT`、沒有 ack 時忽略、選組範圍、超出範圍時退出 room。
  - 端對端（多分頁即時同步）以 `quickstart.md` 的手動步驟驗收。
- **Rationale**: interfaces 1.2 規定只有三個套件、不用額外測試框架；`socket.io-client` 不在清單內。把事件處理寫成可注入的函式，就能不連網路測試。
- **Alternatives considered**: 加 `socket.io-client` 做整合測試 → 需修改 interfaces 的套件清單，要先與 B 討論；目前收益不足以支付協調成本。

## R4. 廣播實作：同步取得 room 內的連線

- **Decision**: `server.js` 用 `io.of('/').adapter.rooms.get(room)` 取得 socket id，再以 `io.of('/').sockets.get(id)` 取得 socket，同步地對每個連線依序呼叫四個模組的 `emitState`。`publishAll()` 走訪 `io.of('/').sockets` 全部連線。
- **Rationale**: 同步走訪可保證「同一次推送中 `phase` 最先送出」（FR-023），且 Node 單執行緒下不會與其他事件交錯。`fetchSockets()` 是非同步的，無此保證。
- **Alternatives considered**: `io.to(room).emit(...)` 直接廣播 → 無法依每個連線的 `audience` 過濾內容（003 的 `group:state` 需要），也無法保證跨模組順序。

## R5. 組數調小時，超出範圍的學生如何退出（設計調整）

- **Decision**: 在 `roles.emitState(socket, audience, ctx)` 內，若 `socket.data.role === 'student'` 且 `socket.data.group` 超出目前組數（或組數為 `null`），先清除 `socket.data.group`、`socket.leave('group:<n>')`，再送出 `phase`。`server.js` 每呼叫一個模組前都重新計算 `audience`，所以排在後面的 002–004 模組看到的是已清除的組別。
- **Rationale**: interfaces 5.1 的 `ctx` 只提供 `activity` 與 `publish*`，`roles.js` 拿不到全部連線。設定組數成功後本來就會 `publishAll()`，讓每個連線在自己的 `emitState` 中自我檢查，不需要擴充 `ctx`。
- **圖表同步**: 原圖中 `evictOutOfRange(ctx)` 於 `setGroupCount` 成功後立即執行；已改為 `evictIfOutOfRange(socket, activity)` 於 `emitState` 中執行，並更新 `001-class.puml`、`001-sequence.puml` 與 PNG。
- **Alternatives considered**: 在 `ctx` 加 `forEachSocket()` → 要修改 interfaces 5.1，需雙方同意，不採用。

## R6. 連線、加入與重連流程

- **Decision**:
  - 伺服器在 `connection` 時先 `socket.data = { role:'guest', group:null }`，對該連線執行 `emitState`（guest 也會收到 `phase`）。
  - `teacher.js`／`student.js` 監聽 Socket.IO 的 `connect` 事件（首次連線與每次重連都會觸發）：老師端送 `teacher:join`；學生端若 `sessionStorage.group` 有值就送 `student:joinGroup`。
  - 加入成功的處理順序依 interfaces 7.1：寫 `socket.data`、加入 room → ack → 對該連線 `emitState`。
  - 學生重新選組時先 `leave` 原本的 room。
- **Rationale**: 符合 interfaces 7.1；重連後 room 會消失，必須重新加入。

## R7. 學生端畫面狀態

- **Decision**（`student.js`，只控制 001 主責的容器）：
  - `group-section`：`app.state.group === null` 時顯示（任何階段，含「已結束」，依 Clarifications Q2）；組數為 `null` 時顯示「老師尚未開放選組」且不顯示選單。
  - `waiting-section`：已選組且階段為 `NOT_IMPORTED` 或 `READY` 時顯示「第 x 組，等待老師開始」。
  - 已選組且階段為 `ANSWERING`／`ENDED`：001 的兩個容器都隱藏，由 003（`answer-section`）、004（`results-section`）依 `app.state` 自行顯示。
  - 收到 `phase` 時，若記住的組別超出新組數或組數為 `null`：清除 `sessionStorage`、`app.state.group = null`、發出 `group-changed`。
  - 重繪選單時保留使用者目前的選擇（FR-024）。
- **Rationale**: interfaces 2.3 規定每個容器只由主責 JS 控制。

## R8. 老師端畫面與結束確認

- **Decision**（`teacher.js`）：`setup-section` 一直顯示，但在 `ANSWERING`／`ENDED` 停用輸入與按鈕；`control-section` 顯示目前階段（繁中名稱）與開始／結束按鈕，依階段啟用。按「結束搶答」時先呼叫 `window.confirm('結束後學生將無法再作答，確定要結束搶答嗎？')`，取消就不送出（Clarifications Q1）。
- **Rationale**: 最簡單且不需額外 UI 元件；按鈕停用只是輔助，伺服器仍會驗證（原則 2）。

## R9. 錯誤處理與 log

- **Decision**:
  - 每個事件處理器以 `try/catch` 包住，非預期例外回 `INTERNAL_ERROR`，並以 `console.error` 只印出錯誤類型與事件名稱（不印 payload，避免日後 003 的作答內容或其他資料進 log）。
  - `typeof ack !== 'function'` 時直接忽略事件。
  - 伺服器啟動時印出網址。
  - 階段變更 log：`Activity` 建構子接受可選的 `{ onPhaseChange(from, to) }`，在 `importSheet`、`start`、`end` 成功改變階段時呼叫（含 002 觸發的 NOT_IMPORTED → READY，以及 READY → READY 的重新匯入）。`server.js` 建立 Activity 時傳入 `(from, to) => console.log(\`[activity] ${from} → ${to}\`)`。`activity.js` 本身不呼叫 `console`。
- **Rationale**: 原則 2、原則 3；課堂上老師可從終端機確認狀態。以 callback 注入可讓 `activity.js` 維持純邏輯，測試不會輸出雜訊，也能一次涵蓋 002 觸發的轉移。`new Activity()` 不帶參數仍然有效，符合 interfaces 第 4 節。
- **Alternatives considered**: 在 `activity.js` 內直接 `console.log` → 測試輸出雜亂、違反純邏輯；在 `roles.js` 印 → 漏掉 002 的匯入轉移。

## R10. 錯誤訊息文字

- **Decision**: 所有 `message` 集中在 `activity.js`／`roles.js` 內的常數，繁體中文，包含原因與修正方式；完整清單見 [data-model.md](./data-model.md#錯誤訊息)。
- **Rationale**: 原則 2、原則 7；集中定義方便測試比對 `code`，訊息可調整而不破壞測試。

## R11. `importSheet` 的輸入驗證

- **Decision**: `Activity.importSheet({ sheet, questions })` 在階段檢查後驗證：`sheet` 含字串 `spreadsheetId`、整數 `sheetId`、字串 `sheetTitle`；`questions` 為非空陣列，每項 `number` 為正整數且不重複、`answerCell.row/col` 為非負整數。任一不符 → `INVALID_INPUT`，狀態不變。
- **Rationale**: 雖然 002 的 locator 已驗證，原則 2 要求每個功能驗證自己收到的輸入；`importSheet` 也是 002 唯一能改變活動的入口。
