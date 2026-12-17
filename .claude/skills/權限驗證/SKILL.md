---
name: 權限驗證
description: 改完留言板的登入、權限或 RLS 之後，繞過畫面直接打 API 與 Supabase，確認 401／403 與資料庫權限真的擋得住。使用者說「驗證權限」「重打一次」「確認修好了沒」「部署後驗收留言板」時使用。
---

# 權限驗證

藏按鈕不算擋住。這個 Skill 只看**實際打出去的狀態碼與影響筆數**，不看畫面。

## 前置

- 兩個 `@example.com` 測試帳號（甲、乙），密碼放在本機環境變數，**不寫進任何檔案、不貼進對話**：
  `TEST_A_EMAIL`、`TEST_A_PASSWORD`、`TEST_B_EMAIL`、`TEST_B_PASSWORD`
- `VITE_SUPABASE_URL`、`VITE_SUPABASE_KEY`（公開的 publishable key）從 `.env.local` 讀
- **不用伺服器金鑰（secret／service role）**：用最高權限去測一般使用者的權限，測出來不算數
- 目標站預設正式站，可用 `BASE` 換成 `http://localhost:5173`

## 跑法

```powershell
node .claude/skills/權限驗證/verify.mjs
```

腳本用密碼向 Supabase Auth 換 token（`/auth/v1/token?grant_type=password`），然後逐項打，最後列出「預期 vs 實際」，有任何一項不符就以非 0 結束。跑完會把自己建的測試留言刪掉。

## 檢查清單（腳本會逐項跑）

| # | 動作 | 預期 |
|---|---|---|
| 1 | 沒登入 POST /api/comments | 401，再 GET 確認沒存進去 |
| 2 | 亂改的 JWT POST／PATCH／DELETE | 401，不是 500 |
| 3 | 甲 POST 並多送 `author_id` = 乙 | 201；甲看 mine=true、乙看 mine=false |
| 4 | 回應內容 | 不含 `author_id`、`email`、`ip_hash` |
| 5 | 乙 PATCH／DELETE 甲的留言 | 403，內容不變 |
| 6 | 甲、乙 PATCH／DELETE 沒有作者的舊留言 | 403 |
| 7 | 乙直連 Supabase PATCH／DELETE 甲的留言 | 影響 0 筆（`content-range: */0`）或 401／403 |
| 8 | 乙直連 Supabase POST comments（自填 ip_hash） | 401／403（新增只能走 API） |
| 9 | 公開金鑰直連讀 `author_id`、`ip_hash` | 401／403 |
| 10 | 公開金鑰直連 GET blocked_sources | 401／403 |

## 回報格式

每一項一行：`#編號 動作 → 實際狀態碼（預期）✅／❌`。
❌ 的項目附上重現用的 curl（token 寫成 `***`），交給使用者決定怎麼修；這個 Skill **只驗證、不修改程式**。

## 不要做

- 不要把 token、密碼、金鑰印出來或寫進報告
- 不要對不是這個專案的網址發請求
- 不要用「畫面上沒有按鈕」當作通過
