# 合約：Activity（003 實作部分）

來源：`docs/interfaces.md` 4.2、4.3。001 的方法見 `specs/001-roles-activity-sync/contracts/activity.md`。

| 方法 | 參數 | 回傳 | 呼叫者 |
|---|---|---|---|
| `submit({ group, questionNumber, answer })` | number、number、string | `{ ok:true, data:{ questionNumber, answer } }` 或錯誤（data-model 第 2 節） | `features/buzz.js` |
| `getTeacherState()` | — | `TeacherState`（直接回傳，不包 `ok`） | `features/buzz.js` |
| `getGroupState(group)` | number | `GroupState` | `features/buzz.js` |
| `getResults()` | — | `ENDED` 時 `Result[]`，否則 `null` | 004 |
| `getExportData()` | — | `ENDED` 時 `ExportData`，否則 `null` | 004 |

形狀見 [data-model.md](../data-model.md) 第 3 節。所有查詢回傳複本。`submit` 的檢查與寫入為同步程式碼。

## 測試要求（`test/buzz.test.js`）

每項至少一個正常案例與一個邊界案例（原則 4）：

- `submit` 成功：回傳 `{ questionNumber, answer }`，答案 trim；`getTeacherState` 出現該筆。
- `submit` 五種錯誤，各自驗證 code 與「狀態不變」：未匯入／準備中／已結束、`group` 為 0／N+1／`null`／2.5、題號 99／`'1'`、答案 `''`／`'  '`／`'　\n'`／非字串、同組重送（同一人或同組另一連線）。
- 檢查順序：同時違反多項時回傳最前面的錯誤（例如已結束 + 空白 → `INVALID_PHASE`）。
- 勝者：先送者為 `submissions[0]`；後到者 append 在後；各題獨立。
- 30 組同送一題：恰一個勝者且為第一筆；每組各一筆。
- 勝出與後到的 `submit` 回傳結構完全相同。
- `getGroupState` 只含該組；不含 `receivedAt`。
- `getTeacherState` 包含無作答題目（`submissions: []`）；未匯入時 `questions: []`。
- `getResults`／`getExportData`：非 `ENDED` 回傳 `null`；`ENDED` 時無人作答題目為 `winner: null` 且不出現在 `cells`。
- 所有查詢的回傳值被修改後不影響內部狀態。
