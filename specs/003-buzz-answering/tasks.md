---

description: "003 作答送出與勝者判定的任務清單"
---

# Tasks：作答送出與勝者判定

**Input**: `specs/003-buzz-answering/` 的 plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**藍圖**: `diagrams/003-component.png`、`diagrams/003-class.png`、`diagrams/003-sequence.png`（憲章原則 1）

**Tests**: 納入。憲章原則 4 要求每個功能至少一個正常案例與一個邊界案例測試；先寫測試並確認失敗，再實作。所有 003 測試放在 `test/buzz.test.js`（interfaces 2.2）。

**Organization**: 依 spec.md 的 User Story 分組。只修改 plan.md 列出的 003 檔案，不修改 001 主責檔案。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行（不同檔案、不依賴未完成的任務）
- **[Story]**: US1–US4，對應 spec.md
- 路徑皆相對於 repo 根目錄

---

## Phase 1: Setup

**Purpose**: 確認基準並建立 003 的測試檔。

- [X] T001 確認目前在 `003-buzz-answering` 分支、`.specify/feature.json` 指向 `specs/003-buzz-answering`，且 `npm test` 基準為 49 項全數通過（001 的測試）
- [X] T002 建立 `test/buzz.test.js` 的測試工具（直接寫在該檔內，不另建 helper 檔，research R10）：假 socket（記錄 `emit`，可觸發已註冊事件並取得 ack）、假 ctx（含真的 `Activity`，記錄 `publishAll`／`publishTeacher`／`publishGroup(n)` 呼叫順序與參數）、`answeringActivity({ groupCount = 6, questions = 1..6 })` 建立「搶答中」的 Activity、`studentSocket(ctx, group)` 建立 `socket.data = { role:'student', group }` 並註冊 buzz 事件

---

## Phase 2: Foundational

**Purpose**: 錯誤訊息與 `buzz.js` 事件處理骨架，所有 User Story 共用。

**⚠️ CRITICAL**: 完成前不能開始任何 User Story。

- [X] T003 在 `test/buzz.test.js` 撰寫共用事件處理測試：沒有 ack 的 `student:submit` 不拋錯、不改狀態；payload 為 `null`、字串、陣列 → `INVALID_INPUT`；`questionNumber: '1'`、缺 `answer`、`answer: 5` → `INVALID_INPUT`；處理器拋出例外 → `INTERNAL_ERROR` 且 log 不含 payload（以 `t.mock.method(console, 'error')` 檢查參數）（contracts/socket-events.md）
- [X] T004 在 `src/activity.js` 的 `MESSAGES` 加入 003 錯誤訊息（`data-model.md`「錯誤訊息」：`INVALID_PHASE`（不在搶答中）、`INVALID_GROUP`、`UNKNOWN_QUESTION`、`EMPTY_ANSWER`、`ALREADY_SUBMITTED`），不修改 001 既有訊息
- [X] T005 以完整模組取代 `src/features/buzz.js` 空殼：檔頭註解說明主責 003；實作 `handle(socket, event, fn)`（沒有 ack 忽略、payload 非物件 `INVALID_INPUT`、`try/catch` 回 `INTERNAL_ERROR` 並只記錄事件名稱與錯誤類型，research R3、R8）；`registerSocket` 註冊 `student:submit`，先檢查 `questionNumber` 為 number、`answer` 為 string（否則 `INVALID_INPUT`，research R2），通過後呼叫 `ctx.activity.submit({ group: socket.data.group, questionNumber, answer })` 並將其結果作為 ack 回傳（推送於 T011 加入）；`emitState` 暫為空函式；匯出 `{ registerSocket, emitState }`

**Checkpoint**: T003 的 `INVALID_INPUT`／忽略／例外測試通過；`npm test` 中 001 的 49 項仍通過。

---

## Phase 3: User Story 1 - 學生以組別送出答案（Priority: P1）🎯 MVP

**Goal**: 搶答中學生以組別送出答案；五種拒絕情況；每組每題一次；同組成員同步；Enter 送出且不跳確認。

**Independent Test**: 示範啟動後兩個第 2 組分頁，一人送出第 1 題，兩邊都顯示已送出；另一人再送被拒（quickstart US1）。

### Tests for User Story 1

- [X] T006 [US1] 在 `test/buzz.test.js` 撰寫 `Activity.submit` 測試：成功回傳 `{ ok:true, data:{ questionNumber, answer } }` 且答案 trim（`' CPU '` → `'CPU'`）、`receivedAt` 為 number；五種錯誤各自驗證 code 與狀態不變——非搶答中（未匯入、準備中、已結束）、`group` 為 0／7／`null`／2.5、題號 99／`'1'`／`1.5`、答案 `''`／`'   '`／`'　\n\t'`／非字串、同組重送；同時違反多項時回傳最前面的錯誤（已結束＋空白 → `INVALID_PHASE`；未選組＋空白 → `INVALID_GROUP`）（contracts/activity.md）
- [X] T007 [US1] 在 `test/buzz.test.js` 撰寫 `getGroupState` 測試：回傳 `{ group, submissions:[{ questionNumber, answer }] }`，依題目順序、只含該組、不含 `receivedAt`；未送出任何題目時 `submissions: []`；修改回傳值不影響內部狀態
- [X] T008 [US1] 在 `test/buzz.test.js` 撰寫 `student:submit` 事件測試：成功時 ack 後依序呼叫 `publishTeacher()` 一次、`publishGroup(該組)` 一次、`publishAll` 零次；失敗（例如空白）時三者皆未呼叫；payload 夾帶 `group: 9` 被忽略、以 `socket.data.group` 為準；未選組學生（`{ role:'student', group:null }`）與老師連線（`{ role:'teacher', group:null }`）送出 → 皆為 `INVALID_GROUP` 且不推送（FR-003 第 2 項）；`emitState` 對 `{ role:'student', group:2 }` 送出 `group:state` 且 `payload.group === 2`

### Implementation for User Story 1

- [X] T009 [US1] 在 `src/activity.js` 實作 `submit({ group, questionNumber, answer })`：依 `data-model.md` 第 2 節「Activity.submit 驗證規則」的順序檢查；成功時 append 符合 `data-model.md` 的 `Submission.group`、`Submission.answer`（trim 後）、`Submission.receivedAt`（`Date.now()`）的物件至 `Activity.submissions` 對應題號的陣列（不存在則建立）；檢查與寫入為同步程式碼，中間不得 `await`（research R1）；回傳不透露是否勝出
- [X] T010 [US1] 在 `src/activity.js` 實作 `getGroupState(group)`，回傳形狀依 `data-model.md` 第 3 節 `GroupState`（複本）
- [X] T011 [US1] 在 `src/features/buzz.js` 完成 `student:submit`：以 `socket.data.group` 呼叫 `ctx.activity.submit` → ack → 成功時 `ctx.publishTeacher()`、`ctx.publishGroup(group)`（不得 `publishAll`，research R4）；`emitState` 加入學生分支：`audience.role === 'student' && Number.isInteger(audience.group)` 時送出 `group:state`
- [X] T012 [US1] 以完整內容取代 `public/student-buzz.js` 空檔（IIFE，只用 `window.app`）：依 contracts/frontend.md「student-buzz.js」實作 `#answer-section` 顯示條件、依 `phase.questionNumbers` 建立每題一列（題號不變時不重建 DOM，保留輸入，FR-022）、已送出題目以 `textContent` 顯示「已送出：<答案>」並隱藏輸入、送出按鈕與 Enter 送出（排除 `event.isComposing` 與 `keyCode === 229`，research R6）、不跳確認（FR-025）、送出中停用該題輸入框與按鈕、ack 失敗時解除停用並 `app.showError`、ack 成功時立即將 `ack.data` 寫入 `submitted` 並重繪（之後的 `group:state` 以伺服器資料為準覆蓋）；維護 `data-model.md` 第 5 節前端狀態 `submitted`、`pending`
- [X] T013 [US1] 在 `public/student-buzz.js` 處理 `group:state`（`payload.group !== app.state.group` 時忽略）與 `group-changed`（清空 `submitted`、`pending` 並重繪）
- [X] T014 [P] [US1] 以作答區樣式取代 `public/buzz.css` 空檔：只使用 `#answer-section` 底下的選擇器；每題一列（題號、輸入框、按鈕排列，手機寬度可換行）、已送出狀態樣式

**Checkpoint**: US1 測試通過；示範啟動後可依 quickstart US1 第 1–5 步驗收。

---

## Phase 4: User Story 2 - 每題最早送出者勝出（Priority: P1）

**Goal**: 依接收順序判定勝者、後到仍接受、各題獨立；提供 004 的結果與匯出資料。

**Independent Test**: 第 3 組先送第 1 題、第 1 組後送；第 1 組先送第 2 題；結束後 `getResults` 為第 1 題第 3 組、第 2 題第 1 組、其餘 `null`。

### Tests for User Story 2

- [X] T015 [US2] 在 `test/buzz.test.js` 撰寫勝者判定測試：先送者為 `submissions.get(q)[0]`；後到者被接受並 append 在後；各題獨立；勝者在後續送出後不變；30 組依序送同一題時恰一個勝者且為第一筆、每組各一筆；勝出與後到的 `submit` 回傳結構與鍵完全相同（只差答案內容）
- [X] T016 [US2] 在 `test/buzz.test.js` 撰寫 `getResults`／`getExportData` 測試：未匯入、準備中、搶答中皆回傳 `null`；已結束時 `getResults` 依題目順序、無人作答為 `winner: null`、勝者為第一筆；`getExportData` 含 sheet 複本、`cells` 只含有勝者的題目且依題目順序、`answer` 為勝者答案、不含後到答案；修改回傳值不影響內部狀態

### Implementation for User Story 2

- [X] T017 [US2] 在 `src/activity.js` 實作 `getResults()` 與 `getExportData()`，回傳形狀依 `data-model.md` 第 3 節 `Results`、`ExportData`（只在 `Activity.phase === 'ENDED'` 時有資料，其餘 `null`；皆為複本，research R9）

**Checkpoint**: US1、US2 測試通過。

---

## Phase 5: User Story 3 - 結束前學生看不到其他組（Priority: P1）

**Goal**: 學生端收到的所有資料只含本組；送出成功不推送給其他組；ack 不透露勝負。

**Independent Test**: 第 3 組搶下第 1 題後，第 2 組收到的所有 `emit` 與 ack 中沒有第 3 組任何資訊（quickstart US3）。

### Tests for User Story 3

- [X] T018 [US3] 在 `test/buzz.test.js` 撰寫可見範圍測試：第 3 組送出第 1 題後，第 2 組連線（經 `emitState`）收到的 `group:state` 不含第 3 組答案、`JSON.stringify` 後找不到第 3 組的答案字串；第 2 組隨後送出第 1 題的 ack 與「沒有人送過時」的 ack 結構相同；guest 與 `{ role:'student', group:null }` 經 `emitState` 收不到任何事件；學生連線收不到 `teacher:state`
- [X] T019 [US3] 在 `test/buzz.test.js` 撰寫推送對象測試：送出成功時 `publishGroup` 的參數只有送出者的組別（不含其他組），且未呼叫 `publishAll`

### Implementation for User Story 3

- [X] T020 [US3] 檢查 `src/features/buzz.js` 的 `emitState`（T011 已以 `Number.isInteger(audience.group)` 判斷）：確認 guest、未選組、老師以外的連線不會收到任何作答資料；ack 只回傳 `activity.submit` 的 `data`，不附加任何欄位（FR-006、FR-011～013）

**Checkpoint**: US1–US3 測試通過。

---

## Phase 6: User Story 4 - 老師即時監看（Priority: P2）

**Goal**: 老師端即時顯示每題勝出組別與答案（醒目），後到答案小字收合並保持展開狀態。

**Independent Test**: 三組依序送出第 1 題，老師端醒目顯示第一組勝出，點開後依序列出另兩組（quickstart US4）。

### Tests for User Story 4

- [X] T021 [US4] 在 `test/buzz.test.js` 撰寫 `getTeacherState` 測試：形狀依 `data-model.md` 第 3 節 `TeacherState`；依題目順序包含所有題目（無作答 `submissions: []`）；每題依接收順序；未匯入時 `questions: []`；回傳複本
- [X] T022 [US4] 在 `test/buzz.test.js` 撰寫老師推送測試：`emitState` 對 `{ role:'teacher', group:null }` 送出 `teacher:state` 且不送 `group:state`；結束後仍送出 `teacher:state` 且保留所有作答

### Implementation for User Story 4

- [X] T023 [US4] 在 `src/activity.js` 實作 `getTeacherState()`（`data-model.md` 第 3 節 `TeacherState`，複本）
- [X] T024 [US4] 在 `src/features/buzz.js` 的 `emitState` 加入老師分支：`audience.role === 'teacher'` 時送出 `teacher:state`
- [X] T025 [US4] 以完整內容取代 `public/teacher-monitor.js` 空檔（IIFE，只用 `window.app`）：依 contracts/frontend.md「teacher-monitor.js」實作 `#monitor-section` 顯示條件（搶答中、已結束）、每題區塊（勝出醒目、尚無作答）、後到答案以 `<details>`／`<summary>`「另有 N 組作答」收合並依序列出「第 k 位：第 y 組 — 答案」；維護 `data-model.md` 第 5 節前端狀態 `latest`、`expanded`，重繪時還原展開狀態並監聽 `toggle`（FR-016、FR-016a）；所有文字以 `textContent` 設定
- [X] T026 [US4] 在 `public/buzz.css` 加入監看區樣式（只用 `#monitor-section` 底下的選擇器）：勝出醒目（較大字、強調色）、尚無作答淡色、後到答案小字縮排

**Checkpoint**: 全部 User Story 測試通過。

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T027 [P] 在 `README.md` 的「作答與搶答（003）」章節補充：送出規則（不可修改、Enter 送出、輸入法選字不會誤送）、勝者判定方式、老師監看畫面說明；不修改其他章節
- [X] T028 執行 `npm test`，記錄實際指令與完整輸出（憲章原則 4）；001 的 49 項與 003 的新測試須全數通過
- [X] T029 以暫存腳本（不進 repo）啟動真實伺服器並用 Socket.IO 瀏覽器版 client 連線，驗證：30 組同時送出同一題恰一個勝者且為伺服器先收到者；送出後老師與本組 1 秒內收到更新；其他組未收到任何推送；老師按開始搶答後每個已選組學生都收到 `group:state`、老師收到 `teacher:state`（FR-018）；記錄結果（SC-001～SC-004）
- [X] T030 依 `specs/003-buzz-answering/quickstart.md` 在瀏覽器手動驗收 US1–US4 第 1–13 步（含注音輸入法 Enter 不誤送、含 HTML 的答案以純文字顯示），記錄結果
- [X] T031 圖表一致性驗證（憲章原則 1）：逐項比對 `diagrams/003-class.puml` 的方法與前端狀態、`003-sequence.puml` 的 ack → publishTeacher → publishGroup 順序、`003-component.puml` 的模組關係與程式碼；不一致時擇一修正並執行 `java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"` 重轉 PNG
- [X] T032 [P] 機敏資料與範圍檢查：`git ls-files` 無 `.env`、`credentials/`、`sample/`（尚未決定是否納入）；`git grep -n "private_key"` 無結果；`git diff main --stat` 確認只修改 plan.md 列出的 003 檔案與 `specs/003-*`、`diagrams/003-*`
- [X] T033 在 PR 描述中告知組員 B：`Activity.getResults()`、`getExportData()` 已可供 004 使用（形狀依 `docs/interfaces.md` 4.3），並附上 `specs/003-buzz-answering/data-model.md` 第 3 節連結

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：無依賴。
- **Foundational（Phase 2）**：依賴 Setup；阻擋所有 User Story。T005 依賴 T003（先寫測試）、T004。
- **US1（Phase 3）**：依賴 Foundational。
- **US2（Phase 4）**：依賴 US1 的 T009（`submit`）。
- **US3（Phase 5）**：依賴 US1 的 T011（推送）。
- **US4（Phase 6）**：依賴 US1 的 T009、T011；T026 依賴 T014（同檔 `buzz.css`）。
- **Polish（Phase 7）**：依賴所有 User Story。

### 同檔案的依序關係

- `src/activity.js`：T004 → T009 → T010 → T017 → T023
- `src/features/buzz.js`：T005 → T011 → T020 → T024
- `test/buzz.test.js`：T002 → T003 → T006 → T007 → T008 → T015 → T016 → T018 → T019 → T021 → T022
- `public/student-buzz.js`：T012 → T013
- `public/buzz.css`：T014 → T026

### Within Each User Story

- 測試先寫並確認失敗 → `activity.js` → `buzz.js` → 前端
- 每個 Story 完成後在 Checkpoint 驗收再進入下一個

---

## Parallel Examples

```text
# US1：T014（buzz.css）可與 T009–T013 平行
# US4：T025（teacher-monitor.js）與 T023、T024（伺服器端）屬不同檔案，可在 T021、T022 測試完成後平行
# Polish：T027 與 T032 可同時進行
```

（`test/buzz.test.js` 為單一檔案，測試任務需依序撰寫。）

---

## Implementation Strategy

### MVP First

1. Phase 1 Setup → Phase 2 Foundational
2. Phase 3 US1 → 學生可送出答案
3. 課堂可用的最小範圍是 **US1 + US2 + US3**（三者皆 P1）：能送出、判定正確、且不洩漏其他組資訊

### Incremental Delivery

1. Setup + Foundational → 骨架可測
2. + US1 → + US2 → + US3 → 每步 `npm test` 通過並 commit
3. + US4 → 老師監看
4. Polish → 開 PR 合併到 `main`

### 與組員 B 的協作

- US2 完成後，`getResults`／`getExportData` 即可供 004 使用；可在 PR 中告知 B（T033）。
- 002 合併前以示範啟動驗收；002 合併後以實際 Google Sheet 再跑一次 quickstart。

---

## Notes

- [P] = 不同檔案且無未完成的依賴
- 每完成一個 User Story 就 commit；commit 時只 `git add` 003 的檔案，不加入 `sample/`
- 錯誤訊息文字以 data-model.md 為準；測試以 `error.code` 比對
- 不修改 001 主責的檔案（`server.js`、`roles.js`、HTML、`teacher.js`、`student.js`、`style.css`）
