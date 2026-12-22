# 骰子蓋印章（dice-stamp）

單機益智解謎小遊戲：在格子地板上翻滾骰子，讓沾了顏料的那一面壓在每個虛線圈上，把印章蓋滿就過關。

- 闖關：5 個世界＝5 段難度（幼幼班、簡單、普通、困難、神話），各 100 關，共 500 關（每 10 關一個大印章關，可收集 50 張動物貼紙）
- 隨機挑戰：幼幼班／簡單／普通／困難／神話五段難度，無限出題
- 每一關都會計時（每 10ms 跳一次，顯示到 0.01 秒）；只供參考、不影響星等，暫停或開設定時會停住，重來會歸零
- 每日挑戰：台北時間切日，每天五段難度各一題，全世界同一題
- 繁體中文／简体中文／English、手機平板桌機直橫向都能玩
- 純前端，不連任何伺服器，紀錄存在瀏覽器 localStorage（`dicestamp:v1`）

## 本機啟動

```bash
npm start            # http://localhost:3140（Windows 可直接按 啟動遊戲.bat）
```

不需要 `npm install`，專案沒有任何執行期依賴（需要 Node 20 以上）。啟動視窗會列出同一個 Wi-Fi 的手機平板可以連的網址。

## 測試

```bash
npm test             # 規則單元測試＋500 關逐關照解答走一次＋隨機出題抽測
```

## 關卡

- `scripts/gen-levels.js` 離線產生闖關關卡（`node scripts/gen-levels.js [世界編號...]`），輸出 `public/data/levels/worldN.json`。
- 產生方式：隨機盤面 → 依規則實際走一段路 → 把顏料壓過的格子設為目標圈（所以一定有解）→ 解答器（廣度優先搜尋）算出最少步數。
- 每個世界的主機制必須「真的有用」：把該機制拿掉後若一樣走得完而且步數不會變長，就丟掉重出。
- 同一世界不會出現旋轉或鏡射後相同的盤面；每 10 關內依最少步數由短到長排列，第 10 關固定為大印章關。
- 隨機與每日挑戰在瀏覽器的背景執行緒（`js/worker.js`）即時產生，神話難度多數 1 秒內、少數題目要幾秒。

## 專案結構

```
public/
  index.html  css/style.css  favicon.svg
  js/rules.js       規則核心（翻滾、蓋章、地形、星等），瀏覽器與 Node 共用
  js/solver.js      解答器（最少步數、提示）
  js/generator.js   關卡產生器與五段難度參數
  js/worker.js      背景執行緒：出題、算提示
  js/board.js       CSS 3D 盤面與骰子動畫（自己算 matrix3d）
  js/app.js         畫面流程
  js/art.js         全部自繪 SVG
  js/ui.js          自訂元件（Modal、自繪捲軸、開關、滑桿、下拉選單）
  js/i18n.js  js/locales.js  js/locales-cn.js（由 scripts/gen-zh-cn.py 轉出）
  js/audio.js       Web Audio 即時合成音效與音樂（沒有外部音檔）
  js/storage.js     本機紀錄
  data/levels/      闖關 500 關
scripts/  gen-levels.js  gen-zh-cn.py  inject-seo.cjs
tests/    rules.test.js  levels.test.js
```

## 首頁廣告

正式網站的首頁會載入根網站共用的 `/game-menu-ads.js`，廣告接在選單下方（`.home-in`），離開首頁就移除；選擇器登記在 `pjh-eric.github.io` repo 的允許清單。本機不會載入。

## 部署

正式網址：https://pjh-eric.github.io/dice-stamp/

推送到 `main` 後，`.github/workflows/pages.yml` 會先跑 `npm test`，再執行 `node scripts/inject-seo.cjs` 注入 SEO 標籤與 GA4，最後把 `public/` 發到 GitHub Pages。GA4 量測 ID 可用 repository variable `GA_MEASUREMENT_ID` 覆蓋，沒設定時沿用共用 ID；只在正式網址 `pjh-eric.github.io` 才會載入。注入結果只在部署產物裡，不要把注入後的 `index.html` commit 回來。

語言設定和遊戲大廳共用（localStorage `game-island-lang`，也接受網址 `?lang=en`）；在別的分頁換語言時，開著的遊戲會立即跟著切換，盤面與秒數不受影響。

## 共用元件與授權

- `js/result-share.js`、`js/locales/result-share.js`、`js/vendor/html2canvas.min.js`（html2canvas 1.4.1，MIT）：結算分享圖片共用元件，原樣沿用，請勿在單一遊戲裡修改。
- `js/analytics.js`、`scripts/inject-seo.cjs`：GA4 與 SEO 共用元件，原樣沿用。
- 美術全部為本專案自繪 SVG；音效與音樂由程式即時合成，沒有外部素材。
