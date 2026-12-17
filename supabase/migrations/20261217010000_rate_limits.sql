-- 頻率限制的計數表：/api/chat 用它限制同一個來源（以及全站）多久能問幾次
--
-- 稽核發現：/api/chat 不用登入、沒有任何頻率限制，任何人可以用腳本一直呼叫，把 Groq 額度燒掉。
-- 計數存在資料庫，Vercel 同時開幾個實例都算同一份；固定時間窗：每個 key 每個時間窗一列，送一次 +1
--   key           例如 chat:min:<ip_hash>、chat:day:<ip_hash>、chat:all:day（只存 IP 的 HMAC 雜湊，不存原始 IP）
--   window_start  這個時間窗的開始時間（依窗長對齊）
--   hits          這個時間窗內已經送了幾次
create table if not exists public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

-- 只有後端用伺服器金鑰讀寫：開 RLS 不給政策，表權限也收回
alter table public.rate_limits enable row level security;
revoke all on table public.rate_limits from anon, authenticated;

-- 記一次並回傳「這個時間窗內第幾次」；新增與 +1 在同一個指令裡完成，同時進來的兩個請求不會算成同一次
-- 順手清掉兩天前的舊時間窗，表不會一直長大
create or replace function public.hit_rate_limit(p_key text, p_window_seconds integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  current_hits integer;
begin
  insert into public.rate_limits as r (key, window_start, hits)
  values (
    p_key,
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds),
    1
  )
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into current_hits;

  delete from public.rate_limits where window_start < now() - interval '2 days';
  return current_hits;
end;
$$;

-- 函式只給後端呼叫：網頁拿得到的兩種身分不能自己去加或查計數
revoke execute on function public.hit_rate_limit(text, integer) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, integer) to service_role;
