# 子功能介面（草案）

> **狀態：組員 A、B 已於 2026-11-26 確認。**
> 依據：`docs/shared-spec/design.md`（下稱 design，決策編號 D1–D6）與 `docs/shared-spec/specs/`。
> 若本文件與共同規格衝突，以共同規格為準（憲章原則 5）。

**標示方式**：標有【補 n】的內容是 design 沒寫、由本文件補上的，確認狀態見[第 9 節](#9-確認紀錄)。
整列或整節標記時，代表該列或該節的細節都屬於補充。未標示的內容直接來自 design 或共同規格。

| 代號 | 功能目錄 | 負責 |
|---|---|---|
| 001 | `specs/001-roles-activity-sync` | 組員 A |
| 002 | `specs/002-guided-notes-import` | 組員 B |
| 003 | `specs/003-buzz-answering` | 組員 A |
| 004 | `specs/004-results-export` | 組員 B |

---

## 1. 專案結構與 npm 套件

### 1.1 目錄結構

```
package.json
.env.example                 【補 1】
src/
  server.js                  # Express + Socket.IO wiring
  activity.js                # Activity 狀態機（純邏輯）
  features/                  【補 2】各子功能的伺服器端接線
    roles.js
    import.js
    buzz.js
    export.js
  sheets/
    locator.js               # 定位、網址解析、A1 轉換、合併儲存格（純函式）
    client.js                # googleapis 呼叫（匯入／匯出）
public/
  index.html                 # 角色選擇
  teacher.html  teacher.js
  teacher-import.js          【補 2】
  teacher-monitor.js         【補 2】
  teacher-export.js          【補 2】
  student.html  student.js
  student-buzz.js            【補 2】
  results.js                 【補 2】老師端與學生端共用的結果檢視
  style.css
  import.css  buzz.css  export.css   【補 2】
test/                        # node:test 單元測試，檔名見第 2 節
```

### 1.2 npm 套件

| 套件 | 版本【補 3】 | 用途 |
|---|---|---|
| `express` | `^5.3.0` | 靜態頁面與 REST API |
| `socket.io` | `^4.8.4` | 即時同步（前端使用伺服器提供的 `/socket.io/socket.io.js`） |
| `googleapis` | `^190.0.0` | Google Sheets API |

- 不使用前端框架、不使用額外測試框架。
- 【補 3】Node.js 需 22 以上（`googleapis` 190 的要求）。不安裝 `dotenv`，改用 Node 內建的 `--env-file-if-exists`。模組格式使用 CommonJS。

```json
{
  "engines": { "node": ">=22" },
  "scripts": {
    "start": "node --env-file-if-exists=.env src/server.js",
    "test": "node --test"
  }
}
```

### 1.3 環境變數

| 名稱 | 說明 |
|---|---|
| `GOOGLE_APPLICATION_CREDENTIALS` | Service Account 金鑰 JSON 路徑（建議 `./credentials/service-account.json`） |
| `PORT` | HTTP port，預設 `3000`【補 1】 |

---

## 2. 檔案主責與避免衝突的分工【補 2】

### 2.1 做法

1. **001 一次建好骨架**：包含所有共用檔案，以及其他子功能檔案的空殼（stub）。HTML 在 001 就放好所有區塊容器、`<script>` 與 `<link>`；`server.js` 在 001 就載入全部四個 feature 模組。
2. **之後的子功能只改自己的檔案**。空殼建立後，主責即移交給下表的子功能。
3. 需要改別人主責的檔案時，先提出討論，由主責者修改或同意後再改。

### 2.2 檔案主責表

| 檔案 | 主責 | 001 建立的內容 | 之後誰會修改 |
|---|---|---|---|
| `package.json`、`package-lock.json`、`.env.example`、`.gitignore` | 001（A） | 完整內容，三個套件一次裝齊 | 原則上不再改 |
| `src/server.js` | 001（A） | 完整接線（第 5.1 節） | 原則上不再改 |
| `src/activity.js` | 001、003（A） | 階段、組數、匯入與開始結束、`getPhaseSnapshot` | 003 加入送出與查詢方法。**B 不修改** |
| `src/features/roles.js` | 001（A） | 完整內容 | — |
| `src/features/import.js` | 002（B） | 空殼 `module.exports = {}` | 002 |
| `src/features/buzz.js` | 003（A） | 空殼 | 003 |
| `src/features/export.js` | 004（B） | 空殼 | 004 |
| `src/sheets/locator.js` | 002、004（B） | 不建立 | 002 建立；004 加入 `toA1`、`resolveMergeTopLeft` |
| `src/sheets/client.js` | 002、004（B） | 不建立 | 002 建立並實作匯入；004 加入匯出 |
| `public/index.html` | 001（A） | 完整內容 | — |
| `public/teacher.html`、`student.html` | 001（A） | 所有容器、script、css 連結 | 原則上不再改 |
| `public/teacher.js`、`student.js` | 001（A） | 連線、加入、組數、開始結束、選組、`window.app` | — |
| `public/style.css` | 001（A） | 全站共用樣式 | 原則上不再改 |
| `public/teacher-import.js`、`import.css` | 002（B） | 空檔 | 002 |
| `public/teacher-monitor.js`、`student-buzz.js`、`buzz.css` | 003（A） | 空檔 | 003 |
| `public/results.js`、`teacher-export.js`、`export.css` | 004（B） | 空檔 | 004 |
| `test/activity.test.js` | 001（A） | 階段與組數測試 | — |
| `test/buzz.test.js` | 003（A） | — | 003 |
| `test/locator.test.js`、`test/import.test.js` | 002（B） | — | 002 |
| `test/export.test.js` | 004（B） | — | 004 |
| `README.md` | 001（A） | 啟動方式 | 各功能只在自己的章節新增內容 |
| `docs/interfaces.md` | 共同 | — | 變更前需雙方同意 |

### 2.3 HTML 區塊容器

| 頁面 | 容器 id | 主責 | 內容 |
|---|---|---|---|
| teacher | `setup-section` | 001 | 組數設定 |
| teacher | `import-section` | 002 | 網址輸入、匯入、題號清單、錯誤 |
| teacher | `control-section` | 001 | 目前階段、開始／結束按鈕 |
| teacher | `monitor-section` | 003 | 即時作答狀況 |
| teacher | `results-section` | 004 | 搶答結果 |
| teacher | `export-section` | 004 | 匯出按鈕與匯出訊息 |
| student | `group-section` | 001 | 選組、尚未開放提示 |
| student | `waiting-section` | 001 | 已選組、等待開始 |
| student | `answer-section` | 003 | 作答與送出 |
| student | `results-section` | 004 | 搶答結果 |

每個容器的顯示與隱藏、內部 DOM，都只由主責子功能的 JS 控制。容器預設為 `hidden`。

### 2.4 前端共用介面

`<script>` 載入順序：`/socket.io/socket.io.js` → `teacher.js`／`student.js` → 各功能 JS。
功能 JS 以 IIFE 包住，避免全域名稱衝突。

`teacher.js`、`student.js`（001）提供：

```js
window.app = {
  socket,                 // 唯一的 Socket.IO 連線，功能 JS 不得自行呼叫 io()
  state: {
    phase,                // 最近一次收到的 phase payload（第 7.2 節）；尚未收到時為 null
    group,                // 學生端：已選組別或 null；老師端固定為 null
  },
  showError(error),       // 顯示 { code, message } 中的 message
};
// 學生端：state.group 改變時（選組成功或失效），student.js 發出
// window.dispatchEvent(new CustomEvent('group-changed'))
```

- 功能 JS 自行 `app.socket.on(...)` 監聽事件。`student.js`／`teacher.js` 最先註冊 `phase`，所以其他監聽者執行時 `app.state.phase` 已更新。
- 同一個 `phase` 可能重複收到（例如本組有人送出後）。畫面更新 MUST NOT 清掉使用者尚未送出的輸入。
- 顯示使用者輸入的文字（作答內容）一律用 `textContent`，不用 `innerHTML`。

---

## 3. 共用回傳與錯誤格式【補 4】

`Activity` 方法、Sheets 函式、Socket.IO acknowledgement、REST 回應都使用同一種格式：

```js
// 成功
{ ok: true, data: <各介面定義；沒有資料時為 {}> }
// 失敗
{ ok: false, error: { code: 'EMPTY_ANSWER', message: '答案不能為空，請輸入內容後再送出。' } }
```

- 可預期的錯誤一律**回傳**，不 throw（design D2「非法轉移一律回傳錯誤」）。
- 失敗時狀態 MUST NOT 有任何改變。
- `message` 是可直接顯示的繁體中文，說明原因與修正方式；MUST NOT 含金鑰、金鑰路徑或 Google API 原始錯誤內容。
- 非預期例外由 feature 模組攔截，回傳 `INTERNAL_ERROR`。

### 錯誤代碼

| code | 發生情況 | 產生者 | HTTP |
|---|---|---|---|
| `INVALID_INPUT` | payload 缺欄位或型別錯誤 | 各接線層 | 400 |
| `NOT_TEACHER` | 非老師連線呼叫老師事件 | 001 | — |
| `INVALID_PHASE` | 目前階段不允許此操作（message 依操作說明） | activity、004 | 409 |
| `INVALID_GROUP_COUNT` | 組數不是正整數 | activity | — |
| `GROUP_COUNT_NOT_SET` | 開始或選組時尚未設定組數 | activity、001 | — |
| `INVALID_GROUP` | 尚未選組，或組別超出 1..組數 | activity、001 | — |
| `UNKNOWN_QUESTION` | 題號不存在 | activity | — |
| `EMPTY_ANSWER` | 答案去除空白後為空 | activity | — |
| `ALREADY_SUBMITTED` | 本組該題已送出 | activity | — |
| `INVALID_URL` | 不是 Google Sheets 網址 | locator | 400 |
| `HEADER_NOT_FOUND` | 找不到同時含「題號」與「作答」的標題列 | locator | 400 |
| `NO_QUESTIONS` | 標題列之下沒有任何題號 | locator | 400 |
| `DUPLICATE_QUESTION` | 題號重複 | locator | 400 |
| `SHEET_NOT_FOUND` | 試算表（404）或 `gid` 指定的工作表不存在 | client | 502 |
| `SHEET_PERMISSION` | 403：未共用、匯出時沒有編輯權限、或 Sheets API 未啟用 | client | 502 |
| `SHEETS_AUTH` | 金鑰未設定、讀不到或無效 | client | 502 |
| `SHEETS_API_ERROR` | 其他 API 或網路錯誤（含配額、非原生 Google Sheets 檔案） | client | 502 |
| `INTERNAL_ERROR` | 非預期例外 | 各接線層 | 500 |

---

## 4. `Activity`（`src/activity.js`）

```js
const { Activity, PHASES } = require('./activity');
const activity = new Activity();   // 全系統唯一，由 server.js 建立
```

`PHASES` 為凍結物件 `{ NOT_IMPORTED, READY, ANSWERING, ENDED }`，值等於鍵名的字串。【補 5】

### 4.1 欄位

| 欄位 | 型別 | 初始值 |
|---|---|---|
| `phase` | `'NOT_IMPORTED' \| 'READY' \| 'ANSWERING' \| 'ENDED'` | `'NOT_IMPORTED'` |
| `groupCount` | `number \| null` | `null` |
| `sheet` | `{ spreadsheetId: string, sheetId: number, sheetTitle: string } \| null` | `null` |
| `questions` | `Array<{ number: number, answerCell: { row: number, col: number } }>`（0-based，依工作表由上到下） | `[]` |
| `submissions` | `Map<questionNumber, Array<{ group: number, answer: string, receivedAt: number }>>`（依接收順序） | 空 `Map` |

- `submissions[q][0]` 就是第 q 題的勝者。
- `receivedAt` 為 epoch 毫秒【補 5】。
- 其他模組只透過下列方法存取，不直接讀寫欄位【補 5】。

### 4.2 方法

除 `design D2` 定義的欄位與階段轉移外，以下方法名稱與簽名皆為【補 5】。

| 方法 | 參數 | 允許階段 | 成功時 `data` | 可能錯誤（依檢查順序） | 實作 |
|---|---|---|---|---|---|
| `setGroupCount(count)` | 正整數（number，不接受字串） | NOT_IMPORTED、READY | `{ groupCount }` | `INVALID_PHASE`、`INVALID_GROUP_COUNT` | 001 |
| `checkCanImport()` | — | NOT_IMPORTED、READY | `{}` | `INVALID_PHASE` | 001 |
| `importSheet({ sheet, questions })` | 第 6.2 節 `importSheet` 的 `data` | NOT_IMPORTED、READY | `{ questionNumbers }` | `INVALID_PHASE`、`INVALID_INPUT` | 001 |
| `start()` | — | READY | `{}` | `INVALID_PHASE`、`GROUP_COUNT_NOT_SET` | 001 |
| `end()` | — | ANSWERING | `{}` | `INVALID_PHASE` | 001 |
| `submit({ group, questionNumber, answer })` | number、number、string | ANSWERING | `{ questionNumber, answer }` | `INVALID_PHASE`、`INVALID_GROUP`、`UNKNOWN_QUESTION`、`EMPTY_ANSWER`、`ALREADY_SUBMITTED` | 003 |

- `importSheet` 成功後：取代 `sheet` 與 `questions`、清空 `submissions`、`phase` 變為 `READY`。組數保留。
- `submit` 儲存與回傳的 `answer` 是 trim 後的字串。回傳值 MUST NOT 透露是否勝出或該題是否已被搶走。
- `submit` 的檢查與寫入必須是同步程式碼（中間不得 `await`）。

### 4.3 查詢方法

查詢方法不會失敗，**直接回傳資料**（不包 `ok`），且回傳複本。

| 方法 | 回傳 | 實作 |
|---|---|---|
| `getPhaseSnapshot()` | `{ phase, groupCount, questionNumbers: number[] }` | 001 |
| `getTeacherState()` | `{ questions: [{ number, submissions: [{ group, answer, receivedAt }] }] }`，`submissions` 依接收順序，index 0 為勝者 | 003 |
| `getGroupState(group)` | `{ group, submissions: [{ questionNumber, answer }] }`，只含該組 | 003 |
| `getResults()` | `phase === 'ENDED'` 時 `[{ number, winner: { group, answer } \| null }]`（依題目順序），否則 `null` | 003 |
| `getExportData()` | `phase === 'ENDED'` 時 `{ sheet, cells: [{ answerCell: { row, col }, answer }] }`（只含有勝者的題目），否則 `null` | 003（供 004 使用） |

---

## 5. 伺服器接線

### 5.1 feature 模組介面【補 2】

`server.js` 負責：建立 `Activity`、`express.json()`、提供 `public/`、建立 Socket.IO，並依固定順序 `roles → import → buzz → export` 載入模組。每個模組匯出下列函式（皆可省略）：

```js
module.exports = {
  registerRoutes(app, ctx) {},               // 掛 REST API
  registerSocket(socket, ctx) {},            // 掛該連線的 Socket.IO 事件
  emitState(socket, audience, ctx) {},       // 把本功能負責的狀態送給這一個連線
};
```

```js
ctx = {
  activity,
  publishAll(),          // 對每個連線呼叫所有模組的 emitState
  publishTeacher(),      // 只對 teacher room 的連線
  publishGroup(group),   // 只對 group:<n> room 的連線
};
audience = { role: 'guest' | 'teacher' | 'student', group: number | null };
```

- 連線狀態存在 `socket.data.role`、`socket.data.group`，**只有 001 可以寫入**。
- 新連線快照與狀態廣播走同一條路徑（`emitState`）：連線時、加入角色或組別時、`publish*` 時。
- 因模組順序固定，同一次推送中 `phase` 一定最先送達。

### 5.2 狀態改變後呼叫哪個 publish

| 操作 | 呼叫 | 呼叫者 |
|---|---|---|
| 設定組數、開始、結束 | `publishAll()` | 001 |
| 匯入成功 | `publishAll()` | 002 |
| 送出成功 | `publishTeacher()` 與 `publishGroup(該組)` | 003 |
| 匯出 | 不呼叫（`Activity` 沒有改變） | 004 |

> 送出成功時 **不得** 呼叫 `publishAll()`：其他組即使收到內容沒變的推送，也能從時間點推知有人送出。

---

## 6. `locator` 與 Sheets client

座標一律是 0-based `{ row, col }`。

### 6.1 `src/sheets/locator.js`（純函式，不連線）

匯出的常數：`HEADER_NUMBER = '題號'`、`HEADER_ANSWER = '作答'`。比對標題前先移除儲存格內所有空白（design Risks）。

| 函式 | 輸入 | 回傳 | 實作 |
|---|---|---|---|
| `locateQuestions(grid)` | `string[][]`（formatted values；各列長度可能不同，缺少的格視為空字串） | `ok`: `{ questions: [{ number, answerCell }] }`；錯誤 `HEADER_NOT_FOUND`、`NO_QUESTIONS`、`DUPLICATE_QUESTION` | 002 |
| `parseSheetUrl(url)` 【補 6】 | `string` | `ok`: `{ spreadsheetId: string, gid: number \| null }`；錯誤 `INVALID_URL` | 002 |
| `toA1(sheetTitle, cell)` 【補 6】 | `string`、`{ row, col }` | `string`，例如 `'工作表1'!G5`（工作表名稱一律加單引號，內含的 `'` 寫成 `''`） | 004 |
| `resolveMergeTopLeft(cell, merges)` 【補 6】 | `{ row, col }`、Sheets API 的 `merges`（`startRowIndex`、`endRowIndex`、`startColumnIndex`、`endColumnIndex`，end 不含） | `{ row, col }`：落在合併範圍內時回傳左上角，否則回傳原座標 | 004 |

`toA1` 與 `resolveMergeTopLeft` 直接回傳值，不包 `ok`。

### 6.2 `src/sheets/client.js`【補 7】

```js
const { createSheetsClient } = require('./sheets/client');
const sheets = createSheetsClient();          // 測試時可傳 { api: 假的 sheets API 物件 }
```

認證在第一次呼叫時才進行，沒有金鑰時伺服器仍可啟動。

| 函式 | 輸入 | 回傳 | 實作 |
|---|---|---|---|
| `importSheet(url)` | `string` | `Promise`；`ok`: `{ sheet: { spreadsheetId, sheetId, sheetTitle }, questions }` | 002 |
| `exportAnswers(sheet, cells)` | `getExportData()` 的 `sheet` 與 `cells` | `Promise`；`ok`: `{ writtenCount: number }` | 004 |

- `importSheet`：`parseSheetUrl` → `spreadsheets.get`（只取 `sheets(properties(sheetId,title),merges)`；沒有 gid 用第一個工作表）→ `values.get`（`FORMATTED_VALUE`，整張工作表）→ `locateQuestions`。
- `exportAnswers`：重新呼叫 `spreadsheets.get` 取得合併範圍，並依 `sheetId` 取得目前的工作表名稱（`Activity` 不保存合併資訊，名稱也可能被改過）→ 每格 `resolveMergeTopLeft`、`toA1` → 一次 `values.batchUpdate`（`valueInputOption: RAW`）。`cells` 為空時不呼叫寫入 API，回傳 `writtenCount: 0`。
- 兩者都不 throw，API 錯誤轉為第 3 節的錯誤代碼。

---

## 7. Socket.IO

Rooms：老師加入 `teacher`；學生選組後加入 `group:<n>`。

### 7.1 Client → Server（事件名稱皆為【補 8】）

最後一個參數都是 acknowledgement callback，回傳第 3 節格式。沒有帶 callback 的事件直接忽略。

| 事件 | payload | 發送者 | 成功時 `data` | 主責 |
|---|---|---|---|---|
| `teacher:join` | `{}` | 老師端 | `{}` | 001 |
| `teacher:setGroupCount` | `{ count: number }` | 老師 | `{ groupCount }` | 001 |
| `teacher:start` | `{}` | 老師 | `{}` | 001 |
| `teacher:end` | `{}` | 老師 | `{}` | 001 |
| `student:joinGroup` | `{ group: number }` | 學生端 | `{ group }` | 001 |
| `student:submit` | `{ questionNumber: number, answer: string }` | 已選組的學生 | `{ questionNumber, answer }` | 003 |

- `teacher:*`（`join` 除外）要求 `socket.data.role === 'teacher'`，否則 `NOT_TEACHER`。這只是防誤用，不是身分驗證。
- `student:submit` 的組別取自 `socket.data.group`，payload 不帶組別。
- `student:joinGroup`：任何階段都可以，但組數必須已設定且 `1 ≤ group ≤ groupCount`。重新選組時先離開原本的 group room。
- 加入類事件的處理順序：寫入 `socket.data`、加入 room → 呼叫 ack → 對該連線執行 `emitState`。
- Socket.IO 自動重連後 room 會消失，前端在每次 `connect` 時要重新送 `teacher:join`；學生端若有記住的組別，重新送 `student:joinGroup`。
- 學生端記住組別（001，`student.js`）：加入成功時寫入 `sessionStorage`（key 為 `group`），重新整理或重連後據此自動加入。自動加入失敗（例如伺服器重啟後尚未設定組數）時清除紀錄，回到選組畫面。`sessionStorage` 以分頁為單位，要改選組別需開新分頁。
- 組數在 `NOT_IMPORTED`、`READY` 階段可以重複設定（design D2）。調小使某連線的組別超出範圍時，001 清除其 `socket.data.group` 並移出 room；前端依新的 `phase` 清除記住的組別與 `app.state.group`，回到選組畫面。

### 7.2 Server → Client

| 事件 | payload | 可見對象 | 送出時機 | 主責 |
|---|---|---|---|---|
| `phase` | `{ phase, groupCount, questionNumbers }` | 所有連線（含尚未選組） | 連線時、每次 `emitState` | 001 |
| `teacher:state` | `getTeacherState()` | 只有 `teacher` | 老師加入、送出成功、階段或題目改變 | 003 |
| `group:state` | `getGroupState(n)` | 只有 `group:<n>` | 選組、該組送出成功、階段或題目改變 | 003 |
| `results` | `{ results: getResults() }`【補 9】 | 所有連線，**只在 `ENDED`** | 結束時、`ENDED` 時的新連線 | 004 |

可見範圍由伺服器過濾（design D5）：

| 資料 | 老師 | 本組學生 | 其他組／未選組 |
|---|---|---|---|
| 階段、組數、題號 | ✓ | ✓ | ✓ |
| 該組的作答內容（`ENDED` 前） | ✓ | ✓ | ✗ |
| 某題是否已被搶走（`ENDED` 前） | ✓ | ✗ | ✗ |
| 各題勝出組別與答案（`ENDED`） | ✓ | ✓ | ✓ |
| 後到答案與順序 | ✓ | ✗（只看得到自己組的） | ✗ |
| `sheet`、`answerCell` | ✗（不推送） | ✗ | ✗ |

---

## 8. REST API【補 10】

design D1 只提到「少量 REST API」。本草案把需要呼叫 Google、耗時較長的匯入與匯出放在 REST，其餘走 Socket.IO。
請求與回應皆為 JSON，回應用第 3 節格式，HTTP 狀態碼見錯誤代碼表。

| Method 與路徑 | Request body | 成功時 `data`（HTTP 200） | 呼叫者／可見對象 | 主責 |
|---|---|---|---|---|
| `POST /api/import` | `{ "url": string }` | `{ "questionNumbers": number[] }` | 老師端；只回給呼叫者 | 002 |
| `POST /api/export` | `{}` | `{ "writtenCount": number }` | 老師端；只回給呼叫者 | 004 |

- **匯入流程**：驗證 `url` 是非空字串 → `activity.checkCanImport()` → `sheets.importSheet(url)` → `activity.importSheet(data)`（會再檢查一次階段，避免匯入途中老師已開始搶答）→ `publishAll()`。
- **匯出流程**：`activity.getExportData()`（`null` 時回 `INVALID_PHASE`）→ `sheets.exportAnswers(...)`。匯出不改變 `Activity`，失敗可直接重試。
- 前端在等待回應時停用按鈕。
- REST 沒有身分檢查（design：不做身分驗證），知道路徑的人都能呼叫。
- 靜態頁面：`/`（`index.html`）、`/teacher.html`、`/student.html`。

---

## 9. 確認紀錄

| 編號 | 補充內容 | 組員 B（2026-11-26） | 組員 A |
|---|---|---|---|
| 補 1 | `.env.example` 與 `PORT` | 同意 | 同意 |
| 補 2 | 比 D6 多出的檔案：`src/features/`、分功能的前端 JS／CSS；001 先建空殼；feature 模組介面與 `window.app` | 同意 | 同意 |
| 補 3 | 套件版本、Node ≥ 22、CommonJS、`--env-file-if-exists` | 同意 | 同意 |
| 補 4 | `{ ok, data \| error }` 格式、錯誤代碼與 HTTP 狀態碼 | 同意 | 同意 |
| 補 5 | `Activity` 方法名稱與簽名等；`activity.js` 全由 A 修改，含供 B 使用的 `importSheet`、`getResults`、`getExportData` | 同意 | 同意 |
| 補 6 | `parseSheetUrl`、`toA1`、`resolveMergeTopLeft` | 同意 | 同意 |
| 補 7 | `createSheetsClient`、匯出時重新讀取合併範圍與工作表名稱 | 同意 | 同意 |
| 補 8 | Client → Server 事件名稱與規則；學生端用 `sessionStorage` 記住組別；組數調小時超出者退回選組 | 同意 | 同意 |
| 補 9 | `results` 的 payload 形狀 | 同意 | 同意 |
| 補 10 | 匯入與匯出走 REST（OpenSpec 組任務清單把它們列為老師事件） | 同意 | 同意 |
| — | 作答字數與組數不設上限，組數由老師決定 | 同意 | 同意 |
