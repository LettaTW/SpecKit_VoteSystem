# 合約：Activity（001 實作部分）

來源：`docs/interfaces.md` 第 3、4 節。本文件只列 001 實作的方法；003 的方法（`submit`、`getTeacherState` 等）不在此列。

```js
const { Activity, PHASES } = require('./activity');
const activity = new Activity();                                  // interfaces 第 4 節的用法
const activity2 = new Activity({ onPhaseChange: (from, to) => {} }); // 001 補充：可選的階段變更通知（research R9）
```

`onPhaseChange(from, to)` 在 `importSheet`、`start`、`end` 成功後呼叫（`importSheet` 重新匯入時 `from === to === 'READY'`）；失敗時不呼叫。

回傳格式：成功 `{ ok: true, data }`；失敗 `{ ok: false, error: { code, message } }`。可預期錯誤一律回傳、不 throw；失敗時狀態不變。

| 方法 | 參數 | 成功 `data` | 錯誤（檢查順序） | 副作用 |
|---|---|---|---|---|
| `setGroupCount(count)` | number | `{ groupCount }` | `INVALID_PHASE`、`INVALID_GROUP_COUNT` | 更新 `groupCount` |
| `checkCanImport()` | — | `{}` | `INVALID_PHASE` | 無 |
| `importSheet({ sheet, questions })` | 見 data-model | `{ questionNumbers }` | `INVALID_PHASE`、`INVALID_INPUT` | 取代 `sheet`／`questions`、清空 `submissions`、`phase = READY`；`groupCount` 保留 |
| `start()` | — | `{}` | `INVALID_PHASE`、`GROUP_COUNT_NOT_SET` | `phase = ANSWERING` |
| `end()` | — | `{}` | `INVALID_PHASE` | `phase = ENDED` |
| `getPhaseSnapshot()` | — | 直接回傳 `{ phase, groupCount, questionNumbers }`（複本，不包 `ok`） | — | 無 |

## 測試要求（`test/activity.test.js`）

每列至少一個正常案例與一個邊界案例（原則 4）：

- 初始狀態：`NOT_IMPORTED`、`groupCount === null`、`questionNumbers` 為空。
- `setGroupCount`：1、6、1000 成功；0、-1、2.5、`'6'`、`NaN`、`null` → `INVALID_GROUP_COUNT` 且組數不變；ANSWERING／ENDED → `INVALID_PHASE`；READY 可重複設定。
- `importSheet`：NOT_IMPORTED → READY；READY 重新匯入取代題目、保留組數、清空 submissions；格式錯誤 → `INVALID_INPUT` 且狀態不變；ANSWERING／ENDED → `INVALID_PHASE`。
- `start`：READY + 組數 → ANSWERING；NOT_IMPORTED → `INVALID_PHASE`；READY 無組數 → `GROUP_COUNT_NOT_SET`；ANSWERING／ENDED → `INVALID_PHASE`。
- `end`：ANSWERING → ENDED；NOT_IMPORTED／READY／ENDED → `INVALID_PHASE`。
- `checkCanImport`：僅 NOT_IMPORTED、READY 成功。
- `getPhaseSnapshot`：修改回傳值不影響內部狀態。
- `onPhaseChange`：成功的 `importSheet`／`start`／`end` 各呼叫一次並帶正確 `(from, to)`；失敗時不呼叫；未提供時不報錯。
