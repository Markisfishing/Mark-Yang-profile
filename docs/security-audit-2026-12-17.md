# 留言板資安稽核報告（2026-12-17）

- 對象：正式站 https://mark-yang-profile.vercel.app 的留言 API（`api/comments.js`、`api/_auth.js`）與 Supabase 的 RLS／欄位權限
- 方法：用 `.claude/agents/資安評估.md` 的稽核 Agent 列出入口、繞過畫面直接打 API 與 Supabase REST；需要身分的部分用兩個 `@example.com` 測試帳號（甲 test-a、乙 test-b）實測
- token、金鑰在本文一律寫成 `***`

## 入口表

| 方法 | 路徑 | 需要登入 | 需要是作者 |
|---|---|---|---|
| GET | /api/comments | 否（帶 token 才標 mine） | — |
| POST | /api/comments | 是 | —（作者由伺服器填） |
| PATCH | /api/comments/:id | 是 | 是 |
| DELETE | /api/comments/:id | 是 | 是 |
| POST | /api/discord-interactions | Discord 簽章 | 白名單 user／role |
| POST | /api/chat、GET /api/apod | 否 | — |
| 直連 | Supabase `/rest/v1/comments`、`blocked_sources` | 依欄位權限＋RLS | 依 RLS |

## 發現的問題（照嚴重程度）

### 【中】登入者可以繞過 API 直接寫資料庫，跳過所有防洗版規則，ip_hash 可自填　→ 已修
- 在哪：`supabase/migrations/20261210000000_comments_author_and_policies.sql` 的 `grant insert (name, body, author_id, ip_hash) ... to authenticated`、`grant update (name, body)`；insert 政策只檢查 author_id
- 怎麼發現的：讀程式碼推得，再用乙的 token 實測
  `curl -X POST "$SUPABASE_URL/rest/v1/comments?select=id" -H "apikey: ***" -H "Authorization: Bearer ***(乙)" -d '{"name":"乙","body":"繞過 0 http://a.example http://b.example","author_id":"<乙>","ip_hash":"fake-hash"}'`
  連打 3 次，幾秒內全部 **201**（API 的規則是 30 秒一則、最多 1 個網址）
- 影響：頻率限制、重複內容、網址上限、封鎖名單、零寬字元清理、Discord 通知全部被跳過；被封鎖的人換個 ip_hash 就封不住，也能填別人的 hash 讓對方被誤封
- 修正：見下方修正紀錄

### 【中】/api/chat 沒有頻率限制　→ 已修（程式已改，正式庫套用 migration 後生效）
- 在哪：`api/chat.js`
- 怎麼發現的：搜 `rate|limit|429|x-forwarded`，沒有任何頻率限制的程式碼（依規則沒有用連打實測）
- 影響：不用登入就能一直呼叫，消耗 Groq 額度
- 修正：新增 `rate_limits` 計數表與 `hit_rate_limit()`（`20261217010000_rate_limits.sql`，只有 service_role 能呼叫）；`api/_rate-limit.js` 用 IP 雜湊計數，`/api/chat` 先檢查再打模型：同一來源每分鐘 10 次、每天 100 次，全站每天 1000 次，超過回 429 與 `Retry-After`，前端依語言顯示要等多久。計數表不存在或連不上時不擋、只記 log，聊天不會因此壞掉

### 【低】正式庫沒有 moderation_audit_logs 表
- 怎麼發現的：`curl "$SUPABASE_URL/rest/v1/moderation_audit_logs?select=*" -H "apikey: ***"` → `404 PGRST205`；對照組 blocked_sources 回 200
- 影響：Discord 下架、封鎖沒有留下紀錄，寫入失敗只記 log
- 建議：套用 `20261128000000_moderation_audit_logs.sql`

### 【低】開放註冊且不驗證 email
- 怎麼發現的：`curl "$SUPABASE_URL/auth/v1/settings" -H "apikey: ***"` → `"disable_signup":false,"mailer_autoconfirm":true`
- 影響：任何人都能立刻拿到 token，放大第一項的影響

### 【低／縱深防禦】blocked_sources 只靠 RLS 擋，表權限沒收回　→ 已修
- 怎麼發現的：公開金鑰 `GET`、`PATCH`、`DELETE /rest/v1/blocked_sources?ip_hash=eq.audit-nonexistent` 都回 `200 []`（權限是開的，只是 RLS 濾掉）
- 修正：同一個 migration 收回 anon、authenticated 的全部權限

## 實測通過的項目

| 測試 | 結果 |
|---|---|
| 沒登入 POST／PATCH／DELETE /api/comments | 401「請先登入」；POST 後再 GET，沒有存進去 |
| 亂改的 JWT、`not.a.jwt` | 401，不是 500 |
| 乙 PATCH、DELETE 甲的留言（#20） | 403「這則留言不是你的」，內容不變 |
| 甲 PATCH、乙 DELETE 沒有作者的舊留言（#4） | 403 |
| 甲 POST 時多送 `author_id` 指向乙 | 201，甲看 `mine: true`、乙看 `mine: false`（作者是甲） |
| 回應欄位 | 只有 id、name、body、createdAt、mine；沒有 author_id、email |
| 登入後壞 JSON／5000 字／不存在 id／非數字 id | 400／413／404／400，訊息不含表名或堆疊 |
| 乙直連 PATCH、DELETE 甲的留言、DELETE 舊留言 | 204 但 `content-range: */0`（影響 0 筆，RLS 擋下） |
| 沒登入直連 DELETE 舊留言 | 401 `42501` |
| 甲直連改自己留言的 status、author_id | 403 `42501`（欄位權限擋下） |
| 乙直連新增、author_id 冒充甲 | 403 `new row violates row-level security policy` |
| 公開金鑰直連讀 author_id、ip_hash、`*` | 401 `42501` |
| 自寫密碼雜湊／token 簽發 | 沒有（只有 `ipHashOf` 用 HMAC 算 IP，登入全交給 Supabase Auth） |
| 寫死的金鑰 | git 追蹤的檔案與正式站打包檔都沒有；`.env` 沒進版控 |

## 注意

- `.env.local`（沒進版控）裡有 `SUPABASE_SECRET_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_JWT_SECRET`，是從 Vercel 拉下來的。後端 `api/comments.js` 本來就用伺服器金鑰讀列表、做防洗版，所以本機開發需要它；它不在任何進版控的檔案裡。
- 這次為了取得甲、乙的登入 token，用伺服器金鑰呼叫了一次 `auth/v1/admin/generate_link`（只拿來登入，之後所有受測請求都是用甲、乙自己的 token）。

## 修正紀錄

**它報的：** 登入者可以直接 POST `/rest/v1/comments`，跳過 API 的頻率限制、網址上限、封鎖名單與 Discord 通知，ip_hash 可以自己亂填。

**我改的：**
- 新增 `supabase/migrations/20261217000000_comments_writes_through_api_only.sql`：`revoke insert, update on public.comments from authenticated`；`revoke all on public.blocked_sources from anon, authenticated`
- `api/comments.js`：新增與修改在所有檢查之後改用伺服器連線寫入，作者照登入者填；修改條件加上 `author_id = 登入者`、`status = visible`；刪除維持用登入者自己的連線讓 RLS 再擋一次

**怎麼確認：**（2026-12-17 正式環境部署 `8e227c1`、在 Supabase SQL Editor 套用 migration 後重打）
- 乙直連 POST `/rest/v1/comments`（自填 ip_hash、兩個網址）：**201 → 403**（`42501`，沒有 insert 權限）
- 甲直連 PATCH 自己的留言：200 → **403**（`42501`，沒有 update 權限）
- 甲經 API 留言：201 → **201**（正常功能沒壞）
- 甲經 API 改自己的留言：200 → **200**
- 乙經 API 改、刪甲的留言：403 → **403**
- 乙直連 DELETE 甲的留言：204 `*/0` → **204 `*/0`**（刪除仍由 RLS 擋，影響 0 筆）
- 公開金鑰 GET `/rest/v1/blocked_sources`：**200 [] → 401**（`42501`）
