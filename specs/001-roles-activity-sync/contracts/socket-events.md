# 合約：001 負責的 Socket.IO 事件

來源：`docs/interfaces.md` 第 7 節。每個 Client → Server 事件的最後一個參數是 ack callback；沒有 callback 的事件直接忽略。ack 一律回傳 `{ ok, data | error }`。

## Client → Server

| 事件 | payload | 前置檢查（依序） | 成功時動作 | 成功 `data` |
|---|---|---|---|---|
| `teacher:join` | `{}` | payload 為物件，否則 `INVALID_INPUT` | `socket.data.role='teacher'`、`group=null`、離開原 group room、加入 `teacher` → ack → 對此連線 `emitState` | `{}` |
| `teacher:setGroupCount` | `{ count }` | 物件且有 `count` → `INVALID_INPUT`；`role==='teacher'` → `NOT_TEACHER`；`activity.setGroupCount(count)` | ack → `publishAll()` | `{ groupCount }` |
| `teacher:start` | `{}` | 物件 → `INVALID_INPUT`；`NOT_TEACHER`；`activity.start()` | ack → `publishAll()` | `{}` |
| `teacher:end` | `{}` | 物件 → `INVALID_INPUT`；`NOT_TEACHER`；`activity.end()` | ack → `publishAll()` | `{}` |
| `student:joinGroup` | `{ group }` | 物件且有 `group` → `INVALID_INPUT`；組數已設定 → `GROUP_COUNT_NOT_SET`；`1 ≤ group ≤ groupCount` 整數 → `INVALID_GROUP` | 離開原 group room、`socket.data = { role:'student', group }`、加入 `group:<n>` → ack → 對此連線 `emitState` | `{ group }` |

- 任一處理器拋出非預期例外 → ack `INTERNAL_ERROR`。
- 老師分頁送 `student:joinGroup`，或學生分頁送 `teacher:join`：依最後一次加入的角色為準（同一分頁實務上不會發生）。

## Server → Client

| 事件 | payload | 對象 | 時機 |
|---|---|---|---|
| `phase` | `{ phase, groupCount, questionNumbers }` | 所有連線（含 guest） | 連線時；加入成功後；任何 `publishAll()` |

`phase` payload 不含 `sheet`、`answerCell`、任何作答資料（FR-021）。

## 測試要求（`test/roles.test.js`）

- 沒有 ack 的事件不會拋錯、不改狀態。
- guest 送 `teacher:start` → `NOT_TEACHER`，階段不變。
- `teacher:setGroupCount` 成功後 `publishAll` 被呼叫一次；失敗時不呼叫。
- `student:joinGroup`：組數未設定 → `GROUP_COUNT_NOT_SET`；0、N+1、2.5 → `INVALID_GROUP`；成功時加入 `group:<n>` 並離開舊 room。
- 組數由 6 改為 4 後，第 5 組學生在 `emitState` 中被清除組別並離開 `group:5`，收到的 `phase.groupCount === 4`；第 3 組不受影響。
- payload 為 `null` 或字串 → `INVALID_INPUT`。
