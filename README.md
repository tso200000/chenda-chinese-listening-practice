# 晨達中文聽力練習

Chinese Listening Practice 是獨立的手機版、本機靜態 Web 練習播放器。它不計分、不記錄個人資料，也不連接後端。

## 本機執行

```powershell
npm run serve
```

開啟 `http://127.0.0.1:4173`。

## 驗證

```powershell
npm test
```

音檔 manifest 由 `tools/import-audio.mjs` 根據實際來源檔名產生。來源音檔只會被讀取與複製，不會搬移、刪除或重新命名。
