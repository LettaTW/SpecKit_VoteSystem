# 合約：003 負責的 Socket.IO 事件

來源：`docs/interfaces.md` 5.2、7.1、7.2。模組介面見 `specs/001-roles-activity-sync/contracts/server-ctx.md`。

## Client → Server

| 事件 | payload | 前置檢查（依序） | 成功時動作 | 成功 `data` |
|---|---|---|---|---|
| `student:submit` | `{ questionNumber: number, answer: string }` | 沒有 ack → 忽略；payload 非物件、`questionNumber` 非 number、`answer` 非 string → `INVALID_INPUT`；其餘交給 `activity.submit({ group: socket.data.group, ... })` | ack → `ctx.publishTeacher()` → `ctx.publishGroup(group)` | `{ questionNumber, answer }` |

- 組別一律取自 `socket.data.group`（001 寫入），payload 不帶組別；payload 中多出的 `group` 欄位被忽略（FR-002）。
- 失敗時只回 ack，不推送任何事件。
- 非預期例外 → `INTERNAL_ERROR`，log 不含 payload。

## Server → Client（由 `buzz.emitState` 送出）

| 事件 | payload | 對象 | 時機 |
|---|---|---|---|
| `teacher:state` | `activity.getTeacherState()` | `audience.role === 'teacher'` | 老師加入／重連、任一組送出成功、`publishAll`（開始、結束、匯入、組數） |
| `group:state` | `activity.getGroupState(audience.group)` | `audience.role === 'student' && audience.group !== null` | 選組／重連、本組送出成功、`publishAll` |

guest 與未選組的連線不會收到任何作答資料。

## 測試要求（`test/buzz.test.js`）

- 沒有 ack 不拋錯；payload `null`、字串、缺欄位、`questionNumber: '1'`、`answer: 5` → `INVALID_INPUT`。
- 成功時 `publishTeacher` 一次、`publishGroup(該組)` 一次、`publishAll` 零次；順序為 ack → teacher → group。
- 失敗時三種 publish 皆未被呼叫。
- payload 帶 `group: 9` 被忽略，以 `socket.data.group` 為準。
- `emitState`：老師收到 `teacher:state` 不收到 `group:state`；第 2 組學生只收到 `group:state` 且 `group === 2`；guest／未選組學生什麼都不收到。
