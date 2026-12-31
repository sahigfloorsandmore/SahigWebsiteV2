-- Run once in Supabase: SQL Editor, paste, Run. Safe to run again.
-- Adds one new table for project managers and lead notes. It does not touch any existing table.
create table if not exists public.lead_center (
  key text primary key,
  value jsonb not null
);
alter table public.lead_center enable row level security;
revoke all on public.lead_center from anon, authenticated;
grant select, insert, update, delete on public.lead_center to service_role;
notify pgrst, 'reload schema';
