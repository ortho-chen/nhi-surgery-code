# 手術碼查詢（Vercel 版，每日自動更新）

手機上最快查健保支付標準「手術」代碼與點數的小 App（PWA，可安裝到主畫面）。
資料**每天自動**從健保署開放資料更新，不需要再手動改檔案。

## 怎麼自動更新

```
手機 App ──▶ 你的 vercel.app /api/codes ──▶ 健保署開放資料 CSV（每日更新）
                    │ 一天快取一次
                    └─ 連不上健保署時 → 用內建資料 data/snapshot.json（116.01.01 版）
```

- 資料來源：健保署「醫療服務給付項目及支付標準」開放資料
  `https://info.nhi.gov.tw/api/iode0000s01/Dataset?rId=A21030000I-D20021-001`
  （政府資料開放平臺 https://data.gov.tw/dataset/174450）
- 每天第一次有人打開 App 時，Vercel 會去健保署抓最新 CSV，結果在 Vercel 快取一天。
- 另外設了每日排程（vercel.json 的 crons，UTC 23:30 ≈ 台灣早上 7:30），會先幫你把當天資料抓好。
- 健保署公告的「未來生效」點數也在 CSV 裡，App 會自動標示「116.01.01 起 → X 點」並列入「異動」。
- 手機端會把當天資料存在手機裡，沒網路也能查；點上方狀態列可強制重新更新。

## 部署到 Vercel（擇一）

建議另外開一個新專案（例如 `surgery-code`），不會影響你原本的網站。

**A. 用 GitHub（推薦，日後改版最方便）**
1. 解壓縮本 zip。
2. 在 GitHub 建一個新的 repository，把解壓後的**所有檔案與資料夾**原樣上傳（`index.html` 要在最上層）。
3. Vercel → **Add New… → Project** → Import 剛剛的 repository。
4. Framework Preset 選 **Other**；Build Command、Output Directory 都留空 → **Deploy**。

**B. 不用 GitHub（指令列）**
1. 電腦先安裝 Node.js。
2. 在解壓後的資料夾裡執行：`npx vercel`（第一次會要你登入、建立專案），再執行 `npx vercel --prod`。

## 部署後檢查

1. 打開 `https://你的網址.vercel.app/api/codes`
   - 看到 `"src":"nhi"` → 成功，資料直接來自健保署。
   - 看到 `"src":"snapshot"` 和 `"err"` → Vercel 暫時連不上健保署，App 會先用內建資料，
     並在狀態列顯示「內建資料」。若一直如此，可能是健保署限制了海外連線（Vercel 沒有台灣機房，本專案已設在最近的香港 hkg1）。
2. Vercel 專案 → **Settings → Cron Jobs** 應該看得到 `/api/warm`（每天一次）。
3. （選用）Settings → Environment Variables 新增 `CRON_SECRET`（任意亂碼），排程網址就只有 Vercel 能呼叫。

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | App 本體（搜尋、分類、常用、異動、安裝按鈕） |
| `api/codes.js` | 伺服器：抓健保署 CSV → 轉成 App 用資料 |
| `api/warm.js` | 每日排程預先更新 |
| `lib/nhi.js` | CSV 解析與手術碼篩選（第二部第二章第七節，代碼 62001–88999） |
| `data/catmap.json` | 手術分類（皮膚、筋骨、神經外科…）與適用層級對照 |
| `data/snapshot.json` | 內建備援資料（116.01.01 版） |
| `manifest.json`、`sw.js`、`icons/` | 安裝為 App、離線使用 |
| `vercel.json` | 區域（hkg1）、排程、快取設定 |

## 使用小技巧

- 輸入代碼前幾碼（如 `640`、`83046`）或中英文關鍵字；多個關鍵字用空白分開（如 `脊椎 融合`）。
- 常用縮寫可直接搜：TKA、THA、ACL、ORIF、CRIF、CTS、PSF、拔骨釘…
- 點開項目可「複製代碼」、「加入常用」；首頁會顯示常用與最近查看。
- 上方切換「手術／全部項目」，全部項目包含診察費、檢查、處置等所有支付標準代碼。

僅供查詢參考，實際申報以健保署公告為準。
