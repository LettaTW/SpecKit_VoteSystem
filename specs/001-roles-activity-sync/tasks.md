---

description: "001 角色與活動階段同步的任務清單"
---

# Tasks：角色與活動階段同步

**Input**: `specs/001-roles-activity-sync/` 的 plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**藍圖**: `diagrams/001-component.png`、`diagrams/001-class.png`、`diagrams/001-sequence.png`（憲章原則 1）

**Tests**: 納入。憲章原則 4 要求每個功能至少一個正常案例與一個邊界案例測試；測試以 `node:test` 撰寫，先寫並確認失敗，再實作。

**Organization**: 依 spec.md 的 User Story 分組。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行（不同檔案、不依賴未完成的任務）
- **[Story]**: US1–US4，對應 spec.md
- 路徑皆相對於 repo 根目錄（單一專案結構，見 plan.md）

---

## Phase 1: Setup（共用基礎）

**Purpose**: 建立 interfaces 2.2 規定由 001 一次建好的骨架，讓 002–004 只需修改自己主責的檔案。

- [X] T001 建立 `package.json`：`name`、`private: true`、`engines.node ">=22"`、CommonJS（不設 `type: module`）、`scripts.start = "node --env-file-if-exists=.env src/server.js"`、`scripts.test = "node --test"`、dependencies `express@^5.3.0`、`socket.io@^4.8.4`、`googleapis@^190.0.0`（research R1）
- [X] T002 執行 `npm install` 產生 `package-lock.json`，確認 `npm test` 可執行（此時 0 個測試）
- [X] T003 [P] 建立 `.env.example`（只含 `GOOGLE_APPLICATION_CREDENTIALS=./credentials/service-account.json` 與 `PORT=3000`），並確認 `.gitignore` 含 `node_modules/`、`credentials/`、`.env`、`plantuml.jar`
- [X] T004 [P] 建立空殼 `src/features/import.js`、`src/features/buzz.js`、`src/features/export.js`，內容皆為 `module.exports = {};`（contracts/server-ctx.md）
- [X] T005 [P] 建立空檔 `public/teacher-import.js`、`public/import.css`、`public/teacher-monitor.js`、`public/student-buzz.js`、`public/buzz.css`、`public/teacher-export.js`、`public/results.js`、`public/export.css`（interfaces 2.2）

---

## Phase 2: Foundational（所有 User Story 的前提）

**Purpose**: 狀態機骨架、伺服器接線、事件處理的共用包裝。

**⚠️ CRITICAL**: 完成前不能開始任何 User Story。

- [X] T006 [P] 在 `test/activity.test.js` 撰寫初始狀態測試：`phase === 'NOT_IMPORTED'`、`groupCount === null`、`getPhaseSnapshot()` 回傳 `{ phase, groupCount, questionNumbers: [] }`、修改回傳值不影響內部狀態、`PHASES` 為凍結物件、`new Activity()` 與 `new Activity({ onPhaseChange })` 都可建立（contracts/activity.md）
- [X] T007 在 `src/activity.js` 建立 `PHASES` 與 `Activity` 類別骨架：建構子 `constructor({ onPhaseChange } = {})` 保存可選的通知函式，並提供內部 `setPhase(to)`（改變階段後若有 `onPhaseChange` 則呼叫 `(from, to)`；`activity.js` 不得呼叫 `console`，research R9）；欄位依 `data-model.md` 的 `Activity.phase`、`Activity.groupCount`、`Activity.sheet`、`Activity.questions`、`Activity.submissions` 初始化；實作 `getPhaseSnapshot()`（`questionNumbers` 由 `Activity.questions` 衍生、回傳複本）；建立內部 `ok(data)`、`fail(code, message)` 輔助函式與錯誤訊息常數（data-model.md「錯誤訊息」）；匯出 `{ Activity, PHASES }`
- [X] T008 [P] 在 `test/server.test.js` 撰寫測試：以 `createHub({ activity, modules, listAll, listRoom })`（`createServer` 內部使用的核心，可注入假連線）注入假模組，確認 `publishAll()` 對每個連線依模組順序呼叫 `emitState`、每次呼叫前重新計算 `audience`（前一個模組修改 `socket.data.group` 後，下一個模組看到新值）、模組可省略任何函式（contracts/server-ctx.md、research R4、R5）
- [X] T009 實作 `src/server.js`：`createServer({ modules } = {})` 預設依序載入 `roles → import → buzz → export`；建立 `new Activity({ onPhaseChange: (from, to) => console.log(\`[activity] ${from} → ${to}\`) })`（research R9）、`express.json()`、`express.static(path.join(__dirname, '..', 'public'))`（不依賴啟動時的目前目錄）、Socket.IO；`connection` 時設定 `socket.data = { role:'guest', group:null }`（`data-model.md` 連線狀態 `role`、`group`）→ 呼叫各模組 `registerSocket` → `emitAllTo(socket)`；`ctx.publishAll / publishTeacher / publishGroup` 以 `adapter.rooms` 同步走訪（research R4）；另提供 001 內部用的 `ctx.emitTo(socket)`（對單一連線依序執行所有模組 `emitState`，contracts/server-ctx.md）；回傳 `{ app, httpServer, io, activity, ctx }`；僅 `require.main === module` 時 `listen(process.env.PORT || 3000)` 並印出網址
- [X] T010 [P] 在 `test/roles.test.js` 建立假 socket／假 ctx 測試工具（記錄 `join`、`leave`、`emit`，可觸發已註冊事件並取得 ack 結果；ctx 含真的 `Activity`，並記錄 `publishAll()` 呼叫次數與 `emitTo(socket)` 的呼叫對象，`emitTo` 會實際呼叫 `roles.emitState` 讓假 socket 收到 `phase`），並撰寫共用行為測試：沒有 ack 的事件不拋錯；payload 為 `null` 或字串 → `INVALID_INPUT`；處理器拋出例外 → `INTERNAL_ERROR`（contracts/socket-events.md）
- [X] T011 在 `src/features/roles.js` 建立模組骨架：事件包裝函式 `handle(socket, name, fn)`（`typeof ack !== 'function'` 時忽略、payload 必須是物件否則 `INVALID_INPUT`、`try/catch` 回 `INTERNAL_ERROR` 並以 `console.error` 只印事件名稱與錯誤類型，research R9）；`emitState(socket, audience, ctx)` 送出 `phase`（`activity.getPhaseSnapshot()`）
- [X] T012 [P] 建立 `public/style.css`：全站共用樣式（版面、按鈕、停用狀態、錯誤訊息區、`[hidden]` 隱藏）

**Checkpoint**: `npm test` 中 T006、T008、T010 的測試通過；`npm start` 可啟動，瀏覽器連線後 DevTools 可看到收到 `phase`。

---

## Phase 3: User Story 1 - 以角色進入系統（Priority: P1）🎯 MVP

**Goal**: 入口頁選角色，老師／學生進入不同介面，不需密碼；非老師連線不能執行老師操作。

**Independent Test**: 開 `/` 分別點「老師」「學生」，進入不同頁面且無密碼；guest 送 `teacher:start` 收到 `NOT_TEACHER`。

### Tests for User Story 1

- [X] T013 [P] [US1] 在 `test/roles.test.js` 撰寫測試：`teacher:join` 成功後 `socket.data.role === 'teacher'`、`group === null`、加入 `teacher` room、ack `{ ok:true, data:{} }`、ack 之後該連線收到 `phase`；guest 送 `teacher:start`、`teacher:end`、`teacher:setGroupCount` → `NOT_TEACHER` 且 `publishAll` 未被呼叫

### Implementation for User Story 1

- [X] T014 [US1] 在 `src/features/roles.js` 實作 `teacher:join`（寫入 `data-model.md` 連線狀態 `role`、`group`；離開原 group room、加入 `teacher` → ack → `ctx.emitTo(socket)`）與共用的 `requireTeacher(socket)` 檢查（`NOT_TEACHER`）
- [X] T015 [P] [US1] 建立 `public/index.html`：標題與兩個連結「我是老師」→ `/teacher.html`、「我是學生」→ `/student.html`，無任何輸入欄位（contracts/frontend.md）
- [X] T016 [P] [US1] 建立 `public/teacher.html`：六個容器 `setup-section`、`import-section`、`control-section`、`monitor-section`、`results-section`、`export-section`（皆 `hidden`）、錯誤訊息區，以及 contracts/frontend.md 規定順序的 `<link>`／`<script>`
- [X] T017 [P] [US1] 建立 `public/student.html`：四個容器 `group-section`、`waiting-section`、`answer-section`、`results-section`（皆 `hidden`）、錯誤訊息區，以及規定順序的 `<link>`／`<script>`
- [X] T018 [US1] 建立 `public/teacher.js`：IIFE；`io()` 建立唯一連線；`window.app = { socket, state:{ phase:null, group:null }, showError }`（`data-model.md` 前端狀態 `phase`、`group`；`showError` 以 `textContent` 顯示 `error.message`）；最先註冊 `socket.on('phase')` 更新 `app.state.phase`；每次 `connect` 送 `socket.emit('teacher:join', {}, ack)`（**必須附 ack callback**，否則伺服器會忽略此事件，contracts/socket-events.md），ack 失敗時 `app.showError(ack.error)`
- [X] T019 [US1] 建立 `public/student.js` 基本結構：IIFE；`io()`；`window.app`（同上）；最先註冊 `socket.on('phase')` 更新 `app.state.phase`

**Checkpoint**: US1 可獨立驗收（quickstart.md US1）。

---

## Phase 4: User Story 2 - 老師設定組數、學生選擇組別（Priority: P1）

**Goal**: 老師在搶答前設定正整數組數；學生從 1..N 選組，同組多人；組數未設定不能選組；調小組數時超出者退回選組；重新整理保留組別。

**Independent Test**: quickstart.md US2 的 5 個步驟。

### Tests for User Story 2

- [ ] T020 [P] [US2] 在 `test/activity.test.js` 撰寫 `setGroupCount` 測試：1、6、1000 成功並回傳 `{ groupCount }`；READY 可重複設定；0、-1、2.5、`'6'`、`NaN`、`null` → `INVALID_GROUP_COUNT` 且組數不變；ANSWERING、ENDED → `INVALID_PHASE` 且組數不變（檢查順序：階段優先）
- [ ] T021 [P] [US2] 在 `test/roles.test.js` 撰寫測試：`teacher:setGroupCount` 缺 `count` → `INVALID_INPUT`；成功時 ack 後 `publishAll` 呼叫一次、失敗時不呼叫；`student:joinGroup` 組數未設定 → `GROUP_COUNT_NOT_SET`；0、N+1、2.5、`'3'` → `INVALID_GROUP`；成功時離開舊 room、加入 `group:<n>`、`socket.data = { role:'student', group }`；組數 6 → 4 後第 5 組學生在 `emitState` 中被清除組別並離開 `group:5`、收到 `phase.groupCount === 4`，第 3 組不受影響

### Implementation for User Story 2

- [ ] T022 [US2] 在 `src/activity.js` 實作 `setGroupCount(count)`，遵守 `data-model.md` 的 `Activity.groupCount` 驗證規則與檢查順序（research R2）
- [ ] T023 [US2] 在 `src/features/roles.js` 實作 `teacher:setGroupCount`（`requireTeacher` → `activity.setGroupCount` → ack → 成功時 `ctx.publishAll()`）
- [ ] T024 [US2] 在 `src/features/roles.js` 實作 `student:joinGroup`（依 `data-model.md` 的選組驗證規則；寫入連線狀態 `role`、`group`；離開舊 room → 加入 `group:<n>` → ack → `ctx.emitTo(socket)`）
- [ ] T025 [US2] 在 `src/features/roles.js` 的 `emitState` 前段實作 `evictIfOutOfRange(socket, activity)`：學生的連線狀態 `group`（`data-model.md`）超出 `Activity.groupCount` 或組數為 `null` 時，清除 `group` 並離開 room（research R5）
- [ ] T026 [US2] 在 `public/teacher.js` 實作 `setup-section`：組數輸入框（`type="number" min="1" step="1"`）、「設定組數」按鈕、目前組數顯示；空白送 `null`，否則送 `Number(value)`（research R2）；ack 失敗用 `app.showError`；依 `phase` 在 ANSWERING／ENDED 停用（research R8）
- [ ] T027 [US2] 在 `public/student.js` 實作 `group-section`：組數為 `null` 顯示「老師尚未開放選組」；否則產生「第 1 組」…「第 N 組」選單與「加入」按鈕，重繪時保留目前選擇（FR-024）；`app.state.group === null` 時任何階段都顯示（research R7、Clarifications Q2）
- [ ] T028 [US2] 在 `public/student.js` 實作選組流程：送 `socket.emit('student:joinGroup', { group: n }, ack)`（附 ack callback）→ 成功時 `app.state.group = n`、寫入 `data-model.md` 前端狀態 `sessionStorage['group']`、發出 `group-changed` → 失敗用 `app.showError`；收到 `phase` 時若記住的組別超出 `groupCount` 或組數為 `null`，清除 `sessionStorage`、`app.state.group = null`、發出 `group-changed`（`data-model.md` 前端狀態 `group`）
- [ ] T029 [US2] 在 `public/student.js` 實作 `waiting-section`：已選組且階段為 NOT_IMPORTED／READY 時顯示「第 x 組，等待老師開始搶答」；ANSWERING／ENDED 且已選組時，`group-section` 與 `waiting-section` 都隱藏（research R7）

**Checkpoint**: US1、US2 皆可獨立驗收。

---

## Phase 5: User Story 3 - 老師開始與結束搶答（Priority: P1）

**Goal**: 四階段狀態機；只允許合法切換，非法切換顯示原因；結束前確認；提供 002 使用的 `checkCanImport`／`importSheet`。

**Independent Test**: 在每個階段嘗試開始／結束，只有合法切換成功；結束時取消確認則階段不變。

### Tests for User Story 3

- [ ] T030 [P] [US3] 在 `test/activity.test.js` 撰寫測試：`checkCanImport` 僅 NOT_IMPORTED、READY 成功；`importSheet` NOT_IMPORTED → READY 並回傳 `{ questionNumbers }`，且 `onPhaseChange` 收到 `('NOT_IMPORTED', 'READY')`；重新匯入時收到 `('READY', 'READY')`；失敗時不呼叫 `onPhaseChange`；READY 重新匯入取代題目、清空 submissions、保留組數；sheet 或 questions 格式錯誤（空陣列、題號重複、非整數座標、缺 `sheetTitle`）→ `INVALID_INPUT` 且狀態不變；ANSWERING、ENDED → `INVALID_PHASE`
- [ ] T031 [P] [US3] 在 `test/activity.test.js` 撰寫測試：`start` READY + 組數 → ANSWERING；NOT_IMPORTED → `INVALID_PHASE`；READY 無組數 → `GROUP_COUNT_NOT_SET`；ANSWERING、ENDED → `INVALID_PHASE`；`end` ANSWERING → ENDED；NOT_IMPORTED、READY、ENDED → `INVALID_PHASE`；每個失敗案例都確認 `getPhaseSnapshot()` 不變且 `onPhaseChange` 未被呼叫；成功的 `start`／`end` 各通知一次
- [ ] T032 [P] [US3] 在 `test/roles.test.js` 撰寫測試：老師 `teacher:start`／`teacher:end` 成功時 ack 後 `publishAll` 呼叫一次；Activity 回傳失敗時 ack 帶相同 `error` 且 `publishAll` 未被呼叫

### Implementation for User Story 3

- [ ] T033 [US3] 在 `src/activity.js` 實作 `checkCanImport()` 與 `importSheet({ sheet, questions })`：遵守 `data-model.md` 的 `Activity.phase` 轉移表，以及 `Activity.sheet`、`Activity.questions` 的驗證規則（research R11）；成功時重設 `Activity.submissions` 為新的空 `Map`，`Activity.groupCount` 保留，並以 `setPhase('READY')` 改變階段（觸發 `onPhaseChange`）
- [ ] T034 [US3] 在 `src/activity.js` 實作 `start()`、`end()`：遵守 `data-model.md` 的 `Activity.phase` 轉移表與錯誤訊息；成功時以 `setPhase()` 改變階段（觸發 `onPhaseChange`，research R9）
- [ ] T035 [US3] 在 `src/features/roles.js` 實作 `teacher:start`、`teacher:end`（`requireTeacher` → Activity 方法 → ack → 成功時 `ctx.publishAll()`）
- [ ] T036 [US3] 在 `public/teacher.js` 實作 `control-section`：目前階段的繁中名稱（data-model.md 第 4 節）、「開始搶答」（僅 READY 啟用）、「結束搶答」（僅 ANSWERING 啟用，送出前 `window.confirm('結束後學生將無法再作答，確定要結束搶答嗎？')`，取消則不送出；FR-019a）；ack 失敗用 `app.showError`

**Checkpoint**: US1–US3 皆可獨立驗收。

---

## Phase 6: User Story 4 - 階段即時同步給所有連線者（Priority: P2）

**Goal**: 階段與組數變更即時推送給所有連線；新連線、重新整理、重新連線立即取得目前狀態，學生自動回到原組別。

**Independent Test**: quickstart.md US4 的 3 個步驟。

### Tests for User Story 4

- [ ] T037 [P] [US4] 在 `test/server.test.js` 撰寫測試：新連線（假 socket 經 `connection` 流程）在任何模組 `emitState` 之前已設定 `socket.data = { role:'guest', group:null }`，且立即收到 `phase`；`publishTeacher()` 只走訪 `teacher` room、`publishGroup(n)` 只走訪 `group:<n>` room
- [ ] T038 [P] [US4] 在 `test/roles.test.js` 撰寫測試：`phase` payload 只含 `phase`、`groupCount`、`questionNumbers` 三個鍵（不含 `sheet`、`answerCell`、作答資料；FR-021）

### Implementation for User Story 4

- [ ] T039 [US4] 在 `public/student.js` 實作自動重新加入：每次 `connect` 時若 `data-model.md` 前端狀態 `sessionStorage['group']` 有值，則送 `socket.emit('student:joinGroup', { group }, ack)`（附 ack callback）；失敗時清除 `sessionStorage`、`app.state.group = null`、發出 `group-changed`、回到選組畫面（`data-model.md` 前端狀態 `group`；FR-013）
- [ ] T040 [US4] 檢查 `public/teacher.js`、`public/student.js` 的 `phase` 處理：收到內容相同的 `phase` 時不清除輸入框內容與選單選擇（FR-024）；多個老師分頁皆依 `phase` 更新按鈕狀態

**Checkpoint**: 全部 User Story 可獨立驗收。

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T041 [P] 建立 `README.md`：功能簡介、需求（Node ≥ 22）、`npm install`／`npm test`／`npm start`、開啟 `http://localhost:3000`；並保留 002（Service Account 設定）、003、004 的章節標題供各自補充（FR-026）
- [ ] T042 執行 `npm test`，記錄實際指令與完整輸出（憲章原則 4）；失敗則修正後重跑
- [ ] T043 依 `specs/001-roles-activity-sync/quickstart.md` 手動驗收 US1–US4：US1、US2 用 `npm start`，US3、US4 用 quickstart 的「示範啟動」指令；US4 至少開 10 個學生分頁，目測切換在 1 秒內（SC-002、SC-003）；記錄每一步的結果
- [ ] T044 圖表一致性驗證（憲章原則 1）：逐項比對 `diagrams/001-class.puml` 的方法與欄位、`001-sequence.puml` 的事件與 ack／publishAll 順序、`001-component.puml` 的模組關係與程式碼；不一致時以程式或圖表擇一修正，並執行 `java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"` 重轉 PNG
- [ ] T045 [P] 機敏資料檢查（憲章原則 3）：`git ls-files` 確認沒有 `.env`、`credentials/`；`git grep -n "private_key"` 無結果；確認錯誤訊息與 log 不含 payload 或路徑
- [ ] T046 告知組員 B（並記錄在 PR 描述中）：spec Clarifications Q2 決定「已結束」時未選組的學生須先選組，因此 004 的 `public/results.js` 須在 `app.state.group !== null` 時才顯示 `results-section`（學生端）並監聽 `group-changed`；詢問 B 是否要把此規則寫入 `docs/interfaces.md` 7.2（需雙方同意後由提出者修改）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：無依賴。T002 依賴 T001。
- **Foundational（Phase 2）**：依賴 Setup；阻擋所有 User Story。T007 依賴 T006（先寫測試）；T009 依賴 T007、T008；T011 依賴 T010。
- **US1（Phase 3）**：依賴 Foundational。
- **US2（Phase 4）**：依賴 US1 的 T014（`requireTeacher`）、T018、T019（`window.app`）。
- **US3（Phase 5）**：依賴 US1 的 T014、T018；與 US2 的伺服器端可平行，但 T036 與 T026 同檔（`public/teacher.js`），需依序。
- **US4（Phase 6）**：依賴 US2（選組、`sessionStorage`）與 US3（階段變更）。
- **Polish（Phase 7）**：依賴所有 User Story。

### 同檔案的依序關係

- `src/activity.js`：T007 → T022 → T033 → T034
- `src/features/roles.js`：T011 → T014 → T023 → T024 → T025 → T035
- `public/teacher.js`：T018 → T026 → T036 → T040
- `public/student.js`：T019 → T027 → T028 → T029 → T039 → T040
- `test/activity.test.js`：T006 → T020 → T030 → T031
- `test/roles.test.js`：T010 → T013 → T021 → T032 → T038
- `test/server.test.js`：T008 → T037

### Within Each User Story

- 測試先寫並確認失敗 → Activity → roles.js → 前端
- 每個 Story 完成後在 Checkpoint 驗收再進入下一個

---

## Parallel Examples

```text
# Phase 1：T003、T004、T005 可同時進行
# Phase 2：T006、T008、T010、T012 可同時撰寫（不同檔案）
# US1：T015、T016、T017（三個 HTML）可同時進行
# US2：T020（activity.test.js）與 T021（roles.test.js）可同時撰寫
# US3：T030/T031（activity.test.js，同檔依序）與 T032（roles.test.js）可同時進行
# Polish：T041 與 T045 可同時進行
```

---

## Implementation Strategy

### MVP First

1. Phase 1 Setup → Phase 2 Foundational
2. Phase 3 US1 → 驗收角色進入
3. US1 單獨不足以進行課堂活動；實際可用的最小範圍是 **US1 + US2 + US3**（三者皆 P1）

### Incremental Delivery

1. Setup + Foundational → 骨架可 `npm start`，可先推送讓組員 B 基於骨架開發 002
2. + US1 → + US2 → + US3 → 每步 `npm test` 通過並 commit
3. + US4 → 即時同步與重連
4. Polish → 開 PR 合併到 `main`

### 與組員 B 的協作

- Phase 1 完成並合併到 `main` 後，002–004 的空殼檔案即存在，B 可開始在自己的檔案上工作。
- 告知 B：004 的 `results.js` 需在 `app.state.group !== null` 時才顯示結果（spec Clarifications Q2）。

---

## Notes

- [P] = 不同檔案且無未完成的依賴
- 每完成一個任務或一組相關任務就 commit
- 錯誤訊息文字以 data-model.md 為準；測試以 `error.code` 比對，不比對 `message` 全文
- 避免修改 002–004 主責的檔案（interfaces 2.2）
- FR-018 後半「只在搶答中接受作答、已結束不接受答案」由 003 的 `Activity.submit` 以 `INVALID_PHASE` 實作；001 只定義階段。003 的 tasks.md 須包含「ENDED 時送出被拒」的測試
