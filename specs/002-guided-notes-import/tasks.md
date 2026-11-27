# 任務清單：Guided Notes 匯入

**Input**: `specs/002-guided-notes-import/` 的 plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**Tests**: 包含。憲章原則 4 要求正常與邊界案例，各合約列有必測案例。每個故事先寫測試、確認失敗，再實作。

**只能修改**: `src/sheets/`、`src/features/import.js`、`public/teacher-import.js`、`public/import.css`、`test/locator.test.js`、`test/import.test.js`、`README.md` 的 002 章節、`specs/002-guided-notes-import/`、`diagrams/002-*`。
不修改其他子功能的程式、`package.json`、`docs/`（plan.md「Project Structure」）。

## Format: `[ID] [P?] [Story] 說明`

- **[P]**: 可平行（不同檔案，且不依賴未完成的任務）
- **[US1]**–**[US3]**: 對應 spec.md 的使用者故事

---

## Phase 1: Setup

- [X] T001 在專案根目錄執行 `npm install` 與 `npm test`，確認既有測試全部通過（規劃時為 87 個），且 `package.json`、`package-lock.json` 沒有變更

---

## Phase 2: Foundational（所有故事的前置）

- [X] T002 建立 `src/sheets/locator.js`：匯出 `HEADER_NUMBER`、`HEADER_ANSWER`、`quoteSheetTitle`（contracts/locator.md），加入模組內部的 `ok`／`fail` 與 data-model.md 第 4 節中屬於定位與網址解析的錯誤訊息；不 `require` 任何模組。`parseSheetUrl`、`locateQuestions` 留待後續任務
- [X] T003 [P] 建立 `test/import.test.js` 的測試工具（直接寫在該檔）：假 Sheets API（`spreadsheets.get`、`spreadsheets.values.get` 回傳 `{ data }`，記錄每次參數，可指定拋錯或永不回應）、假 sheets client、以 `createServer({ modules: [roles, createImportModule({ sheets })] })` 在隨機 port 啟動並於測試後關閉的函式、以內建 `fetch` 呼叫 `POST /api/import` 的函式

**Checkpoint**: 共用常數與測試工具就緒

---

## Phase 3: User Story 1 - 老師貼上網址匯入題目（P1）🎯 MVP

**Goal**: 貼上網址後依標題定位題目，老師端列出題號，活動進入準備中並同步給所有畫面。

**Independent Test**: `npm test` 通過本階段案例；手動以單題範本副本匯入得到 1–6 題、階段「準備中」（quickstart 情境 1–3）。

### Tests（先寫、先失敗）

- [X] T004 [P] [US1] 在 `test/locator.test.js` 撰寫 `parseSheetUrl` 成功案例（contracts/locator.md 表格中回傳 `ok` 的各列；驗證 data-model.md `ParsedUrl.spreadsheetId`、`ParsedUrl.gid`）與 `quoteSheetTitle`（一般名稱、含空格、含 `'`）
- [X] T005 [US1] 在 `test/locator.test.js` 撰寫 `locateQuestions` 的「正常」與「邊界」案例（contracts/locator.md「必測案例」）：單題範本 fixture（標題索引列 3、題號欄 1、作答欄 6、題號索引列 4 起每隔一列到 14）、版面移位、標題含空白、`1.0`／`01`、非純數字略過、題號不連續、多列標題、列長度不一；驗證 `Question.number`、`Question.answerCell`，並確認輸入未被修改
- [X] T006 [P] [US1] 在 `test/import.test.js` 撰寫 client「正常」與「邊界」案例（contracts/sheets-client.md）：無 gid 讀第一個分頁、指定 gid（含 `0`）、`range` 為加引號名稱、名稱含 `'`、`fields` 與 `valueRenderOption` 正確、回傳 `ImportData`（data-model.md `ImportData.questions`、`SheetRef.sheetId`、`SheetRef.sheetTitle`）、沒有呼叫任何寫入方法
- [X] T007 [US1] 在 `test/import.test.js` 撰寫路由「正常」案例（contracts/rest-import.md）：成功回 200 與 `questionNumbers`、階段 `READY`、學生端假連線或 `phase` 快照取得新題號、`publishAll` 只在成功時呼叫、回應不含 `sheet` 與 `answerCell`

### Implementation

- [X] T008 [US1] 在 `src/sheets/locator.js` 實作 `parseSheetUrl(url)`（research R1；data-model.md `ParsedUrl.spreadsheetId`、`ParsedUrl.gid`），使 T004 通過
- [X] T009 [US1] 在 `src/sheets/locator.js` 實作 `locateQuestions(grid)` 的定位流程（data-model.md 第 2 節；`Question.number`、`Question.answerCell`），使 T005 通過
- [X] T010 [US1] 建立 `src/sheets/client.js`：`createSheetsClient({ api, timeoutMs })` 與 `importSheet(url)` 的成功流程（contracts/sheets-client.md 步驟 1–7；research R2）；未注入 `api` 時於第一次呼叫才 `require('googleapis')`，並依 research R3 建立 `GoogleAuth`。使 T006 通過
- [X] T011 [US1] 在 `src/features/import.js` 以 `createImportModule({ sheets })` 取代空殼，實作 `registerRoutes`：成功流程為呼叫 `sheets.importSheet` → `ctx.activity.importSheet` → 回應 → `ctx.publishAll()`，並印出 `[import] 成功：N 題`（contracts/rest-import.md、research R8）。使 T007 通過
- [X] T012 [P] [US1] 在 `public/teacher-import.js` 建立 `#import-section` 內容：網址表單（Enter 可送出）、共用提示、進行中狀態與停用按鈕、成功訊息、依 `app.state.phase.questionNumbers` 顯示的「目前題目」清單；收到 `phase` 不清掉輸入中的網址（contracts/frontend.md）
- [X] T013 [P] [US1] 在 `public/import.css` 加入匯入區塊樣式，沿用 `public/style.css` 的 CSS 變數與既有類別，手機寬度不橫向捲動

**Checkpoint**: 使用有效金鑰與已共用的 Sheet，可以完成匯入並開始搶答

---

## Phase 4: User Story 2 - 匯入失敗時知道原因且不影響現況（P1）

**Goal**: 每種失敗顯示可區分的中文原因與修正方式，活動狀態完全不變。

**Independent Test**: `npm test` 通過本階段案例；手動依 quickstart 情境 4–6 驗證。

### Tests（先寫、先失敗）

- [X] T014 [P] [US2] 在 `test/locator.test.js` 撰寫錯誤案例（contracts/locator.md）：`INVALID_URL` 各種輸入、`HEADER_NOT_FOUND`、`NO_QUESTIONS`、`DUPLICATE_QUESTION`、題號 `0` 與超大數字的 `INVALID_INPUT`（data-model.md `Question.number`），訊息含 data-model.md 第 4 節指定的列號與題號
- [X] T015 [P] [US2] 在 `test/import.test.js` 撰寫 client 錯誤案例（contracts/sheets-client.md；research R4、R5）：網址錯誤時 API 未被呼叫、分頁不存在、缺分頁清單、400／401／403／404／429／500／網路錯誤／`invalid_grant`／`ERR_OSSL`、短 `timeoutMs` 逾時且 `signal` 已中止、逾時後才完成不影響結果、金鑰環境變數未設定／檔案不存在／非 JSON／缺欄位；斷言訊息不含假敏感字串與檔案路徑（測試後還原環境變數、刪除臨時檔）
- [X] T016 [US2] 在 `test/import.test.js` 撰寫路由錯誤案例（contracts/rest-import.md）：空 body、壞 JSON、`url` 缺少／非字串／只有空白時 client 未被呼叫；各錯誤代碼對應 HTTP 狀態；client throw 回 500 `INTERNAL_ERROR`；`READY` 時失敗保留原題目與組數；`publishAll` 未被呼叫

### Implementation

- [X] T017 [US2] 在 `src/sheets/locator.js` 補齊失敗處理：非陣列輸入、`HEADER_NOT_FOUND`、`NO_QUESTIONS`、`DUPLICATE_QUESTION`、題號範圍檢查（data-model.md `Question.number`），不 throw。使 T014 通過
- [X] T018 [US2] 在 `src/sheets/client.js` 加入金鑰檔檢查（research R3）、錯誤分類（research R4）與總時限加 `AbortSignal`（research R5，預設 30000 毫秒，結束時清除計時器）；任何情況都不 reject、不記錄原始錯誤。使 T015 通過
- [X] T019 [US2] 在 `src/features/import.js` 加入請求驗證、同路徑的 JSON 解析錯誤處理器（research R7）、錯誤代碼到 HTTP 狀態的對應、例外攔截與 `[import] 失敗：<code>` 紀錄。使 T016 通過
- [X] T020 [US2] 在 `public/teacher-import.js` 加入錯誤呈現：訊息固定顯示於區塊內到下次匯入（research R9）、非 2xx 仍解析 JSON、連線失敗或非 JSON 的固定訊息、結束後依當下階段恢復按鈕；一律用 `textContent`。錯誤樣式放在 `public/import.css`

**Checkpoint**: 所有失敗情況都有清楚訊息且狀態不變

---

## Phase 5: User Story 3 - 搶答開始前重新匯入，開始後禁止（P2）

**Goal**: 準備中可重新匯入；搶答中與已結束一律拒絕；同時匯入以最後完成且成功者為準。

**Independent Test**: `npm test` 通過本階段案例；手動依 quickstart 情境 7–9 驗證。

### Tests（先寫）

- [X] T021 [US3] 在 `test/import.test.js` 撰寫案例（contracts/rest-import.md）：`READY` 重新匯入取代題目且保留組數；`ANSWERING`、`ENDED` 回 409 且 client 未被呼叫；讀取途中 `start()` 回 409 且題目不變；兩次匯入後送出的先完成時以最後完成者為準；一次成功後另一次失敗保留成功結果。其中「client 未被呼叫」在 T022 前應失敗，其餘可能因 001 的檢查已通過

### Implementation

- [X] T022 [US3] 在 `src/features/import.js` 於呼叫 `sheets.importSheet` 前加入 `ctx.activity.checkCanImport()`，並確認取得結果到 `ctx.activity.importSheet` 之間沒有其他 `await`。使 T021 通過
- [X] T023 [US3] 在 `public/teacher-import.js` 讓 `ANSWERING`、`ENDED` 時停用輸入框與按鈕並顯示「搶答開始後不能匯入」，題號清單保持顯示（contracts/frontend.md「顯示與狀態」）

**Checkpoint**: 三個使用者故事都可獨立驗證

---

## Phase 6: Polish & Cross-Cutting

- [X] T024 [P] 填寫 `README.md`「Google Sheets 設定（002）」章節：建立 Service Account、啟用 Google Sheets API、金鑰放置與 `.env`、共用 Sheet、Guided Notes 格式（「題號」「作答」標題、題號為半形純數字且 1 以上）、常見錯誤；不放任何真實金鑰或個人電子郵件。只改這一章
- [X] T025 [P] 核對程式與 `diagrams/002-component.puml`、`002-class.puml`、`002-sequence.puml`（憲章原則 1）；有出入時修正並執行 `java -jar plantuml.jar -charset UTF-8 "./diagrams/002-*.puml"`，檢視 PNG
- [X] T026 執行 `npm test`，記錄指令、通過與失敗數量到 `specs/002-guided-notes-import/quickstart.md` 的「驗收紀錄」章節（憲章原則 4）
- [X] T027 依 `specs/002-guided-notes-import/quickstart.md` 手動驗收情境 1–10（需使用者提供金鑰與測試 Sheet），逐項記錄結果於「驗收紀錄」；特別確認開頭有空白列欄時的座標（research R2）與真實 API 錯誤的分類（research R4）。未執行的項目如實標示
- [X] T028 依 `specs/002-guided-notes-import/quickstart.md`「完成前檢查」掃描版控與終端機輸出，確認沒有金鑰、`.env`、網址或金鑰路徑外洩（SC-006）
- [X] T029 請另一位組員只看 `README.md` 用自己的服務帳號完成一次匯入（SC-007），結果記入 `specs/002-guided-notes-import/quickstart.md`「驗收紀錄」
- [X] T030 撰寫 PR 說明草稿 `specs/002-guided-notes-import/pr-description.md`：內容摘要、測試結果、plan.md「與共同規格、介面文件的差異」全部項目（供組員 A 確認），以及 004 可用的 `createSheetsClient` 與 `quoteSheetTitle`

---

## Dependencies & Execution Order

```text
T001 → Phase 2（T002、T003）→ US1 → US2 → US3 → Polish
```

- **US1**: 依賴 Phase 2。
- **US2**: 依賴 US1（在同一批函式上補失敗處理）。
- **US3**: 依賴 US1 的路由與介面；建議在 US2 之後，避免同時修改 `import.js`、`teacher-import.js`。
- **Polish**: T024、T025 可在三個故事完成後平行；T026 → T027 → T028；T029 需 T024；T030 最後。

**同一檔案的順序**

| 檔案 | 順序 |
|---|---|
| `src/sheets/locator.js` | T002 → T008 → T009 → T017 |
| `src/sheets/client.js` | T010 → T018 |
| `src/features/import.js` | T011 → T019 → T022 |
| `public/teacher-import.js` | T012 → T020 → T023 |
| `test/locator.test.js` | T004 → T005 → T014 |
| `test/import.test.js` | T003 → T006 → T007 → T015 → T016 → T021 |

T014 與 T015 分屬不同檔案，可平行。

## Parallel Examples

- **US1 測試**: T004（`test/locator.test.js`）與 T006（`test/import.test.js`）可同時進行。
- **US1 前端**: T012、T013 只依賴合約，可與 T008–T011 同時進行。
- **US2 測試**: T014 與 T015。
- **US3**: 三個任務依序進行，沒有平行機會。
- **Polish**: T024 與 T025。

## Implementation Strategy

1. **MVP**: Phase 1–3。完成後即可用真實 Sheet 匯入，讓 003 不再需要示範啟動指令。此時失敗訊息尚不完整，不可合併為完成版。
2. **增量**: US2（失敗處理，助教測試必需）→ US3（階段限制）→ Polish。
3. 每個 Checkpoint 執行 `npm test`；單元測試不需要金鑰與網路。
4. 測試失敗或手動驗收未執行時如實回報，不標示完成（憲章原則 4）。
