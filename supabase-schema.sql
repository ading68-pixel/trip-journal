-- 旅途手账 · TripJournal - Supabase 免费云端协作建表脚本
-- 使用方法：在 Supabase 控制台 -> SQL Editor 中新建查询，粘贴以下全部内容并点击 Run

create table if not exists public.trips (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text default '旅伴'
);

-- 开启行级安全策略（RLS）并允许所有人读写共享行程
alter table public.trips enable row level security;

drop policy if exists "Allow public read trips" on public.trips;
create policy "Allow public read trips"
  on public.trips for select
  using (true);

drop policy if exists "Allow public insert trips" on public.trips;
create policy "Allow public insert trips"
  on public.trips for insert
  with check (true);

drop policy if exists "Allow public update trips" on public.trips;
create policy "Allow public update trips"
  on public.trips for update
  using (true)
  with check (true);

drop policy if exists "Allow public delete trips" on public.trips;
create policy "Allow public delete trips"
  on public.trips for delete
  using (true);

-- 开启实时同步（可选，用于多端即时刷新）
alter publication supabase_realtime add table public.trips;
