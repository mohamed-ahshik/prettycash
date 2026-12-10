create table if not exists public.deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null default (now() + interval '30 days'),
  requested_via text not null default 'app' check (requested_via in ('app', 'web')),
  status text not null default 'pending' check (status in ('pending', 'cancelled')),
  cancelled_at timestamptz
);

create index if not exists deletion_requests_due_idx
  on public.deletion_requests (purge_after)
  where status = 'pending';

alter table public.deletion_requests enable row level security;

drop policy if exists "own deletion request" on public.deletion_requests;
create policy "own deletion request" on public.deletion_requests
  for select using (auth.uid() = user_id);
