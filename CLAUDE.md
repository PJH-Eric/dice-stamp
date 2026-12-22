# 骰子蓋印章（dice-stamp）— Claude Code 專案說明

單機益智解謎：翻滾骰子，讓沾顏料的那一面壓在每個虛線目標圈上。純前端、零依賴，沒有伺服器、沒有線上模式、沒有 AI 電腦對手。完整規格與實作差異見 `規劃書.md`，使用說明見 `README.md`。

## 常用指令

- `npm start`：本機靜態伺服器 http://localhost:3140（Windows 可按 `啟動遊戲.bat`）
- `npm test`：規則單元測試＋300 關逐關照解答重走＋隨機出題抽測（約 10 秒）
- `node scripts/gen-levels.js [世界編號...]`：重產闖關關卡（世界 5、6 很慢，全部約 40 分鐘；沒必要不要重跑）
- `python scripts/gen-zh-cn.py`：改完 `public/js/locales.js` 的繁中後，重新轉出簡中 `locales-cn.js`（需要 `opencc-python-reimplemented`）
- `python scripts/rwd-audit.py 輸出資料夾 zh-TW`：五種尺寸全畫面截圖巡檢（需要 Python Playwright 與 Chrome）

## 架構重點

- `public/js/rules.js` 是唯一的規則來源（翻滾、蓋章、六種地形、星等），瀏覽器與 Node 測試共用；改規則一定先改這裡並補 `tests/rules.test.js`。
- `public/js/solver.js` 廣度優先求最少步數（查表加速，表格由 `rules.js` 的 `move()` 產生，不另寫規則）；`generator.js` 用「隨機走一段路、把顏料壓過的格子設成目標」產生必定有解的題目；`worker.js` 在背景執行緒出題與算提示。
- `public/js/board.js` 用 CSS 3D 畫盤面，骰子方位由邏輯狀態自己算 `matrix3d`，不要改成 CSS `rotateX/Y` 疊加，否則畫面會和邏輯方位對不上。
- 闖關資料在 `public/data/levels/worldN.json`（6 世界 × 50 關，每關帶 `optimal` 與 `solution`）；改了 `rules.js` 的判定後要重跑對應世界並確認 `npm test` 通過。
- 本機紀錄存在 localStorage `dicestamp:v1`（`storage.js`）。

## 慣例（沿用 Eric 其他小遊戲）

- 介面、註解、commit 訊息、文件一律繁體中文；commit 用 Conventional Commits，每個階段驗證通過後一個 commit。
- 已部署到 https://pjh-eric.github.io/dice-stamp/（repo `PJH-Eric/dice-stamp`）；推送 `main` 就會自動發布，所以沒有要求不要 push。
- 美術全部自繪 SVG，不用 emoji；所有可見元件用 `public/js/ui.js` 的自訂元件（Modal、自繪捲軸、開關、滑桿、下拉選單），不用原生 `<select>`、原生捲軸。
- RWD 驗收優先序：平板 > 桌機 > 手機，五種尺寸（手機直／橫、平板直／橫、桌機）都要看過，中英文都要驗。
- 遊戲畫面左側資訊欄要小、盤面盡量大；手機與平板（觸控）預設顯示方向舵，直向放盤面下方、橫向放右下角並讓盤面往左讓位，不可遮住盤面。
- 「回遊戲大廳」按鈕只放首頁左上角，首頁按上一頁也回遊戲大廳（https://pjh-eric.github.io/game-lobby/）。
- `result-share.js`、`locales/result-share.js`、`vendor/html2canvas.min.js`、`analytics.js`、`scripts/inject-seo.cjs` 是各遊戲共用元件，原樣沿用，不要在這個專案裡改。
- 給 Eric 看截圖之後，刪除 `C:\Eric\AI Agent\Claude outputs` 資料夾。
- 之後要整合進 all-in-one 時，依 `game-all-in-one` skill 進行，不要動到這個獨立專案的既有行為。
