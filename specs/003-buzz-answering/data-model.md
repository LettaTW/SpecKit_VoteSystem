# 資料模型：作答送出與勝者判定

欄位定義以 `docs/interfaces.md` 第 4 節為準。001 已建立的 `Activity` 欄位見 `specs/001-roles-activity-sync/data-model.md`；本文件只補充 003 寫入與讀取的部分。對應圖表：[`diagrams/003-class.png`](../../diagrams/003-class.png)。

## 1. Submission（`Activity.submissions` 的元素）

`Activity.submissions`：`Map<questionNumber, Submission[]>`，陣列依伺服器接收順序排列，**index 0 為該題勝者**。

| 欄位 | 型別 | 規則 |
|---|---|---|
| `group` | `number` | 1..`Activity.groupCount` 的整數 |
| `answer` | `string` | `trim()` 後的字串，長度 ≥ 1，不設上限 |
| `receivedAt` | `number` | 伺服器接收時間（epoch 毫秒）；僅供顯示，判定依陣列順序（research R1） |

### 不變式

- 同一題的陣列中，同一 `group` 最多出現一次（每組每題一次）。
- 陣列只會 append，不會刪除、修改或重新排序（勝者不被取代）。
- 只有 `phase === 'ANSWERING'` 時能 append。
- `importSheet` 成功時整個 Map 清空（001 負責）。

## 2. Activity.submit 驗證規則

`submit({ group, questionNumber, answer })`，依序檢查，**任一失敗即回傳錯誤且狀態完全不變**：

| 順序 | 條件 | code |
|---|---|---|
| 1 | `Activity.phase !== 'ANSWERING'` | `INVALID_PHASE` |
| 2 | `group` 不是 1..`Activity.groupCount` 的整數 | `INVALID_GROUP` |
| 3 | `questionNumber` 不在 `Activity.questions` 的題號中（含非整數） | `UNKNOWN_QUESTION` |
| 4 | `answer` 不是字串，或 `answer.trim() === ''` | `EMPTY_ANSWER` |
| 5 | `submissions.get(questionNumber)` 已有相同 `group` | `ALREADY_SUBMITTED` |

成功：append `{ group, answer: answer.trim(), receivedAt: Date.now() }`，回傳 `{ ok: true, data: { questionNumber, answer: <trim 後> } }`。成功回應的結構與內容 MUST NOT 因是否勝出而不同（FR-006）。

## 3. 查詢結果（皆回傳複本）

### TeacherState — `getTeacherState()`

```js
{ questions: [ { number, submissions: [ { group, answer, receivedAt } ] } ] }
```

- 依 `Activity.questions` 順序，包含所有題目（無作答時 `submissions: []`）。
- 任何階段都可呼叫；`NOT_IMPORTED` 時 `questions: []`。

### GroupState — `getGroupState(group)`

```js
{ group, submissions: [ { questionNumber, answer } ] }
```

- 只含該組送出的題目，依題目順序。
- 不含 `receivedAt`、其他組資訊、是否勝出。

### Results — `getResults()`

```js
// phase === 'ENDED'
[ { number, winner: { group, answer } | null } ]   // 依題目順序
// 其他階段
null
```

### ExportData — `getExportData()`

```js
// phase === 'ENDED'
{ sheet: { spreadsheetId, sheetId, sheetTitle }, cells: [ { answerCell: { row, col }, answer } ] }
// 其他階段
null
```

- `cells` 只含有勝者的題目，依題目順序；`answer` 為勝者答案。

## 4. 可見範圍（伺服器端過濾）

| 資料 | 老師 | 本組學生 | 其他組／未選組 |
|---|---|---|---|
| `teacher:state`（所有組的作答與順序） | ✓ | ✗ | ✗ |
| `group:state`（本組作答） | ✗ | ✓ | ✗ |
| `student:submit` 的 ack | — | 只含題號與本組答案 | — |
| 送出成功後的推送 | ✓ | ✓（該組所有連線） | ✗（不推送） |

## 5. 前端狀態

| 位置 | 欄位 | 說明 |
|---|---|---|
| `student-buzz.js` | `submitted: Map<questionNumber, answer>` | 最近一次 `group:state` 的內容；組別改變時清空 |
| `student-buzz.js` | `pending: Set<questionNumber>` | 送出中、等待 ack 的題號 |
| `teacher-monitor.js` | `latest: TeacherState \| null` | 最近一次 `teacher:state` |
| `teacher-monitor.js` | `expanded: Set<questionNumber>` | 老師已展開後到答案的題號（FR-016a） |

## 錯誤訊息

| 情境 | code | message |
|---|---|---|
| payload 格式錯誤 | `INVALID_INPUT` | 傳送的資料格式不正確，請重新整理頁面後再試一次。 |
| 不在搶答中 | `INVALID_PHASE` | 目前不在搶答中，無法送出答案。 |
| 沒有組別 | `INVALID_GROUP` | 請先選擇組別再作答。 |
| 題號不存在 | `UNKNOWN_QUESTION` | 找不到這一題，請重新整理頁面後再試一次。 |
| 答案空白 | `EMPTY_ANSWER` | 答案不能為空，請輸入內容後再送出。 |
| 本組已送出 | `ALREADY_SUBMITTED` | 本組已經送出這一題，送出後不能修改。 |
| 非預期例外 | `INTERNAL_ERROR` | 系統發生錯誤，請稍後再試。 |

`ALREADY_SUBMITTED` 的訊息只提到「本組」，不透露其他組的狀態。
