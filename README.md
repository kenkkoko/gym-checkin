# 打卡｜健身次數比一比

上傳健身房照片打卡，跟朋友比誰去得多；上傳 InBody 結果單，自動讀出數字並畫成趨勢。

## 跑起來

```sh
export PATH=/opt/node24/node_modules/node-linux-x64/bin:$PATH   # 需要 Node 24
npm install
npm run dev
```

沒有 `.env` 時是試玩版：三個假朋友，資料只存在瀏覽器。
複製 `.env.example` 成 `.env` 就會接上 Supabase（Learn 3D 專案），用 email 連結登入。

## 結構

- `src/views/`：打卡、排行、身體、朋友、登入
- `src/lib/store/`：`local.js` 試玩資料，`supabase.js` 正式資料
- `supabase/migrations/`：資料表、權限、照片空間（只用 `gym_` 開頭的名稱）
- `supabase/functions/gym-inbody-ocr/`：InBody 辨識，需要 `ANTHROPIC_API_KEY` 或 `GEMINI_API_KEY`

## 檢查

```sh
npm run check:ui
npm run build
```
