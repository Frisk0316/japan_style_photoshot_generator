# 📸 証明写真メーカー (JP Passport Photo Maker)

> 惡搞版日本證明写真生成器 — 上傳任何圖片，自動去背，套用藍白色日式大頭照背景，輸出 JPG / PNG。

![License](https://img.shields.io/badge/license-MIT-blue)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react)
![Vite](https://img.shields.io/badge/Vite-5-646cff?logo=vite)
![AI Powered](https://img.shields.io/badge/AI-Background%20Removal-orange)

---

## ✨ 功能特色

| 功能 | 說明 |
|------|------|
| 📁 上傳任何圖片 | 人、貓、玩偶、鋁箔人都行，無限制 |
| 🤖 AI 自動去背 | 使用 `@imgly/background-removal` 在瀏覽器本地執行，不上傳至任何伺服器 |
| 🎨 4 種背景選擇 | 藍白漸層 / 純藍 / 純白 / 卡奧斯藍（彩蛋） |
| 💾 雙格式輸出 | `.jpg`（檔案小）或 `.png`（支援透明背景） |
| 🔒 完全本地端 | 所有處理都在你的瀏覽器內完成，零資料外洩 |

---

## 🚀 快速開始

### 環境需求

- Node.js `>= 18`
- npm `>= 9`

### 安裝與啟動

```bash
# 1. 複製或下載專案
git clone https://github.com/your-username/jp-photo-maker.git
cd jp-photo-maker

# 2. 安裝依賴
npm install

# 3. 啟動開發伺服器
npm run dev
```

瀏覽器會自動開啟 `http://localhost:5173`。

### 建置正式版

```bash
npm run build     # 輸出至 dist/
npm run preview   # 本地預覽 build 結果
```

---

## 📁 專案結構

```
jp-photo-maker/
├── index.html          # HTML 入口點
├── vite.config.js      # Vite 設定（排除 AI 套件的預優化）
├── package.json        # 依賴與腳本
└── src/
    ├── main.jsx        # React 掛載點
    └── App.jsx         # 主要應用程式元件
```

---

## 🔄 處理流程

```
使用者上傳圖片
      │
      ▼
[ Phase 1: 設定 ]
  選擇背景樣式
  選擇輸出格式 (JPG / PNG)
      │
      ▼
[ Phase 2: AI 去背 ]
  動態載入 @imgly/background-removal
  ONNX 模型在瀏覽器內執行推理
  輸出透明背景 PNG Blob
      │
      ▼
[ Phase 3: 合成 ]
  Canvas API 繪製背景
  將去背結果疊加至中央
      │
      ▼
[ Phase 4: 下載 ]
  canvas.toDataURL() → .jpg / .png
  自動觸發瀏覽器下載
```

---

## 🎨 背景選項

| ID | 名稱 | 說明 |
|----|------|------|
| `jp-classic` | 証明写真 | 標準藍白漸層（最接近日式證件照） |
| `jp-blue`    | 青色     | 純藍色背景 |
| `jp-white`   | 白色     | 純白背景 |
| `jp-meme`    | カオス   | 深藍放射狀漸層（彩蛋） |

---

## ⚙️ 技術選型

| 技術 | 用途 |
|------|------|
| [React 18](https://react.dev/) | UI 框架 |
| [Vite 5](https://vitejs.dev/) | 開發/建置工具 |
| [@imgly/background-removal](https://github.com/imgly/background-removal-js) | 瀏覽器端 AI 去背（WebAssembly + ONNX） |
| Canvas API | 背景合成與圖片輸出 |

> **注意**：`@imgly/background-removal` 首次執行時會從 CDN 下載約 50MB 的 ONNX 模型，之後會被瀏覽器快取。

---

## 🛠 常見問題

**Q: `npm run dev` 出現 `missing script: "dev"`？**  
A: 確認專案根目錄有 `package.json`，且已執行 `npm install`。如果是直接下載單一 `.jsx` 檔，需要完整的專案結構（見上方「專案結構」）。

**Q: 去背效果很差？**  
A: `@imgly/background-removal` 對人物效果最佳，複雜背景或過小的圖片可能效果不穩。建議使用至少 400×400px 的圖片。

**Q: 首次使用很慢？**  
A: 需要下載 AI 模型（~50MB），之後會快取在瀏覽器中。確認網路連線正常。

**Q: 可以部署到 GitHub Pages 嗎？**  
A: 可以。執行 `npm run build` 後，將 `dist/` 資料夾部署即可。注意需在 `vite.config.js` 設定 `base: '/repo-name/'`。

---

## 📜 授權

MIT License — 免費使用，但不建議將輸出圖片用於真實的官方證件。

> 本工具僅供娛樂用途，開發者不對任何誤用負責。  
> このツールはジョーク目的のみです。本物の証明写真には使用しないでください。
