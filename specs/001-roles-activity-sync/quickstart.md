# Quickstart：角色與活動階段同步

## 前置需求

- Node.js ≥ 22（`node -v`）
- 本功能不需要 Google 金鑰

## 安裝、測試、啟動

```bash
npm install
npm test        # 執行 node:test，應全部通過
npm start       # 終端機顯示 http://localhost:3000
```

## 手動驗收（對應 spec.md 的 User Stories）

> 001 本身沒有匯入功能。在 002 合併前，US3、US4 改用下列「示範啟動」：它與 `npm start` 使用同一個 `createServer()`，只是在 listen 前先以假資料匯入 3 題，讓階段直接進入「準備中」。正式端對端驗收在 002 合併後以 `npm start` 進行。

### 示範啟動（已匯入 3 題）

在專案根目錄以 Git Bash 執行（先停止 `npm start`）：

```bash
node -e "const {createServer}=require('./src/server');const s=createServer();const r=s.activity.importSheet({sheet:{spreadsheetId:'demo',sheetId:0,sheetTitle:'Demo'},questions:[1,2,3].map(n=>({number:n,answerCell:{row:n+3,col:6}}))});if(!r.ok)throw new Error(r.error.code);s.httpServer.listen(3000,()=>console.log('demo: http://localhost:3000'))"
```

預期終端機印出 `[activity] NOT_IMPORTED → READY` 與 `demo: http://localhost:3000`；老師端階段顯示「準備中」，題號 1–3。

### US1 角色進入

1. 開 `http://localhost:3000` → 點「老師」→ 進入老師端，無密碼。
2. 另開分頁 → 點「學生」→ 看到「老師尚未開放選組」。

### US2 組數與選組

1. 老師端輸入 `0`、`-1`、`2.5`、空白 → 顯示「組數必須是正整數」，目前組數不變。
2. 輸入 `6` → 學生分頁不重新整理即出現「第 1 組」～「第 6 組」。
3. 兩個學生分頁都選第 2 組 → 都顯示「第 2 組，等待老師開始」。
4. 第三個學生分頁選第 5 組；老師改為 `4` → 該分頁退回選組畫面，第 2 組分頁不受影響。
5. 重新整理第 2 組分頁 → 自動回到第 2 組。

### US3 開始與結束

1. 以 `npm start` 啟動（未匯入），按「開始搶答」（按鈕應為停用；可在 DevTools Console 執行 `app.socket.emit('teacher:start', {}, console.log)` 強制送出）→ 收到 `INVALID_PHASE`「尚未匯入題目」。
2. 改用「示範啟動」，未設定組數就開始 → 顯示「尚未設定組數」。
3. 設定組數後開始 → 階段「搶答中」，組數輸入停用。
4. 按「結束搶答」→ 跳出確認；按取消 → 仍為「搶答中」；按確定 → 「已結束」。

### US4 即時同步（使用「示範啟動」）

1. 開 1 個老師分頁、另 1 個老師分頁、**至少 10 個學生分頁**（分散選 3 個以上組別）。老師開始／結束時，所有分頁不需重新整理即更新，目測切換時間在 1 秒內（SC-002、SC-003）。
   - 30 人的目標以此推算：推送為同步走訪、每個連線只送一個小型 payload，10 → 30 個連線不會造成可察覺的延遲。如需更多把握，可開 30 個分頁重複一次。
2. 「已結束」後新開學生分頁 → 先顯示選組畫面（Clarifications Q2）。
3. 關閉伺服器再重啟 → 學生分頁重連後，因組數未設定而清除記住的組別，回到「尚未開放選組」。

## 圖表一致性檢查（憲章原則 1）

```bash
java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"
```

逐項比對：`Activity` 方法名稱、`roles.js` 事件、`server.js` 的 `publish*`、時序圖中的 ack／`publishAll` 順序是否與程式一致。
