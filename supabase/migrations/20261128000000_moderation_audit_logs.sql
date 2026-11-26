-- Discord 留言管理操作紀錄：只讓後端 service role 讀寫，公開金鑰不能直接看到。
create table if not exists public.moderation_audit_logs (
  id bigint generated always as identity primary key,
  action text not null check (action in ('hide', 'restore', 'block', 'unblock')),
  comment_id bigint references public.comments(id) on delete set null,
  ip_hash text,
  reason text,
  operator_id text not null,
  operator_tag text,
  created_at timestamptz not null default now()
);

create index if not exists moderation_audit_logs_created_at_idx
  on public.moderation_audit_logs (created_at desc);

alter table public.moderation_audit_logs enable row level security;
