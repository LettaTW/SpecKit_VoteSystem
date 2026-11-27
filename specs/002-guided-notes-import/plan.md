# 實作計畫：Guided Notes 匯入

**Branch**: `002-guided-notes-import` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: `specs/002-guided-notes-import/spec.md`

## Summary

老師端送出 Google Sheets 網址到 `POST /api/import`。伺服器以 Service Account 讀取目標分頁的顯示值，
交給不連線的純函式 `locateQuestions` 依「題號」「作答」標題定位題目，成功後透過 001 的
`Activity.importSheet` 套用並以 `ctx.publishAll()` 推送。任何一步失敗都回傳中文原因，活動狀態不變。

藍圖：`diagrams/002-component.puml`、`002-class.puml`、`002-sequence.puml`。
決策依據：design D3、D4；介面依 `docs/interfaces.md` 第 3、4、5、6、8 節。研究結果見 [research.md](./research.md)。

## Technical Context

**Language/Version**: JavaScript（CommonJS），Node.js 22 以上

**Primary Dependencies**: `googleapis` ^190、`express` ^5（皆已由 001 安裝，本功能不新增套件、不改 `package.json`）

**Storage**: 無；匯入結果只存在 `Activity` 記憶體

**Testing**: `node:test`（`npm test`）。定位與網址解析直接測純函式；client 與路由以假 API 物件測試，不連線 Google

**Target Platform**: 本機 Node 伺服器；現代瀏覽器

**Project Type**: 單一 Web 應用（既有 001 骨架）

**Performance Goals**: 匯入 10 秒內顯示題號（SC-001）；成功後 1 秒內同步（SC-003）

**Constraints**: 讀取超過 30 秒判定失敗（FR-014a）；不寫死儲存格位置；金鑰內容與路徑不得出現在訊息、log、測試資料

**Scale/Scope**: 一次匯入一個分頁；每次匯入 2 次 Sheets API 呼叫

無待釐清項目。

## Constitution Check

*GATE：Phase 0 前檢查，Phase 1 設計後複查。*

| 原則 | 本功能做法 | Phase 0 前 | Phase 1 後 |
|---|---|---|---|
| 1 圖表先行 | 以 002 三張圖為藍圖；本次設計有調整，已更新類別圖、時序圖並重轉 PNG；實作後須核對一致 | 通過 | 通過 |
| 2 輸入驗證與錯誤訊息 | 驗證請求內容、網址、API 回傳資料、題號；失敗不套用任何資料；訊息含修正方式 | 通過 | 通過 |
| 3 機敏資料保護 | 金鑰只由環境變數指定的檔案讀取；API 原始錯誤不回傳也不寫 log；log 只記錯誤代碼 | 通過 | 通過 |
| 4 測試與回報 | 各單元有正常與邊界案例；完成時回報指令與結果 | 通過 | 通過（待實作） |
| 5 遵循共同規格 | 依 D3、D4。差異見下方 | 通過 | 通過 |
| 6 圖表檔名 | 全部 `002-` 開頭 | 通過 | 通過 |
| 7 繁體中文 | 文件使用繁體中文 | 通過 | 通過 |

**與共同規格、介面文件的差異**

| 差異 | 說明 | 狀態 |
|---|---|---|
| 題號 `0` 拒絕匯入 | D3 的比對式允許 `0` | 已與其他組溝通完成（2026-11-27） |
| 網址的 `?gid=` 也接受 | D4 只寫 `#gid=`；Google 的網址常把 `gid` 放在查詢參數。`#gid=` 優先 | 擴充，不改變 D4 的行為；PR 說明中告知 |
| `locateQuestions` 可回傳 `INVALID_INPUT` | `interfaces.md` 6.1 只列三種定位錯誤；題號 `0` 或過大時沿用既有代碼，不新增代碼 | PR 說明中告知組員 A |
| `locator.js` 多匯出 `quoteSheetTitle` | 供 `client.js` 與 004 的 `toA1` 共用，避免重複實作 | PR 說明中告知組員 A |
| `createSheetsClient` 多一個選填 `timeoutMs` | 僅供測試縮短逾時；預設 30000 | PR 說明中告知組員 A |

## Project Structure

### Documentation (this feature)

```text
specs/002-guided-notes-import/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── locator.md
│   ├── sheets-client.md
│   ├── rest-import.md
│   └── frontend.md
├── checklists/requirements.md
└── tasks.md              # 由 /speckit-tasks 產生
```

### Source Code (repository root)

```text
src/
  sheets/
    locator.js            新增：parseSheetUrl、locateQuestions（004 之後加入 toA1、resolveMergeTopLeft）
    client.js             新增：createSheetsClient、importSheet（004 之後加入 exportAnswers）
  features/
    import.js             填入空殼：POST /api/import
public/
  teacher-import.js       填入空檔：#import-section
  import.css              填入空檔
test/
  locator.test.js         新增
  import.test.js          新增：client 與路由
README.md                 只填「Google Sheets 設定（002）」章節
```

**不修改**：`src/server.js`、`src/activity.js`、`src/features/roles.js`、`public/teacher.html`、`public/teacher.js`、
`public/style.css`、`package.json`、`.env.example`、`.gitignore`、`docs/`。

**Structure Decision**: 沿用 001 建立的單一專案結構（interfaces 第 1、2 節）。

## 依賴方向

```text
teacher-import.js → POST /api/import → features/import.js ─┬→ ctx.activity（001）
                                                           └→ sheets/client.js → sheets/locator.js
                                                                     └→ googleapis
```

`locator.js` 不引用任何外部模組。`client.js` 在第一次實際呼叫時才載入 `googleapis` 並認證。

## Complexity Tracking

沒有違反憲章、需要例外說明的項目。
