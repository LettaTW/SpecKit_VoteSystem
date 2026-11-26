# 實作計畫：角色與活動階段同步

**Branch**: `001-roles-activity-sync` | **Date**: 2026-11-26 | **Spec**: [spec.md](./spec.md)

**Input**: `specs/001-roles-activity-sync/spec.md`

**藍圖**（憲章原則 1）：[`diagrams/001-component.png`](../../diagrams/001-component.png)、[`diagrams/001-class.png`](../../diagrams/001-class.png)、[`diagrams/001-sequence.png`](../../diagrams/001-sequence.png)

## Summary

建立整個專案的骨架，並實作「老師／學生角色進入、組數設定、學生選組、活動四階段狀態機、階段即時同步」。

技術做法依 `docs/shared-spec/design.md` 與 `docs/interfaces.md`：

- 單一 Node.js process，Express 提供靜態頁面，Socket.IO 負責即時同步。
- `src/activity.js` 是純邏輯的狀態機（不呼叫 `console`，階段變更 log 由 server 以 `onPhaseChange` 注入，research R9），所有狀態只存在記憶體；失敗一律回傳 `{ ok:false, error:{ code, message } }`，且狀態不變。
- `src/server.js` 依固定順序載入四個 feature 模組，提供 `publishAll / publishTeacher / publishGroup`。新連線快照與狀態廣播走同一條 `emitState` 路徑，`phase` 永遠最先送出。
- `src/features/roles.js` 處理 `teacher:*`、`student:joinGroup` 事件；`socket.data.role / group` 只由它寫入。可見範圍在伺服器端過濾，`phase` payload 只含階段、組數與題號。
- 前端為純 HTML/JS。`teacher.js`、`student.js` 建立唯一連線與 `window.app`；002–004 的檔案與 HTML 容器在本功能先建好空殼。

## Technical Context

**Language/Version**: JavaScript（CommonJS），Node.js ≥ 22（`package.json` engines；本機為 v26.13.1）

**Primary Dependencies**: `express@^5.3.0`、`socket.io@^4.8.4`、`googleapis@^190.0.0`（本功能一次裝齊，見 interfaces 1.2；001 不使用 `googleapis`）

**Storage**: 無；狀態只存在記憶體（design D2、Non-Goals）

**Testing**: Node 內建 `node:test` + `node:assert/strict`，`npm test` = `node --test`；不引入其他套件（research R3）

**Target Platform**: 本機執行（Windows／macOS／Linux），現代瀏覽器

**Project Type**: Web 應用（單一 Node 伺服器 + 靜態前端頁面）

**Performance Goals**: 30 位學生同時連線，階段變更 1 秒內全部更新（SC-002）；新連線 1 秒內取得目前階段（SC-003）

**Constraints**: 不做身分驗證；不使用前端框架與 build 流程；不得寫死儲存格（本功能不涉及）；不得洩漏金鑰（本功能不讀金鑰）

**Scale/Scope**: 單一活動、1 位老師（可多分頁）、約 30–60 位學生、組數由老師決定不設上限

## Constitution Check

*GATE：Phase 0 前檢查一次，Phase 1 設計後再檢查一次。*

| 原則 | 檢查 | Phase 0 前 | Phase 1 後 |
|---|---|---|---|
| 1. PlantUML 設計優先 | `diagrams/001-{component,class,sequence}.puml` 與 PNG 已存在；本計畫以圖表為藍圖；設計調整已同步更新圖表並重轉 PNG（見 research R5） | ✅ | ✅ |
| 2. 輸入驗證與清楚錯誤訊息 | 所有 socket 事件驗證 payload（`INVALID_INPUT`）；`Activity` 驗證組數、階段；失敗不改狀態；訊息為繁中並說明修正方式（data-model 錯誤訊息表） | ✅ | ✅ |
| 3. 機敏資料保護 | 本功能不讀取金鑰；`.gitignore` 排除 `credentials/`、`.env`；`.env.example` 只含路徑範例；錯誤訊息與 log 不含任何金鑰或路徑 | ✅ | ✅ |
| 4. 測試與結果回報 | `test/activity.test.js`、`test/roles.test.js` 涵蓋每條 FR 的正常與邊界案例；實作後回報 `npm test` 實際輸出 | ✅（規劃） | ✅（規劃） |
| 5. 遵循共同規格 | 行為逐條對應 `participant-access`、`activity-lifecycle`；介面完全依 `docs/interfaces.md`，未修改共同規格 | ✅ | ✅ |
| 6. 圖表檔名以功能編號開頭 | 皆為 `001-*` | ✅ | ✅ |
| 7. 文件使用繁體中文 | 所有文件、圖表說明、錯誤訊息為繁中 | ✅ | ✅ |

**澄清帶來的跨組影響**（非違規，需告知組員 B）：「已結束」時未選組的學生需先選組，004 的 `results.js` 應在 `app.state.group !== null` 時才顯示結果。介面本身不變。

## Project Structure

### Documentation (this feature)

```text
specs/001-roles-activity-sync/
├── spec.md
├── plan.md              # 本文件
├── research.md          # Phase 0：技術決策
├── data-model.md        # Phase 1：實體、驗證、狀態轉移、錯誤訊息
├── quickstart.md        # Phase 1：啟動與驗收步驟
├── contracts/
│   ├── activity.md      # Activity 中由 001 實作的方法
│   ├── server-ctx.md    # server.js 與 feature 模組介面
│   ├── socket-events.md # 001 負責的 Socket.IO 事件
│   └── frontend.md      # HTML 容器、window.app、前端行為
├── checklists/requirements.md
└── tasks.md             # 由 /speckit-tasks 產生
```

### Source Code (repository root)

依 `docs/interfaces.md` 1.1 與 2.2。標「完整」者由 001 實作；標「空殼」者由 001 建立、主責移交給其他子功能。

```text
package.json                 完整（engines、scripts、三個套件）
package-lock.json            完整
.env.example                 完整
.gitignore                   已存在，確認含 node_modules/、credentials/、.env、plantuml.jar
README.md                    啟動方式章節
src/
  server.js                  完整
  activity.js                001 部分（003 之後擴充）
  features/
    roles.js                 完整
    import.js                空殼 module.exports = {}（002）
    buzz.js                  空殼（003）
    export.js                空殼（004）
public/
  index.html                 完整
  teacher.html               完整（含全部 6 個容器、script、css）
  teacher.js                 完整
  student.html               完整（含全部 4 個容器、script、css）
  student.js                 完整
  style.css                  完整
  teacher-import.js  import.css                  空檔（002）
  teacher-monitor.js student-buzz.js buzz.css    空檔（003）
  teacher-export.js  results.js export.css       空檔（004）
test/
  activity.test.js           001
  roles.test.js              001（以假 socket／ctx 測試事件處理）
  server.test.js             001（以注入的假模組測試 publish 順序與 audience）
```

**Structure Decision**: 採 interfaces 1.1 的單一專案結構。`src/sheets/` 不由 001 建立（002 主責）。

> 與 interfaces 2.2 的差異：多了 `test/roles.test.js`、`test/server.test.js` 兩個測試檔。該表只列出各功能主要測試檔，001 新增自己主責的測試檔不影響其他人。

## Complexity Tracking

無憲章違規，不需填寫。
