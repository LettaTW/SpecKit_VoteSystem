# Phase 0 研究與技術決策：作答送出與勝者判定

Technical Context 沒有待釐清項目：技術選型由 `design.md` D1 決定，介面由 `docs/interfaces.md` 定義，骨架由 001 提供（已合併至 `main`）。本文件記錄 interfaces 沒有寫到、但實作 003 時必須決定的細節。

## R1. 勝者判定與同時送出

- **Decision**: `Activity.submit` 以同步程式碼完成「檢查 → `submissions.get(q).push(...)`」，中間沒有 `await`。勝者即 `submissions.get(q)[0]`，陣列只會 append，因此勝者一經寫入不會改變。`receivedAt` 用 `Date.now()`，只供顯示與除錯；**判定依據是陣列順序**，不是時間戳（同一毫秒內可能有多筆）。
- **Rationale**: Node 的 event loop 一次只處理一個 socket 事件，同步區段天然不可分割（design D2），不需要鎖；interfaces 4.2 也明確要求不得 `await`。
- **Alternatives considered**: 以 `receivedAt` 排序判定 → 同毫秒時無法分出先後，不採用。

## R2. 輸入驗證的分工

- **Decision**:
  - `buzz.js`：payload 必須是物件，`questionNumber` 必須是 number、`answer` 必須是 string，否則 `INVALID_INPUT`（interfaces 第 3 節：payload 缺欄位或型別錯誤）。
  - `Activity.submit`：依 interfaces 4.2 順序檢查 `INVALID_PHASE` → `INVALID_GROUP` → `UNKNOWN_QUESTION` → `EMPTY_ANSWER` → `ALREADY_SUBMITTED`。作為最後一道防線，`answer` 不是字串時視為空白（`EMPTY_ANSWER`），`questionNumber` 不是整數時視為不存在（`UNKNOWN_QUESTION`）。
  - `INVALID_GROUP`：`group` 不是 1..`groupCount` 的整數（含 `null`，例如老師分頁或未選組的連線）。
  - 空白判斷用 `String.prototype.trim()`，會去除全形空白（U+3000）、換行與 tab。
- **Rationale**: 型別錯誤屬於「請求格式不對」，與使用者能理解並修正的業務錯誤分開；Activity 仍自我保護（原則 2）。

## R3. 事件處理包裝：在 buzz.js 內自行實作

- **Decision**: 在 `buzz.js` 內實作與 001 `roles.js` 相同規則的小型 `handle()`：沒有 ack 則忽略、payload 不是物件回 `INVALID_INPUT`、例外回 `INTERNAL_ERROR`。
- **Rationale**: `roles.js` 未匯出 `handle`，而 003 不修改 001 主責的檔案（interfaces 2.2）。重複約 15 行，換取兩個功能互不干擾。
- **Alternatives considered**: 從 `roles.js` 匯出 `handle` → 需改 001 檔案；新增共用 `src/features/socket-utils.js` → interfaces 1.1 沒有這個檔案，需討論。兩者收益都不大。

## R4. 推送：emitState 依 audience 過濾

- **Decision**: `buzz.emitState(socket, audience, ctx)`：
  - `audience.role === 'teacher'` → `socket.emit('teacher:state', activity.getTeacherState())`
  - `audience.role === 'student' && audience.group !== null` → `socket.emit('group:state', activity.getGroupState(audience.group))`
  - 其他（guest、未選組）→ 不送任何作答資料
- `student:submit` 成功後：先 ack → `ctx.publishTeacher()` → `ctx.publishGroup(group)`（interfaces 5.2，**不得** `publishAll()`）。失敗時不推送。
- **Rationale**: 001 的 `server.js` 已在連線、加入、`publishAll` 時依序呼叫每個模組的 `emitState`，且每個模組前重算 `audience`（001 research R5），所以 003 只要依 audience 決定送什麼，就自動涵蓋新連線、重新整理、選組、階段變更（FR-015、FR-017、FR-018）。
- **副作用（可接受）**：`publishTeacher`／`publishGroup` 走同一條 `emitTo`，也會重送一次 `phase`（interfaces 2.4 已註明「同一個 phase 可能重複收到」，前端不得因此清除輸入）。

## R5. 學生作答區的畫面狀態

- **Decision**（`student-buzz.js`，只控制 `answer-section`）：
  - 顯示條件：`app.state.group !== null && app.state.phase?.phase === 'ANSWERING'`。結束後隱藏（spec Assumptions：結果由 004 顯示）。
  - 依 `phase.questionNumbers` 建立每題一列（題號、輸入框、送出按鈕、狀態文字）；題號清單沒變時**不重建 DOM**，只更新各列狀態，保留未送出的輸入（FR-022）。
  - 已送出的題目：隱藏輸入框與按鈕，以 `textContent` 顯示「已送出：<答案>」。
  - 收到 `group:state` 時，若 `payload.group !== app.state.group` 就忽略（重新選組時的過期資料）；監聽 `group-changed`，組別改變時清空本地的已送出紀錄並等待新的 `group:state`。
  - 送出中：該題輸入框與按鈕停用；ack 回來後解除，失敗時 `app.showError(error)`。
- **Rationale**: interfaces 2.3、2.4 規定容器由主責 JS 控制、使用者文字一律 `textContent`。

## R6. Enter 送出與中文輸入法

- **Decision**: 在輸入框監聽 `keydown`，`event.key === 'Enter' && !event.isComposing && event.keyCode !== 229` 時送出該題（Clarifications：Enter 可送出）。
- **Rationale**: 學生多用注音／倉頡等輸入法，選字時按 Enter 會觸發 `keydown`。若不排除組字中的 Enter，學生還沒打完字就會被送出且無法修改，這在「不能修改」的規則下是嚴重問題。`isComposing` 是標準屬性，`keyCode === 229` 涵蓋部分瀏覽器在組字時的舊行為。
- **Alternatives considered**: 用 `<form>` 的 submit 事件 → 同樣會被輸入法的 Enter 觸發，仍需判斷。

## R7. 老師監看區的呈現與收合

- **Decision**（`teacher-monitor.js`，只控制 `monitor-section`）：
  - 顯示條件：`app.state.phase?.phase` 為 `ANSWERING` 或 `ENDED`（結束後保留，spec Assumptions）。
  - 每題一個區塊：題號；有勝者時醒目顯示「第 x 組 勝出」與答案；沒有作答時顯示「尚無作答」。
  - 後到答案用原生 `<details>`／`<summary>`，summary 顯示「另有 N 組作答」，展開後以小字依順序列出「第 2 位：第 y 組 — 答案」（Clarifications B）。
  - 收合狀態：以 `Set` 記錄老師已展開的題號，重繪時還原 `open`，並監聽 `toggle` 事件更新（FR-016a）。
- **Rationale**: `<details>` 不需額外 JS 就能收合、可用鍵盤操作；狀態保存在記憶體即可（重新整理後回到全部收合，可接受）。

## R8. 錯誤處理與 log

- **Decision**: 非預期例外以 `console.error` 只記錄事件名稱與錯誤類型；**不記錄 payload 或答案內容**。送出成功不寫 log（課堂上 30 人送出會洗版，且無診斷價值）。
- **Rationale**: 原則 3；與 001 一致。

## R9. 提供給 004 的查詢方法

- **Decision**:
  - `getResults()`：`phase !== 'ENDED'` 回傳 `null`；否則依 `questions` 順序回傳 `[{ number, winner: { group, answer } | null }]`。
  - `getExportData()`：`phase !== 'ENDED'` 回傳 `null`；否則回傳 `{ sheet: {...}, cells: [{ answerCell: { row, col }, answer }] }`，只含有勝者的題目，依題目順序。
  - 兩者都回傳全新的物件（複本）。
- **Rationale**: interfaces 4.3；004 由組員 B 實作，形狀必須完全一致。

## R10. 測試策略

- **Decision**:
  - `test/buzz.test.js`（interfaces 2.2 指定的 003 測試檔）同時涵蓋 `Activity` 的 003 方法與 `buzz.js` 的事件處理；以內建於檔案中的假 socket／假 ctx 測試（不另建 helper 檔，避免被 `node --test` 當成測試檔；同 001 的做法）。
  - 判定正確性：以 30 組各送同一題、交錯送多題的情境驗證勝者恰為第一筆（SC-003）。
  - 可見範圍：檢查第 2 組收到的 `group:state` 與 ack 中不含第 3 組任何資訊，且「勝出時」與「後到時」的 ack 結構完全相同（SC-004、FR-006）。
  - 端對端（真實 server + Socket.IO client）以 quickstart 與暫存腳本驗證，同 001。
- **Rationale**: 原則 4；不新增套件（interfaces 1.2）。
