-- Run once in the Supabase SQL Editor for Vespera cloud sync.
create table if not exists public.vespera_sync (
  id text primary key,
  token_hash text unique,
  pair_code_hash text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.vespera_sync enable row level security;
-- No client policies: all access goes through the Vercel API using the service-role key.

create or replace function public.vespera_pair_device(p_code_hash text, p_token_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare paired_id text;
begin
  update public.vespera_sync
     set token_hash = p_token_hash,
         pair_code_hash = null,
         updated_at = now()
   where pair_code_hash = p_code_hash
   returning id into paired_id;
  return paired_id;
end;
$$;
revoke all on function public.vespera_pair_device(text, text) from public, anon, authenticated;
grant execute on function public.vespera_pair_device(text, text) to service_role;
