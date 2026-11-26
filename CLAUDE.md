# 課堂搶答系統（SpecKit 組）

軟體工程期末專題。老師匯入 Google Sheets 上的 Guided Notes，各組線上搶答，
每題最早送出的組別勝出，搶答結束後把勝出答案寫回原 Sheet。
系統在本機執行；**只做核心功能，不做額外功能**（題組、CSV 匯出、公平順位機制等）。

請使用繁體中文回答。

## 開始工作前先讀

- `.specify/memory/constitution.md`：專案憲章
- `docs/shared-spec/proposal.md`：系統整體目標與範圍
- `docs/shared-spec/design.md`：架構與技術選型
- `docs/shared-spec/specs/`：跨小組共同行為規格
- `docs/interfaces.md`：子功能之間的介面（若已存在）

## 子功能分工

| 功能目錄 | 內容 | 依賴 | 負責 |
|---|---|---|---|
| `specs/001-roles-activity-sync` | 角色、組數、選組、活動階段同步、專案骨架 | 無 | 組員 A |
| `specs/002-guided-notes-import` | Guided Notes 匯入 | 001 | 組員 B |
| `specs/003-buzz-answering` | 作答送出、勝者判定、老師即時監看 | 001、002 | 組員 A |
| `specs/004-results-export` | 結果檢視、勝出答案寫回 Sheet | 001–003 | 組員 B |

目前在做哪個子功能，以目前的 Git 分支名稱與使用者指示為準；不確定時先詢問。

## 協作規則

- 每個子功能使用與功能目錄同名的分支，透過 pull request 合併到 `main`。
- 執行 `/speckit-specify` 時以 `SPECIFY_FEATURE_DIRECTORY` 指定上表的目錄。
  其他 SpecKit 指令執行前，確認 `.specify/feature.json` 指向目前的子功能。
- 只修改目前子功能範圍內的程式。需要變更 `docs/interfaces.md` 或其他子功能的
  程式時，先提出討論。
- `docs/shared-spec/tasks.md` 是 OpenSpec 組的任務清單，僅供參考；
  本組任務以 `specs/<功能>/tasks.md` 為準。

## 必須注意

- Guided Notes 的匯入與匯出 **不得寫死儲存格位置**，助教會用另一份講義測試。
- Google Service Account 金鑰放在 repo 以外或 `credentials/`（已被忽略），
  不得寫入程式碼、文件或 log。
- 圖表放在 `./diagrams/`，檔名以功能編號開頭。轉 PNG 指令（專案根目錄執行）：
  `java -jar plantuml.jar -charset UTF-8 "./diagrams/*.puml"`
- `plantuml.jar` 不進版控，每人自行放在專案根目錄。
