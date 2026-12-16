-- Ejecuta este archivo completo en Supabase > SQL Editor.
-- Usa el bucket existente "Imagenes". No crea ni borra buckets.

create table if not exists public.couple_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cover_path text,
  updated_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.couple_settings enable row level security;
alter table public.notes enable row level security;

drop policy if exists "settings_select_own" on public.couple_settings;
create policy "settings_select_own" on public.couple_settings
for select to authenticated using (auth.uid() = user_id);
drop policy if exists "settings_insert_own" on public.couple_settings;
create policy "settings_insert_own" on public.couple_settings
for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "settings_update_own" on public.couple_settings;
create policy "settings_update_own" on public.couple_settings
for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notes_select_authenticated" on public.notes;
create policy "notes_select_authenticated" on public.notes
for select to authenticated using (true);
drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes
for insert to authenticated with check (auth.uid() = user_id);

-- El bucket Imagenes debe ser público para que la URL de portada pueda mostrarse.
-- La carga se limita a la carpeta couple/<id del usuario>/.
drop policy if exists "cover_upload_own_folder" on storage.objects;
create policy "cover_upload_own_folder" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'Imagenes'
  and (storage.foldername(name))[1] = 'couple'
  and (storage.foldername(name))[2] = auth.uid()::text
);
drop policy if exists "cover_update_own_folder" on storage.objects;
create policy "cover_update_own_folder" on storage.objects
for update to authenticated
using (
  bucket_id = 'Imagenes'
  and (storage.foldername(name))[1] = 'couple'
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'Imagenes'
  and (storage.foldername(name))[1] = 'couple'
  and (storage.foldername(name))[2] = auth.uid()::text
);
