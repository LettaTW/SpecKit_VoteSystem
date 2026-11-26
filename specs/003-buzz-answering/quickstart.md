# Quickstart：作答送出與勝者判定

## 前置需求

- Node.js ≥ 22；已 `npm install`
- 不需要 Google 金鑰（題目以示範資料匯入）

## 測試

```bash
npm test        # 含 test/buzz.test.js，應全部通過
```

## 示範啟動（已匯入 6 題，對應 sample 單題範本的題號 1–6）

002 尚未完成前，以下列指令啟動（在專案根目錄；若伺服器已在執行請先停止）：

```bash
node -e "const {createServer}=require('./src/server');const s=createServer();const r=s.activity.importSheet({sheet:{spreadsheetId:'demo',sheetId:0,sheetTitle:'Demo'},questions:[1,2,3,4,5,6].map(n=>({number:n,answerCell:{row:2+n*2,col:6}}))});if(!r.ok)throw new Error(r.error.code);s.httpServer.listen(3000,()=>console.log('demo: http://localhost:3000'))"
```

## 手動驗收（對應 spec.md 的 User Stories）

準備：1 個老師分頁、至少 4 個學生分頁（第 2 組 ×2、第 3 組、第 5 組）。老師設定組數 6 → 學生選組 → 老師開始搶答。

### US1 送出

1. 第 2 組 A 在第 1 題輸入「 CPU 」按 Enter → 顯示「已送出：CPU」，無確認視窗。
2. 第 2 組 B 的畫面不需重新整理即顯示第 1 題「已送出：CPU」。
3. 第 2 組 B 在第 2 題打一半時，第 2 組 A 送出第 3 題 → B 的第 2 題輸入內容仍在。
4. 第 3 組送出只含空白的答案 → 提示「答案不能為空」。
5. 用注音輸入法在輸入框打字，選字時按 Enter → **不會**送出；組字完成後再按 Enter 才送出。

### US2 勝者與後到

6. 第 3 組送出第 4 題，接著第 5 組送出第 4 題 → 兩組都顯示已送出。
7. 老師端第 4 題醒目顯示「第 3 組 勝出」，下方「另有 1 組作答」。

### US3 可見範圍

8. 第 3 組搶下第 4 題後，第 2 組畫面上第 4 題仍可作答，看不出已被搶走。
9. 在第 2 組分頁開 DevTools → Network → WS，檢查收到的訊息中沒有第 3、5 組的任何資料。

### US4 老師監看

10. 點開第 4 題的「另有 1 組作答」→ 看到「第 2 位：第 5 組 — 答案」。再讓第 2 組送出第 4 題 → 列表維持展開並多一筆。
11. 重新整理老師分頁 → 立即看到完整作答狀況。
12. 第 5 組在第 6 題送出 `<b>粗體</b><img src=x onerror=alert(1)>` → 學生端與老師端都原樣顯示這串文字（不是粗體、沒有圖片、沒有跳出 alert）（FR-023）。
13. 老師結束搶答 → 學生端作答區隱藏；老師端監看區保留所有作答；再送出被拒絕。

## 圖表一致性檢查（憲章原則 1）

```bash
java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"
```

比對 `Activity` 方法、`buzz.js` 事件與推送對象、送出後 publish 順序是否與 `diagrams/003-*.puml` 一致。
