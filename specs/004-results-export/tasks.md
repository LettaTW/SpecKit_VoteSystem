# 任務清單：結果檢視與匯出

**Input**: `specs/004-results-export/` 的 plan.md、spec.md、research.md、data-model.md、contracts/、quickstart.md

**Tests**: 包含。憲章原則 4 要求正常與邊界案例，各合約列有必測案例。每個故事先寫測試、確認失敗，再實作。

**只能修改**: `src/sheets/locator.js`、`src/sheets/client.js`、`src/features/export.js`、`public/results.js`、
`public/teacher-export.js`、`public/export.css`、`test/export.test.js`、`README.md` 的 004 章節、
`specs/004-results-export/`、`diagrams/004-*`。
不修改其他子功能的程式、HTML、`package.json`、`docs/`（plan.md「Project Structure」）。002 的既有測試不得修改且須維持通過。

## Format: `[ID] [P?] [Story] 說明`

- **[P]**: 可平行（不同檔案，且不依賴未完成的任務）
- **[US1]**–**[US3]**: 對應 spec.md 的使用者故事

---

## Phase 1: Setup

- [X] T001 在專案根目錄執行 `npm test`，確認既有測試全部通過（規劃時為 189 個），且 `package.json`、`package-lock.json` 沒有變更

---

## Phase 2: Foundational（US2、US3 的前置）

- [X] T002 建立 `test/export.test.js` 的測試工具（直接寫在該檔）：假 Sheets API（`spreadsheets.get`、`spreadsheets.values.batchUpdate`，記錄參數、可指定拋錯或永不回應，其他寫入方法一呼叫就失敗）、假 sheets client、建立指定階段與作答的 `Activity` 的函式、以 `createServer({ modules })` 在隨機 port 啟動並呼叫 `POST /api/export` 的函式、只記錄 `emit` 的假連線
- [X] T003 重構 `src/sheets/client.js`：`withTimeLimit` 與 `toError` 改為接收一組訊息（讀取用訊息維持原文），`tabsOf` 一併回傳各分頁的 `merges`（research R5）；匯入行為不變，執行 `npm test` 確認 002 測試全部通過

**Checkpoint**: 共用部分就緒，匯入功能沒有改變

---

## Phase 3: User Story 1 - 結束後檢視搶答結果（P1）🎯 MVP

**Goal**: 結束後老師端與已選組的學生端顯示每題勝出組別與答案。

**Independent Test**: `npm test` 通過本階段案例；手動依 quickstart 情境 1–3、12。

### Tests（先寫、先失敗）

- [X] T004 [US1] 在 `test/export.test.js` 撰寫 `results` 推送案例（contracts/server.md）：以 `createHub` 搭配 roles、buzz、export 模組與假連線，驗證 `ENDED` 時老師、學生、未選組連線都收到 `results` 且在 `phase` 之後、新連線也收到；其他三個階段沒有 `results`；後到答案不在內；無人作答 `winner` 為 `null`；順序與題目一致（data-model.md `QuestionResult.number`、`QuestionResult.winner`）

### Implementation

- [X] T005 [US1] 在 `src/features/export.js` 以 `createExportModule({ sheets })` 取代空殼並實作 `emitState`（contracts/server.md、research R8），模組預設匯出且掛上工廠。使 T004 通過
- [X] T006 [P] [US1] 在 `public/results.js` 實作結果區塊：表格、無人作答、顯示條件（老師端或已選組）、監聽 `results`／`phase`／`group-changed`、非 `ENDED` 清除（contracts/frontend.md）
- [X] T007 [P] [US1] 在 `public/export.css` 加入 `#results-section` 樣式：沿用 `public/style.css` 的變數，長答案換行，手機寬度不橫向捲動

**Checkpoint**: 不需要金鑰即可完整檢視結果

---

## Phase 4: User Story 2 - 把勝出答案寫回 Guided Notes（P1）

**Goal**: 老師確認後，勝出答案寫入原分頁的作答填空格。

**Independent Test**: `npm test` 通過本階段案例；手動依 quickstart 情境 4、5、8、9。

### Tests（先寫、先失敗）

- [X] T008 [US2] 在 `test/export.test.js` 撰寫 `toA1` 與 `resolveMergeTopLeft` 案例（contracts/locator.md 兩張表；data-model.md `MergeRange`）
- [X] T009 [US2] 在 `test/export.test.js` 撰寫 `exportAnswers` 的「正常」與「邊界」案例（contracts/sheets-client.md）：合併與非合併、分頁改名、`sheetId` 0 省略、重複匯出、`cells` 為空時 API 完全未呼叫、特殊字串原樣、`RAW`、只呼叫一次寫入（data-model.md `ExportData.sheet`、`ExportData.cells`、`WriteTarget.range`）
- [X] T010 [US2] 在 `test/export.test.js` 撰寫路由「正常」案例（contracts/server.md）：`ENDED` 回 200 與 `writtenCount`、client 收到的 `sheet` 與只含勝者的 `cells`、全部無人作答回 0、回應不含試算表資訊、`Activity` 不變

### Implementation

- [X] T011 [US2] 在 `src/sheets/locator.js` 加入並匯出 `toA1`、`resolveMergeTopLeft`（research R1、R2）。使 T008 通過
- [X] T012 [US2] 在 `src/sheets/client.js` 實作 `exportAnswers(sheet, cells)` 的成功流程（contracts/sheets-client.md 步驟 1–4、5 的換算、6、7；research R4、R7），沿用金鑰檢查、套件載入不計時與總時限。使 T009 通過
- [X] T013 [US2] 在 `src/features/export.js` 實作 `registerRoutes` 的成功流程：`getExportData` → `exportAnswers` → 回應，印出 `[export] 成功：N 題`。使 T010 通過
- [X] T014 [P] [US2] 在 `public/teacher-export.js` 實作匯出區塊：只在 `ENDED` 顯示、權限說明、按鈕、`window.confirm`（取消則不送出）、進行中停用、成功訊息（含 0 題）（contracts/frontend.md）
- [X] T015 [P] [US2] 在 `public/export.css` 加入 `#export-section` 樣式

**Checkpoint**: 有編輯權限時可完成匯出

---

## Phase 5: User Story 3 - 匯出失敗時知道原因並可重試（P2）

**Goal**: 每種失敗顯示可區分的原因與修正方式，結果保留；結束前不能匯出。

**Independent Test**: `npm test` 通過本階段案例；手動依 quickstart 情境 6、7、10、11。

### Tests（先寫、先失敗）

- [X] T016 [US3] 在 `test/export.test.js` 撰寫 client 錯誤案例（contracts/sheets-client.md；data-model.md 第 2、3 節）：分頁不存在、清單缺漏、目標重複（data-model.md `WriteTarget.range`）、讀取與寫入各自的錯誤分類與寫入版訊息、不含原始訊息、逾時且 `signal` 已中止、讀取逾時後不寫入、金鑰不可用
- [X] T017 [US3] 在 `test/export.test.js` 撰寫路由錯誤案例（contracts/server.md）：三個非 `ENDED` 階段回 409 且 client 未呼叫、壞 JSON 400、各代碼對應狀態、client throw 回 500、失敗後重試成功且結果不變、log 只有代碼

### Implementation

- [X] T018 [US3] 在 `src/sheets/client.js` 的 `exportAnswers` 加入寫入版錯誤訊息、回應格式檢查、分頁不存在與目標重複檢查（research R3、R6）。使 T016 通過
- [X] T019 [US3] 在 `src/features/export.js` 加入階段檢查、同路徑 JSON 錯誤處理器、狀態碼對應、例外攔截與 `[export] 失敗：<code>`（research R9）。使 T017 通過
- [X] T020 [US3] 在 `public/teacher-export.js` 加入錯誤呈現：訊息保留到下次匯出、非 2xx 解析 JSON、連線失敗固定訊息、結束後恢復按鈕；錯誤樣式放 `public/export.css`

**Checkpoint**: 三個使用者故事都可獨立驗證

---

## Phase 6: Polish & Cross-Cutting

- [X] T021 [P] 填寫 `README.md`「結果檢視與匯出（004）」章節：檢視結果、匯出步驟與確認視窗、需要編輯權限、匯入後不要插入或刪除列欄、合併填空格限制、常見錯誤。只改這一章
- [X] T022 [P] 核對程式與 `diagrams/004-component.puml`、`004-class.puml`、`004-sequence.puml`；有出入時修正並執行 `java -jar plantuml.jar -charset UTF-8 "./diagrams/004-*.puml"`，檢視 PNG
- [X] T023 以 Node 搭配模擬 DOM 檢查 `public/results.js` 與 `public/teacher-export.js` 的顯示條件、確認取消、停用與訊息（不進版控），結果記入 `specs/004-results-export/quickstart.md` 的「驗收紀錄」並註明不是瀏覽器測試
- [X] T024 執行 `npm test`，記錄指令與通過、失敗數量到 `specs/004-results-export/quickstart.md`「驗收紀錄」
- [X] T025 依 `specs/004-results-export/quickstart.md` 手動驗收情境 1–12（需使用者提供可寫入的試算表副本與瀏覽器操作）；情境 7 驗證一次寫入是否整批拒絕（research R4），若部分寫入須停下來回報。未執行項目如實標示
- [X] T026 依 `specs/004-results-export/quickstart.md`「完成前檢查」掃描版控與終端機輸出，並走一次端對端流程
- [X] T027 撰寫 `specs/004-results-export/pr-description.md`：內容、測試結果、plan.md 差異表、未完成項目

---

## Phase 7: 追加變更 - 匯出註記組別（2026-11-28，US2）

- [X] T028 [US2] 在 `test/export.test.js` 修改路由正常案例並新增組別註記案例（contracts/server.md），確認先失敗
- [X] T029 [US2] 在 `src/features/export.js` 呼叫 `exportAnswers` 前加上組別註記（research R10）；執行 `npm test`
- [X] T030 [US2] 更新 `README.md` 004 章節、`specs/004-results-export/` 的規格、計畫、合約與 `diagrams/004-class.puml`、`004-sequence.puml`，重轉 PNG
- [X] T031 [US2] 以真實試算表匯出驗證寫入內容，結果記入 `specs/004-results-export/quickstart.md`「驗收紀錄」

---

## Dependencies & Execution Order

```text
T001 → Phase 2（T002、T003）→ US1 → US2 → US3 → Polish
```

- **US1**: 只依賴 T002；不需要 T003。
- **US2**: 依賴 T002、T003 與 US1 建立的 `export.js` 模組（T005）。
- **US3**: 依賴 US2。
- **Polish**: T021–T023 可在 US3 後進行；T024 → T025 → T026 → T027。

**同一檔案的順序**

| 檔案 | 順序 |
|---|---|
| `test/export.test.js` | T002 → T004 → T008 → T009 → T010 → T016 → T017 |
| `src/sheets/client.js` | T003 → T012 → T018 |
| `src/features/export.js` | T005 → T013 → T019 |
| `public/teacher-export.js` | T014 → T020 |
| `public/export.css` | T007 → T015 → T020 |

## Parallel Examples

- **US1**: T006（`results.js`）與 T007（`export.css`）可和 T005 同時進行。
- **US2**: T014、T015 只依賴合約，可和 T011–T013 同時進行。
- **US3**: 依序進行。
- **Polish**: T021、T022、T023。

## Implementation Strategy

1. **MVP**: Phase 1–3。結束後能看到結果，不需要金鑰。
2. **增量**: US2（匯出，系統要解決的核心問題）→ US3（失敗處理）→ Polish。US2、US3 都完成才可合併。
3. 每個 Checkpoint 執行 `npm test`；單元測試不需要金鑰與網路。
4. 測試失敗或手動驗收未執行時如實回報，不標示完成（憲章原則 4）。
