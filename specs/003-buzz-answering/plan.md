# 實作計畫：作答送出與勝者判定

**Branch**: `003-buzz-answering` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: `specs/003-buzz-answering/spec.md`

**藍圖**（憲章原則 1）：[`diagrams/003-component.png`](../../diagrams/003-component.png)、[`diagrams/003-class.png`](../../diagrams/003-class.png)、[`diagrams/003-sequence.png`](../../diagrams/003-sequence.png)

## Summary

在 001 已建立的骨架上，實作搶答的核心：學生以組別送出答案、伺服器依接收順序判定每題勝者、依角色過濾可見範圍、老師即時監看，以及提供 004 使用的結果與匯出資料。

技術做法依 `docs/shared-spec/design.md` D2、D5 與 `docs/interfaces.md` 4.2、4.3、5.2、7：

- `src/activity.js` 擴充 `submit` 與四個查詢方法。`submit` 的檢查與寫入為同步程式碼，Node 單執行緒保證同一題的「檢查加寫入」不可分割；勝者 = `submissions.get(q)[0]`。
- 新增 `src/features/buzz.js`（取代 001 建立的空殼）：處理 `student:submit`；`emitState` 依 `audience` 推送 `teacher:state`（只給老師）或 `group:state`（只給該組學生）。送出成功只呼叫 `publishTeacher()` 與 `publishGroup(該組)`。
- 前端 `public/student-buzz.js`（作答區）、`public/teacher-monitor.js`（監看區）、`public/buzz.css`，透過 001 提供的 `window.app` 使用唯一連線與狀態。
- 不修改 001 主責的其他檔案（`server.js`、`roles.js`、HTML、`teacher.js`、`student.js`）。

## Technical Context

**Language/Version**: JavaScript（CommonJS），Node.js ≥ 22（本機 v26.13.1）

**Primary Dependencies**: `express@^5.3.0`、`socket.io@^4.8.4`（001 已安裝；本功能不新增套件）

**Storage**: 無；作答只存在記憶體（`Activity.submissions`）

**Testing**: `node:test` + `node:assert/strict`；新增 `test/buzz.test.js`（interfaces 2.2）

**Target Platform**: 本機執行，現代瀏覽器

**Project Type**: Web 應用（001 骨架上的 feature 模組）

**Performance Goals**: 送出後 1 秒內本組與老師端更新（SC-001、SC-002）；30 人同時送出同題判定 100% 正確（SC-003）

**Constraints**: 結束前學生端不得收到其他組資訊（SC-004）；不修改 001 主責檔案；不新增套件；作答以純文字顯示

**Scale/Scope**: 約 30–60 位學生、組數不設上限、題數依 Guided Notes（範例為 6 題）

## Constitution Check

*GATE：Phase 0 前檢查一次，Phase 1 設計後再檢查一次。*

| 原則 | 檢查 | Phase 0 前 | Phase 1 後 |
|---|---|---|---|
| 1. PlantUML 設計優先 | `diagrams/003-{component,class,sequence}.puml` 與 PNG 已存在並作為藍圖；設計調整同步更新圖表 | ✅ | ✅ |
| 2. 輸入驗證與清楚錯誤訊息 | `student:submit` 驗證 payload（`INVALID_INPUT`）；`Activity.submit` 依序檢查 5 種錯誤，失敗不改狀態；訊息為繁中並說明修正方式（data-model 錯誤訊息表） | ✅ | ✅ |
| 3. 機敏資料保護 | 本功能不碰金鑰；log 不記錄作答內容（research R8）；`getExportData` 只回傳 sheet 識別資訊，不含任何憑證 | ✅ | ✅ |
| 4. 測試與結果回報 | `test/buzz.test.js` 涵蓋每條 FR 的正常與邊界案例；含 30 組同時送出的判定測試；實作後回報 `npm test` 實際輸出 | ✅（規劃） | ✅（規劃） |
| 5. 遵循共同規格 | 行為逐條對應 `buzz-answering/spec.md`；clarify 時「只顯示第一名」與共同規格衝突，已改採符合共同規格的 B 方案（後到答案收合顯示） | ✅ | ✅ |
| 6. 圖表檔名以功能編號開頭 | 皆為 `003-*` | ✅ | ✅ |
| 7. 文件使用繁體中文 | 所有文件、圖表說明、錯誤訊息為繁中 | ✅ | ✅ |

## Project Structure

### Documentation (this feature)

```text
specs/003-buzz-answering/
├── spec.md
├── plan.md              # 本文件
├── research.md          # Phase 0：技術決策
├── data-model.md        # Phase 1：資料、驗證、錯誤訊息
├── quickstart.md        # Phase 1：啟動與驗收步驟
├── contracts/
│   ├── activity.md      # Activity 中由 003 實作的方法
│   ├── socket-events.md # student:submit、teacher:state、group:state
│   └── frontend.md      # answer-section、monitor-section 的行為
├── checklists/requirements.md
└── tasks.md             # 由 /speckit-tasks 產生
```

### Source Code (repository root)

依 `docs/interfaces.md` 2.2 的檔案主責表，003 只修改下列檔案：

```text
src/
  activity.js                擴充：submit、getTeacherState、getGroupState、getResults、getExportData
  features/
    buzz.js                  取代空殼：registerSocket（student:submit）、emitState（teacher:state / group:state）
public/
  student-buzz.js            取代空檔：answer-section
  teacher-monitor.js         取代空檔：monitor-section
  buzz.css                   取代空檔：作答區與監看區樣式
test/
  buzz.test.js               新增：Activity 003 方法與 buzz.js 事件測試
README.md                    只在「作答與搶答（003）」章節新增內容
```

**Structure Decision**: 沿用 001 建立的單一專案結構，不新增目錄。

## Complexity Tracking

無憲章違規，不需填寫。
