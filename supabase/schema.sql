create schema if not exists scrapbook_private;
revoke all on schema scrapbook_private from public;
grant usage on schema scrapbook_private to authenticated;

create table scrapbook_private.editors (
  email text primary key check (email = lower(email)),
  display_name text check (char_length(display_name) between 1 and 60)
);

create function scrapbook_private.can_edit()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users as account
    join scrapbook_private.editors as editor on editor.email = lower(account.email)
    where account.id = (select auth.uid())
      and account.email_confirmed_at is not null
  )
$$;
revoke all on function scrapbook_private.can_edit() from public, anon, authenticated;
grant execute on function scrapbook_private.can_edit() to authenticated;

create table public.scrapbook_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null,
  people text[] not null default '{}',
  icon_path text check (icon_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.png$'),
  album_order uuid[] not null default '{}'
);
create table public.albums (
  id uuid primary key,
  title text not null check (char_length(trim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 240),
  theme text not null check (theme in ('rose', 'peach', 'sage', 'lavender', 'sand', 'blue')),
  created_at timestamptz not null default now()
);
create table public.pages (
  id uuid primary key,
  album_id uuid not null references public.albums(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 64),
  position integer not null check (position > 0),
  created_at timestamptz not null default now()
);
create index pages_album_order on public.pages (album_id, position, created_at);
create table public.items (
  id uuid primary key,
  page_id uuid not null references public.pages(id) on delete cascade,
  created_at timestamptz not null default now(),
  data jsonb not null check (
    jsonb_typeof(data) = 'object'
    and data ? 'kind' and data ->> 'kind' in ('photo', 'note', 'text', 'sticker', 'drawing', 'video', 'carousel')
    and case when data ->> 'kind' = 'drawing' then
      data ?& array['points', 'color', 'lineWidth', 'x', 'y', 'w', 'h', 'z'] and jsonb_typeof(data -> 'points') = 'array'
    when data ->> 'kind' = 'video' then
      data ? 'videoPath' and jsonb_typeof(data -> 'videoPath') = 'string'
    when data ->> 'kind' = 'carousel' then
      case when jsonb_typeof(data -> 'slides') = 'array' then
        jsonb_array_length(data -> 'slides') between 2 and 60
      else false end
    else true end
    and octet_length(data::text) <= 12000
  )
);
create index items_page on public.items (page_id);

alter table public.scrapbook_settings enable row level security;
alter table public.albums enable row level security;
alter table public.pages enable row level security;
alter table public.items enable row level security;

revoke all on public.scrapbook_settings, public.albums, public.pages, public.items from public, anon, authenticated;
grant select on public.scrapbook_settings to authenticated;
grant update (icon_path, album_order) on public.scrapbook_settings to authenticated;
grant select, insert, update on public.albums, public.pages to authenticated;
grant select, insert, update, delete on public.items to authenticated;

create policy read_scrapbook_settings on public.scrapbook_settings for select to authenticated using ((select scrapbook_private.can_edit()));
create policy change_app_icon on public.scrapbook_settings for update to authenticated
using ((select scrapbook_private.can_edit())) with check ((select scrapbook_private.can_edit()));
create policy edit_albums on public.albums for all to authenticated using ((select scrapbook_private.can_edit())) with check ((select scrapbook_private.can_edit()));
create policy edit_pages on public.pages for all to authenticated using ((select scrapbook_private.can_edit())) with check ((select scrapbook_private.can_edit()));
create policy edit_items on public.items for all to authenticated using ((select scrapbook_private.can_edit())) with check ((select scrapbook_private.can_edit()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 8000000, array['image/jpeg', 'image/webp']);

create policy read_scrapbook_photos on storage.objects for select to authenticated
using (bucket_id = 'photos' and (select scrapbook_private.can_edit()));
create policy upload_scrapbook_photos on storage.objects for insert to authenticated
with check (bucket_id = 'photos' and (select scrapbook_private.can_edit()) and
  name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy delete_scrapbook_photos on storage.objects for delete to authenticated
using (bucket_id = 'photos' and (select scrapbook_private.can_edit()));

create function public.create_album_with_page(album_id uuid, album_title text, album_description text, album_theme text, page_id uuid, page_title text)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.albums (id, title, description, theme) values (album_id, album_title, album_description, album_theme);
  insert into public.pages (id, album_id, title, position) values (page_id, album_id, page_title, 1);
end
$$;
revoke all on function public.create_album_with_page(uuid, text, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.create_album_with_page(uuid, text, text, text, uuid, text) to authenticated;

create function public.patch_scrapbook_item(item_id uuid, patch jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.items set data = data || patch where id = item_id;
  if not found then raise exception 'Item not available'; end if;
end
$$;
revoke all on function public.patch_scrapbook_item(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.patch_scrapbook_item(uuid, jsonb) to authenticated;

create function scrapbook_private.note_author()
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select editor.display_name
    from auth.users as account
    join scrapbook_private.editors as editor on editor.email = lower(account.email)
    where account.id = (select auth.uid())
      and account.email_confirmed_at is not null
  ), 'שותף לאלבום')
$$;
revoke all on function scrapbook_private.note_author() from public, anon, authenticated;
grant execute on function scrapbook_private.note_author() to authenticated;

create table public.shared_notes (
  id uuid primary key,
  author_id uuid default auth.uid() references auth.users(id) on delete set null,
  author_name text not null default scrapbook_private.note_author(),
  body text not null check (char_length(trim(body)) between 1 and 600),
  color text not null check (color in ('butter', 'pink', 'mint', 'lilac')),
  x_position integer check (x_position between 0 and 10000),
  y_position integer check (y_position between 0 and 100000),
  constraint paired_note_position check ((x_position is null) = (y_position is null)),
  created_at timestamptz not null default now()
);
create index shared_notes_created on public.shared_notes (created_at, id);
create index shared_notes_author on public.shared_notes (author_id);

alter table public.shared_notes enable row level security;
revoke all on public.shared_notes from public, anon, authenticated;
grant select, delete on public.shared_notes to authenticated;
grant insert (id, body, color, x_position, y_position), update (body, color, x_position, y_position) on public.shared_notes to authenticated;

create policy read_shared_notes on public.shared_notes for select to authenticated
using ((select scrapbook_private.can_edit()));
create policy add_shared_notes on public.shared_notes for insert to authenticated
with check ((select scrapbook_private.can_edit()) and author_id = (select auth.uid()));
create policy update_own_shared_notes on public.shared_notes for update to authenticated
using ((select scrapbook_private.can_edit()) and author_id = (select auth.uid()))
with check ((select scrapbook_private.can_edit()) and author_id = (select auth.uid()));
create policy remove_own_shared_notes on public.shared_notes for delete to authenticated
using ((select scrapbook_private.can_edit()) and author_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 50000000, array['video/mp4', 'video/quicktime', 'video/webm']);

create policy read_scrapbook_videos on storage.objects for select to authenticated
using (bucket_id = 'videos' and (select scrapbook_private.can_edit()));
create policy upload_scrapbook_videos on storage.objects for insert to authenticated
with check (bucket_id = 'videos' and (select scrapbook_private.can_edit()) and
  name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(mp4|mov|webm)$' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy delete_scrapbook_videos on storage.objects for delete to authenticated
using (bucket_id = 'videos' and (select scrapbook_private.can_edit()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-icons', 'app-icons', false, 500000, array['image/png']);

create policy read_scrapbook_icons on storage.objects for select to authenticated
using (bucket_id = 'app-icons' and (select scrapbook_private.can_edit()));
create policy upload_scrapbook_icons on storage.objects for insert to authenticated
with check (bucket_id = 'app-icons' and (select scrapbook_private.can_edit()) and
  name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.png$' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy delete_scrapbook_icons on storage.objects for delete to authenticated
using (bucket_id = 'app-icons' and (select scrapbook_private.can_edit()));
