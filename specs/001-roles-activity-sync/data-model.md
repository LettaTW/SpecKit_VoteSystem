# 資料模型：角色與活動階段同步

欄位定義以 `docs/interfaces.md` 第 4 節為準，本文件補充 001 的驗證規則、狀態轉移與錯誤訊息。對應圖表：[`diagrams/001-class.png`](../../diagrams/001-class.png)。

## 1. Activity（`src/activity.js`，伺服器端唯一實例）

| 欄位 | 型別 | 初始值 | 001 寫入時機 |
|---|---|---|---|
| `phase` | `'NOT_IMPORTED' \| 'READY' \| 'ANSWERING' \| 'ENDED'` | `'NOT_IMPORTED'` | `importSheet`、`start`、`end` |
| `groupCount` | `number \| null` | `null` | `setGroupCount` |
| `sheet` | `{ spreadsheetId, sheetId, sheetTitle } \| null` | `null` | `importSheet` |
| `questions` | `Array<{ number, answerCell: { row, col } }>` | `[]` | `importSheet` |
| `submissions` | `Map<number, Array<{ group, answer, receivedAt }>>` | 空 `Map` | `importSheet` 清空；其餘由 003 寫入 |

建構子：`new Activity({ onPhaseChange } = {})`，`onPhaseChange(from, to)` 為可選的階段變更通知，不屬於狀態（research R9）。

`PHASES` = `Object.freeze({ NOT_IMPORTED:'NOT_IMPORTED', READY:'READY', ANSWERING:'ANSWERING', ENDED:'ENDED' })`。

### 驗證規則

| 輸入 | 規則 | 失敗 |
|---|---|---|
| `setGroupCount(count)` | 階段 ∈ {NOT_IMPORTED, READY}；`Number.isInteger(count) && count >= 1`（型別必須是 number） | `INVALID_PHASE` → `INVALID_GROUP_COUNT` |
| `importSheet({ sheet, questions })` | 階段 ∈ {NOT_IMPORTED, READY}；`sheet`、`questions` 格式見 research R11 | `INVALID_PHASE` → `INVALID_INPUT` |
| `start()` | 階段 = READY；`groupCount !== null` | `INVALID_PHASE` → `GROUP_COUNT_NOT_SET` |
| `end()` | 階段 = ANSWERING | `INVALID_PHASE` |
| `checkCanImport()` | 階段 ∈ {NOT_IMPORTED, READY} | `INVALID_PHASE` |
| 選組（`roles.js` 檢查） | `groupCount !== null`；`Number.isInteger(group) && 1 <= group <= groupCount` | `GROUP_COUNT_NOT_SET` → `INVALID_GROUP` |

所有失敗都 MUST 讓 Activity 完全不變（原則 2）。

### 狀態轉移

```text
              importSheet                 importSheet（取代題目、清空 submissions、保留組數）
NOT_IMPORTED ─────────────▶ READY ◀────────┐
                              │ └──────────┘
                              │ start [groupCount ≠ null]
                              ▼
                          ANSWERING ── end ──▶ ENDED（最終階段）
```

| 目前階段 | setGroupCount | importSheet | start | end |
|---|---|---|---|---|
| NOT_IMPORTED | ✅ | ✅ → READY | ❌ 請先匯入題目 | ❌ 搶答尚未開始 |
| READY | ✅ | ✅ → READY | ✅ → ANSWERING（組數未設定則 ❌） | ❌ 搶答尚未開始 |
| ANSWERING | ❌ 組數已鎖定 | ❌ 已開始不可匯入 | ❌ 搶答已在進行中 | ✅ → ENDED |
| ENDED | ❌ 組數已鎖定 | ❌ 已結束不可匯入 | ❌ 搶答已經結束 | ❌ 搶答已經結束 |

### 衍生資料

- `getPhaseSnapshot()` → `{ phase, groupCount, questionNumbers }`，`questionNumbers = questions.map(q => q.number)`，回傳複本。
- 不含 `sheet`、`answerCell`、`submissions`（interfaces 7.2 可見範圍表）。

## 2. 連線狀態（`socket.data`，只由 `roles.js` 寫入）

| 欄位 | 型別 | 初始值 | 變更 |
|---|---|---|---|
| `role` | `'guest' \| 'teacher' \| 'student'` | `'guest'` | `teacher:join` → teacher；`student:joinGroup` 成功 → student |
| `group` | `number \| null` | `null` | `student:joinGroup` 成功；超出組數時於 `emitState` 清除（research R5） |

Rooms：`teacher`；`group:<n>`。一個學生連線同時最多在一個 group room。

`audience`（server.js 每次呼叫模組前由 `socket.data` 計算）= `{ role, group }`。

## 3. 前端狀態（`window.app.state`）

| 欄位 | 型別 | 說明 |
|---|---|---|
| `phase` | `PhaseSnapshot \| null` | 最近收到的 `phase` payload |
| `group` | `number \| null` | 學生端已選組別；老師端固定 `null` |

學生端 `sessionStorage['group']`：加入成功時寫入字串；自動加入失敗或組別失效時刪除。

## 4. 階段顯示名稱

| 值 | 顯示 |
|---|---|
| `NOT_IMPORTED` | 未匯入 |
| `READY` | 準備中 |
| `ANSWERING` | 搶答中 |
| `ENDED` | 已結束 |

## 錯誤訊息

001 產生的錯誤（`code` 依 interfaces 第 3 節；`message` 可直接顯示）：

| 情境 | code | message |
|---|---|---|
| payload 不是物件或缺欄位 | `INVALID_INPUT` | 傳送的資料格式不正確，請重新整理頁面後再試一次。 |
| 非老師執行老師操作 | `NOT_TEACHER` | 只有老師端可以執行此操作，請從入口頁選擇「老師」進入。 |
| 組數不是正整數 | `INVALID_GROUP_COUNT` | 組數必須是正整數（1、2、3…），請重新輸入。 |
| 搶答開始後設定組數 | `INVALID_PHASE` | 搶答已經開始，組數不能再變更。 |
| 未匯入就開始 | `INVALID_PHASE` | 尚未匯入題目，請先匯入 Guided Notes 再開始搶答。 |
| 已開始／已結束再開始 | `INVALID_PHASE` | 搶答已經開始或已結束，不能再次開始。 |
| 組數未設定就開始 | `GROUP_COUNT_NOT_SET` | 尚未設定組數，請先設定組數再開始搶答。 |
| 未開始就結束 | `INVALID_PHASE` | 搶答尚未開始，無法結束。 |
| 已結束再結束 | `INVALID_PHASE` | 搶答已經結束。 |
| 搶答開始後匯入 | `INVALID_PHASE` | 搶答已經開始或已結束，不能再匯入題目。 |
| 匯入資料格式錯誤 | `INVALID_INPUT` | 匯入的題目資料格式不正確，請重新匯入。 |
| 選組時組數未設定 | `GROUP_COUNT_NOT_SET` | 老師尚未開放選組，請稍候。 |
| 組別超出範圍 | `INVALID_GROUP` | 組別必須介於第 1 組到第 N 組，請重新選擇。（N 為目前組數） |
| 非預期例外 | `INTERNAL_ERROR` | 系統發生錯誤，請稍後再試。 |
