-- 留言的新增、修改只能經過 API，不能拿登入者的 token 直接寫資料庫
--
-- 稽核發現：登入的人（註冊不用驗證 email，誰都能拿到 token）可以跳過 api/comments.js，
--   直接 POST /rest/v1/comments。資料庫只檢查 author_id，於是 API 做的
--   頻率限制（30 秒一則、一小時五則）、重複內容、網址上限、封鎖名單、清掉看不見的字元、Discord 通知
--   全部被繞過，ip_hash 還能自己亂填（被封鎖的人換個 hash 就封不住，也能填別人的 hash 害對方被封）。
--   實測：測試乙直連新增 3 則、每則兩個網址、ip_hash 自填，幾秒內全部 201。
--
-- 改法：收回 authenticated 對 comments 的 insert、update；
--   API 在做完所有檢查之後，改用只在後端的伺服器金鑰寫入，作者一樣由伺服器照登入者填。
--   刪除不受影響（刪自己的留言沒有可以繞過的規則），仍然用登入者自己的連線，資料庫政策再擋一次。
--   comments_insert_own / comments_update_own 兩條政策保留：沒有權限時用不到，
--   但哪天有人誤把權限加回來，仍然只能寫自己的。
revoke insert, update on table public.comments from authenticated;

-- 封鎖名單只有後端會讀寫：表權限也收回，不只靠「開 RLS 不給政策」擋
-- （之前用公開金鑰 GET/PATCH/DELETE 都回 200、影響 0 筆，代表權限是開的、只是被 RLS 濾掉）
revoke all on table public.blocked_sources from anon, authenticated;
