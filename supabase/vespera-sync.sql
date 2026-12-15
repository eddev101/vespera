-- Run once in the Supabase SQL Editor for Vespera cloud sync.
create table if not exists public.vespera_sync (
  id text primary key,
  pair_code_hash text,
  pair_expires_at timestamptz,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.vespera_sync_devices (
  id bigint generated always as identity primary key,
  sync_id text not null references public.vespera_sync(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.vespera_sync enable row level security;
alter table public.vespera_sync_devices enable row level security;
-- No client policies. Only the Vercel API's service-role key accesses these tables.

create or replace function public.vespera_pair_device(p_code_hash text, p_token_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare paired_id text;
begin
  update public.vespera_sync
     set pair_code_hash = null, pair_expires_at = null, updated_at = now()
   where pair_code_hash = p_code_hash and pair_expires_at > now()
   returning id into paired_id;
  if paired_id is not null then
    insert into public.vespera_sync_devices(sync_id, token_hash) values (paired_id, p_token_hash);
  end if;
  return paired_id;
end;
$$;
revoke all on function public.vespera_pair_device(text, text) from public, anon, authenticated;
grant execute on function public.vespera_pair_device(text, text) to service_role;
