-- 留言加上作者，並把資料表的權限從「只有後端」改成「照登入的人判斷」
--
-- 之前：comments 開了 RLS 但沒有任何政策，只有後端用 secret key 讀寫
-- 之後：後端寫入時帶著登入者的 token，資料庫用下面四條政策再擋一次；
--       就算有人拿公開金鑰（publishable key）繞過網站直接打資料庫，也改不了、刪不了別人的留言

-- ── 作者欄位 ─────────────────────────────────────────
--   author_id  留言的人在 Supabase Auth 的 id，由伺服器照登入者填，前端送的不算數
--              可以留白：加登入之前的舊留言沒有作者，誰都不能改（政策比對 null 永遠不成立）
--              帳號刪掉時，他的留言一起刪掉（用不到的資料不留）
alter table public.comments
  add column if not exists author_id uuid references auth.users (id) on delete cascade;

-- 改、刪時用 author_id 比對，加索引查得快
create index if not exists comments_author_id_idx on public.comments (author_id);

-- ── 欄位權限：網頁拿得到的兩種身分（anon 沒登入、authenticated 已登入）能碰哪些欄位 ──
-- 先全部收回，再一欄一欄給：
--   讀：只給公開顯示要用的欄位；ip_hash（防洗版用）、author_id（會洩漏誰寫了哪幾則）、hidden_at 都讀不到
--   新增：只能填 name、body，以及伺服器代填的 author_id、ip_hash；status 用預設的 visible，不能自己設
--   修改：只能改 name、body；不能改作者、不能把被下架的留言自己改回公開
revoke all on table public.comments from anon, authenticated;
grant select (id, name, body, created_at, status) on table public.comments to anon, authenticated;
grant insert (name, body, author_id, ip_hash) on table public.comments to authenticated;
grant update (name, body) on table public.comments to authenticated;
grant delete on table public.comments to authenticated;

-- ── 四條政策（舊的先刪掉再建，不留兩套）─────────────────
drop policy if exists "comments_select_visible" on public.comments;
drop policy if exists "comments_insert_own" on public.comments;
drop policy if exists "comments_update_own" on public.comments;
drop policy if exists "comments_delete_own" on public.comments;

-- 讀：任何人都可以，沒登入的跟登入的都算；只看得到公開（visible）的留言
create policy "comments_select_visible" on public.comments
  for select to anon, authenticated
  using (status = 'visible');

-- 留言：要登入，而且作者只能是登入的那個人自己
create policy "comments_insert_own" on public.comments
  for insert to authenticated
  with check (author_id = (select auth.uid()));

-- 改：只有作者；改之前（using）跟改之後（with check）的作者都要是登入的那個人
create policy "comments_update_own" on public.comments
  for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

-- 刪：只有作者
create policy "comments_delete_own" on public.comments
  for delete to authenticated
  using (author_id = (select auth.uid()));
