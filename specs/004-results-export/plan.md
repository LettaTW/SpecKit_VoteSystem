# 實作計畫：結果檢視與匯出

**Branch**: `004-results-export` | **Date**: 2026-11-27 | **Spec**: [spec.md](./spec.md)

**Input**: `specs/004-results-export/spec.md`

## Summary

階段進入「已結束」後，`features/export.js` 在 `emitState` 中把 003 的 `getResults()` 以 `results` 事件送出，
`results.js` 在老師端與已選組的學生端顯示。老師按匯出並確認後呼叫 `POST /api/export`，伺服器取
`getExportData()`，由 `sheets/client.js` 重新讀取分頁名稱與合併範圍，用 `locator.js` 的純函式換算位置，
以一次 `values.batchUpdate`（`RAW`）寫回。匯出不改變 `Activity`。

藍圖：`diagrams/004-component.puml`、`004-class.puml`、`004-sequence.puml`。
決策依據：design D4、D5；介面依 `docs/interfaces.md` 第 2、3、5、6、7.2、8 節。研究結果見 [research.md](./research.md)。

## Technical Context

**Language/Version**: JavaScript（CommonJS），Node.js 22 以上

**Primary Dependencies**: `googleapis` ^190（只載入 Sheets 模組）、`express` ^5、`socket.io` ^4；不新增套件、不改 `package.json`

**Storage**: 無

**Testing**: `node:test`（`npm test`）。座標換算直接測純函式；client 與路由以假 API 測試，不連線 Google

**Target Platform**: 本機 Node 伺服器；現代瀏覽器

**Project Type**: 單一 Web 應用（既有骨架）

**Performance Goals**: 結束後 1 秒內顯示結果（SC-001）；匯出 10 秒內回應（SC-003）

**Constraints**: 寫入超過 30 秒判定失敗；不寫死儲存格位置；金鑰、試算表識別與原始錯誤不得出現在訊息與 log

**Scale/Scope**: 一次匯出 2 次 Sheets API 呼叫

無待釐清項目。

## Constitution Check

*GATE：Phase 0 前檢查，Phase 1 設計後複查。*

| 原則 | 本功能做法 | Phase 0 前 | Phase 1 後 |
|---|---|---|---|
| 1 圖表先行 | 以 004 三張圖為藍圖；本次更新類別圖、時序圖並重轉 PNG；實作後須核對一致 | 通過 | 通過 |
| 2 輸入驗證與錯誤訊息 | 驗證分頁資訊回應與寫入目標；任何檢查失敗都不寫入；訊息含修正方式 | 通過 | 通過 |
| 3 機敏資料保護 | 沿用 002 的金鑰處理；原始錯誤不回傳不寫 log | 通過 | 通過 |
| 4 測試與回報 | 各單元有正常與邊界案例 | 通過 | 通過（待實作） |
| 5 遵循共同規格 | 依 D4、D5；差異見下方 | 通過 | 通過 |
| 6 圖表檔名 | 全部 `004-` 開頭 | 通過 | 通過 |
| 7 繁體中文 | 文件使用繁體中文 | 通過 | 通過 |

**與共同規格、介面文件的差異**

| 差異 | 說明 | 狀態 |
|---|---|---|
| 填空格寫入「第 N 組：答案」 | 共同規格寫的是填空格內容變成勝出答案。由 `features/export.js` 合併 `getResults()` 與 `getExportData()`，不改 `activity.js`、`exportAnswers` 簽名 | 已確認（2026-11-28，組員 B 回報） |
| 兩題換算到同一寫入格時整次拒絕，回 `INVALID_INPUT` | D4 沒有規定。例如填空格直向合併跨兩題，照寫會讓一個答案無聲覆蓋另一個，且回報題數不實 | 組員 B 同意（2026-11-27）；PR 說明中告知組員 A |
| `createExportModule({ sheets })` 工廠 | 供測試注入假 client，做法同 002 | PR 說明中告知 |
| 未選組學生不顯示結果 | 結果仍依 D5 送給所有連線，只在畫面上不顯示（001 的決定） | 001 已記錄 |

## Project Structure

### Documentation (this feature)

```text
specs/004-results-export/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── locator.md
│   ├── sheets-client.md
│   ├── server.md
│   └── frontend.md
├── checklists/requirements.md
└── tasks.md              # 由 /speckit-tasks 產生
```

### Source Code (repository root)

```text
src/
  sheets/
    locator.js            擴充：toA1、resolveMergeTopLeft
    client.js             擴充：exportAnswers；讀寫共用的時限與錯誤分類
  features/
    export.js             填入空殼：POST /api/export、results 事件
public/
  results.js              填入空檔：#results-section（兩端共用）
  teacher-export.js       填入空檔：#export-section
  export.css              填入空檔
test/
  export.test.js          新增
README.md                 只填「結果檢視與匯出（004）」章節
```

**不修改**：`src/server.js`、`src/activity.js`、`src/features/roles.js`、`buzz.js`、`import.js`、HTML 檔、
`public/teacher.js`、`student.js`、`style.css`、`package.json`、`docs/`。
`locator.js`、`client.js` 由 002 建立，依介面 2.2 由 004 擴充；002 的既有測試必須維持通過。

**Structure Decision**: 沿用既有單一專案結構。

## 依賴方向

```text
results.js ← results 事件 ─┐
teacher-export.js → POST /api/export → features/export.js ─┬→ ctx.activity（getResults、getExportData）
                                                           └→ sheets/client.js → sheets/locator.js
```

## Complexity Tracking

沒有違反憲章、需要例外說明的項目。
