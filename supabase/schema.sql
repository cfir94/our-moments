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
  created_at timestamptz not null default now(),
  music_path text check (music_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.mp3$'),
  music_title text check (char_length(trim(music_title)) between 1 and 120),
  cover_path text check (cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp)$'),
  constraint paired_album_music check ((music_path is null) = (music_title is null))
);
create table public.pages (
  id uuid primary key,
  album_id uuid not null references public.albums(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 64),
  position integer not null check (position > 0),
  theme text check (theme in ('rose', 'peach', 'sage', 'lavender', 'sand', 'blue')),
  pattern text check (pattern in ('dots', 'plain', 'gingham', 'confetti', 'petals', 'stripes')),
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

create function public.move_album_items(source_page uuid, target_page uuid, item_ids uuid[], new_page_title text default null)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  parent_album uuid;
  moved_count integer;
begin
  select album_id into parent_album from public.pages where id = source_page;
  if parent_album is null or target_page is null or source_page = target_page
    or coalesce(cardinality(item_ids), 0) = 0 then
    raise exception 'Invalid page or selection' using errcode = '22023';
  end if;

  if new_page_title is not null then
    perform id from public.albums where id = parent_album for update;
    insert into public.pages (id, album_id, title, position)
    values (target_page, parent_album, new_page_title,
      (select coalesce(max(position), 0) + 1 from public.pages where album_id = parent_album));
  elsif not exists (select from public.pages where id = target_page and album_id = parent_album) then
    raise exception 'Target page must be in the same album' using errcode = '22023';
  end if;

  update public.items set page_id = target_page where page_id = source_page and id = any(item_ids);
  get diagnostics moved_count = row_count;
  if moved_count <> cardinality(item_ids) then
    raise exception 'Selection changed' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.move_album_items(uuid, uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.move_album_items(uuid, uuid, uuid[], text) to authenticated;

create function public.move_album_item_at(source_page uuid, target_page uuid, item_id uuid, item_x integer, item_y integer, new_page_title text default null)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if item_x is null or item_y is null or item_x not between 0 and 1000 or item_y < 0 then
    raise exception 'Invalid item position' using errcode = '22023';
  end if;

  perform public.move_album_items(source_page, target_page, array[item_id], new_page_title);
  update public.items
    set data = data || jsonb_build_object('x', item_x, 'y', item_y, 'z',
      (select coalesce(max((other.data->>'z')::integer), 0) + 1 from public.items as other
        where other.page_id = target_page and other.id <> item_id))
    where id = item_id and page_id = target_page;
end
$$;
revoke all on function public.move_album_item_at(uuid, uuid, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.move_album_item_at(uuid, uuid, uuid, integer, integer, text) to authenticated;

create function public.merge_album_photos(dragged_id uuid, target_id uuid, dragged_data jsonb, target_data jsonb, carousel_data jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  matched integer;
begin
  if dragged_id = target_id or dragged_data ->> 'kind' <> 'photo'
    or target_data ->> 'kind' not in ('photo', 'carousel') or carousel_data ->> 'kind' <> 'carousel' then
    raise exception 'Invalid carousel selection' using errcode = '22023';
  end if;

  perform id from public.items where id in (dragged_id, target_id) order by id for update;
  select count(*) into matched from public.items as dragged
    join public.items as target on target.page_id = dragged.page_id
    where dragged.id = dragged_id and target.id = target_id
      and dragged.data = dragged_data and target.data = target_data;
  if matched <> 1 then
    raise exception 'Carousel selection changed' using errcode = '22023';
  end if;
  update public.items set data = carousel_data where id = target_id;
  delete from public.items where id = dragged_id;
end
$$;
revoke all on function public.merge_album_photos(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.merge_album_photos(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

create function public.extract_carousel_photos(carousel_id uuid, expected_page uuid, previous_data jsonb, remaining_data jsonb, extracted jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  kept jsonb;
begin
  perform id from public.items where id = carousel_id and page_id = expected_page
    and data = previous_data and data ->> 'kind' = 'carousel' for update;
  if not found then raise exception 'Carousel selection changed' using errcode = '22023'; end if;

  if remaining_data = 'null'::jsonb then remaining_data := null; end if;
  kept := case
    when remaining_data is null then '[]'::jsonb
    when remaining_data ->> 'kind' = 'photo' then jsonb_build_array(remaining_data)
    when remaining_data ->> 'kind' = 'carousel' then remaining_data -> 'slides'
  end;
  if jsonb_typeof(kept) is distinct from 'array' or jsonb_typeof(extracted) is distinct from 'array' then
    raise exception 'Invalid carousel photos' using errcode = '22023';
  end if;
  if jsonb_array_length(extracted) = 0
    or jsonb_array_length(extracted) + jsonb_array_length(kept) <> jsonb_array_length(previous_data -> 'slides')
    or exists (select from jsonb_array_elements(extracted) as photo where photo -> 'data' ->> 'kind' is distinct from 'photo')
    or exists (
      select value ->> 'path', value ->> 'asset' from jsonb_array_elements(previous_data -> 'slides')
      except all
      select photo ->> 'path', photo ->> 'asset' from (
        select value as photo from jsonb_array_elements(kept)
        union all
        select value -> 'data' from jsonb_array_elements(extracted)
      ) as outputs
    ) then
    raise exception 'Invalid carousel photos' using errcode = '22023';
  end if;

  if remaining_data is null then
    delete from public.items where id = carousel_id;
  else
    update public.items set data = remaining_data where id = carousel_id;
  end if;
  insert into public.items (id, page_id, created_at, data)
    select photo.id, expected_page, photo.created_at, photo.data
    from jsonb_to_recordset(extracted) as photo(id uuid, created_at timestamptz, data jsonb);
end
$$;
revoke all on function public.extract_carousel_photos(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.extract_carousel_photos(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

create function public.delete_scrapbook_item(item_id uuid, previous_data jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.items where id = item_id and data = previous_data;
  if not found then raise exception 'Item selection changed' using errcode = '22023'; end if;
end
$$;
revoke all on function public.delete_scrapbook_item(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.delete_scrapbook_item(uuid, jsonb) to authenticated;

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
  width_px integer check (width_px between 150 and 560),
  constraint paired_note_position check ((x_position is null) = (y_position is null)),
  created_at timestamptz not null default now()
);
create index shared_notes_created on public.shared_notes (created_at, id);
create index shared_notes_author on public.shared_notes (author_id);

alter table public.shared_notes enable row level security;
revoke all on public.shared_notes from public, anon, authenticated;
grant select, delete on public.shared_notes to authenticated;
grant insert (id, body, color, x_position, y_position, width_px), update (body, color, x_position, y_position, width_px) on public.shared_notes to authenticated;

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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('album-music', 'album-music', false, 20971520, array['audio/mpeg']);

create policy read_album_music on storage.objects for select to authenticated
using (bucket_id = 'album-music' and (select scrapbook_private.can_edit()));
create policy upload_album_music on storage.objects for insert to authenticated
with check (bucket_id = 'album-music' and (select scrapbook_private.can_edit()) and
  name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.mp3$' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy delete_album_music on storage.objects for delete to authenticated
using (bucket_id = 'album-music' and (select scrapbook_private.can_edit()));
