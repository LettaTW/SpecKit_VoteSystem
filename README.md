# 課堂搶答系統

軟體工程期末專題。老師匯入 Google Sheets 上的 Guided Notes，各組學生線上搶答，
每題最早送出的組別勝出，搶答結束後把勝出答案寫回原本的 Sheet。

系統只在本機執行，有「老師」與「學生」兩種角色，不需要帳號密碼。

## 需求

- Node.js 22 以上（`node -v` 確認）

## 安裝與啟動

```bash
npm install      # 安裝相依套件
npm test         # 執行單元測試（node:test）
npm start        # 啟動伺服器
```

啟動後開啟 <http://localhost:3000>：

1. 老師在入口頁選「我是老師」，設定組數、匯入題目、開始與結束搶答。
2. 學生在入口頁選「我是學生」，選擇自己的組別後等待老師開始。

可用環境變數 `PORT` 改變連接埠。若要使用 `.env` 檔，複製 `.env.example` 為 `.env` 後修改；
`npm start` 會自動讀取（`.env` 已排除在 git 之外）。

## 專案結構

```text
src/
  server.js            Express + Socket.IO 接線
  activity.js          活動狀態機（未匯入 → 準備中 → 搶答中 → 已結束）
  features/            各子功能的伺服器端模組（roles / import / buzz / export）
  sheets/              Google Sheets 匯入與匯出
public/                老師端、學生端網頁
test/                  單元測試
specs/                 各子功能的規格、計畫與任務（SpecKit）
diagrams/              PlantUML 設計圖表與 PNG
docs/                  跨小組共同規格與子功能介面
```

子功能之間的介面見 [`docs/interfaces.md`](docs/interfaces.md)。

## 角色與活動階段（001）

- 老師端可在搶答開始前設定組數（正整數），開始後組數鎖定。
- 學生端在老師設定組數前會顯示「老師尚未開放選組」。同一組可以有多位學生。
- 學生選的組別會記在目前分頁，重新整理後自動回到同一組；要換組請開新分頁。
- 階段依序為「未匯入 → 準備中 → 搶答中 → 已結束」。結束前會跳出確認視窗，結束後無法重新開始，
  要開新活動需重新啟動伺服器（狀態只存在記憶體）。
- 階段變更即時推送給所有連線者，伺服器終端機也會印出 `[activity] READY → ANSWERING` 之類的紀錄。

## Google Sheets 設定（002）

<!-- 由子功能 002 補充：Service Account 建立、Sheets API 啟用、Sheet 共用、GOOGLE_APPLICATION_CREDENTIALS 設定 -->

## 作答與搶答（003）

<!-- 由子功能 003 補充 -->

## 結果檢視與匯出（004）

<!-- 由子功能 004 補充 -->

## 設計圖表

`diagrams/` 中的 `.puml` 以 PlantUML 轉成 PNG（`plantuml.jar` 不進版控，請自行放在專案根目錄）：

```bash
java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"
```
