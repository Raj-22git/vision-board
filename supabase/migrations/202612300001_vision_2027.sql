create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.vision_boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'My 2027 vision',
  year integer not null default 2027 check (year between 2020 and 2100),
  overall_description text not null default '',
  aesthetic_style text not null default 'Pinterest Aesthetic',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.vision_boards(id) on delete cascade,
  category text not null,
  goal_description text not null,
  target_date date,
  no_deadline boolean not null default false,
  affirmation text,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((no_deadline and target_date is null) or (not no_deadline))
);

create table if not exists public.vision_board_items (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.vision_boards(id) on delete cascade,
  goal_id uuid references public.goals(id) on delete set null,
  image_url text,
  position_x numeric not null default 0,
  position_y numeric not null default 0,
  width numeric not null default 1,
  height numeric not null default 1,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists vision_boards_user_updated_idx on public.vision_boards(user_id, updated_at desc);
create index if not exists goals_board_sort_idx on public.goals(board_id, created_at);
create index if not exists board_items_board_sort_idx on public.vision_board_items(board_id, sort_order);

alter table public.profiles enable row level security;
alter table public.vision_boards enable row level security;
alter table public.goals enable row level security;
alter table public.vision_board_items enable row level security;

create policy "Users manage their profile" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users manage their boards" on public.vision_boards for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage goals on their boards" on public.goals for all using (exists (select 1 from public.vision_boards b where b.id = board_id and b.user_id = auth.uid())) with check (exists (select 1 from public.vision_boards b where b.id = board_id and b.user_id = auth.uid()));
create policy "Users manage items on their boards" on public.vision_board_items for all using (exists (select 1 from public.vision_boards b where b.id = board_id and b.user_id = auth.uid())) with check (exists (select 1 from public.vision_boards b where b.id = board_id and b.user_id = auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vision-images', 'vision-images', false, 10485760, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "Users read their vision images" on storage.objects for select to authenticated using (bucket_id = 'vision-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users upload their vision images" on storage.objects for insert to authenticated with check (bucket_id = 'vision-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users update their vision images" on storage.objects for update to authenticated using (bucket_id = 'vision-images' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'vision-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete their vision images" on storage.objects for delete to authenticated using (bucket_id = 'vision-images' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users for each row execute procedure public.create_profile_for_new_user();
