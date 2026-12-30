-- Realm Pulse: the social feed (posts, replies, likes, reposts, follows, blocks, reports).
-- Run this once in Supabase → SQL Editor. It is safe to run again.
--
-- Rules it enforces, whatever the app does:
--   * only signed-in, not banned people can write, and only as themselves;
--   * reading goes through functions that show a username and picture, never an email or real name;
--   * a person you blocked disappears from your feed, and you from theirs;
--   * at most 8 posts a minute and 200 a day per person.

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.social_posts(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 280),
  image_path text,
  created_at timestamptz not null default now(),
  constraint social_posts_not_empty check (btrim(body) <> '' or image_path is not null),
  constraint social_posts_own_image check (image_path is null or image_path like author_id::text || '/%')
);
create index if not exists social_posts_recent on public.social_posts (created_at desc) where parent_id is null;
create index if not exists social_posts_author on public.social_posts (author_id, created_at desc);
create index if not exists social_posts_parent on public.social_posts (parent_id, created_at);

create table if not exists public.social_likes (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists public.social_reposts (
  post_id uuid not null references public.social_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists social_reposts_user on public.social_reposts (user_id, created_at desc);
create table if not exists public.social_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists social_follows_followee on public.social_follows (followee_id);
create table if not exists public.social_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create table if not exists public.social_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);

create or replace function public.social_can_write()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and not coalesce((select p.is_banned from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.social_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.has_role(auth.uid(), 'admin'::public.app_role);
$$;

-- true when either of the two has blocked the other
create or replace function public.social_hidden(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.social_blocks
                 where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

-- spam limit
create or replace function public.social_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now(); -- nobody back-dates or pins a post to the top
  if (select count(*) from public.social_posts where author_id = new.author_id and created_at > now() - interval '1 minute') >= 8
     or (select count(*) from public.social_posts where author_id = new.author_id and created_at > now() - interval '1 day') >= 200 then
    raise exception 'SLOW_DOWN';
  end if;
  return new;
end $$;
drop trigger if exists social_posts_limit on public.social_posts;
create trigger social_posts_limit before insert on public.social_posts for each row execute function public.social_rate_limit();

alter table public.social_posts enable row level security;
alter table public.social_likes enable row level security;
alter table public.social_reposts enable row level security;
alter table public.social_follows enable row level security;
alter table public.social_blocks enable row level security;
alter table public.social_reports enable row level security;

grant select, insert, delete on public.social_posts, public.social_likes, public.social_reposts, public.social_follows, public.social_blocks to authenticated;
grant select, insert on public.social_reports to authenticated;
grant all on public.social_posts, public.social_likes, public.social_reposts, public.social_follows, public.social_blocks, public.social_reports to service_role;

drop policy if exists social_posts_read on public.social_posts;
create policy social_posts_read on public.social_posts for select to authenticated
  using (not public.social_hidden(auth.uid(), author_id));
drop policy if exists social_posts_write on public.social_posts;
create policy social_posts_write on public.social_posts for insert to authenticated
  with check (author_id = auth.uid() and public.social_can_write()
              and (parent_id is null or exists (select 1 from public.social_posts p where p.id = social_posts.parent_id)));
drop policy if exists social_posts_delete on public.social_posts;
create policy social_posts_delete on public.social_posts for delete to authenticated
  using (author_id = auth.uid() or public.social_is_admin());

drop policy if exists social_likes_own on public.social_likes;
create policy social_likes_own on public.social_likes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.social_can_write());
drop policy if exists social_reposts_own on public.social_reposts;
create policy social_reposts_own on public.social_reposts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.social_can_write());
drop policy if exists social_follows_own on public.social_follows;
create policy social_follows_own on public.social_follows for all to authenticated
  using (follower_id = auth.uid()) with check (follower_id = auth.uid() and public.social_can_write() and not public.social_hidden(follower_id, followee_id));
drop policy if exists social_blocks_own on public.social_blocks;
create policy social_blocks_own on public.social_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());
drop policy if exists social_reports_add on public.social_reports;
create policy social_reports_add on public.social_reports for insert to authenticated
  with check (reporter_id = auth.uid());
drop policy if exists social_reports_read on public.social_reports;
create policy social_reports_read on public.social_reports for select to authenticated
  using (reporter_id = auth.uid() or public.social_is_admin());

-- ---------- reading ----------
-- p_mode: 'all' | 'following' | 'author' (p_target = user) | 'thread' (p_target = post: the post, then its replies)
create or replace function public.social_feed(p_mode text default 'all', p_target uuid default null, p_before timestamptz default null, p_limit int default 30)
returns table (
  id uuid, author_id uuid, username text, avatar_url text, body text, image_path text, parent_id uuid, created_at timestamptz,
  activity_at timestamptz, reposted_by text, likes bigint, reposts bigint, replies bigint, liked boolean, reposted boolean, reports bigint
)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  items as (
    select p.id as post_id, p.created_at as at, null::uuid as reposter
      from public.social_posts p, me
     where (p_mode = 'all' and p.parent_id is null)
        or (p_mode = 'author' and p.author_id = p_target)
        or (p_mode = 'thread' and (p.id = p_target or p.parent_id = p_target))
        or (p_mode = 'following' and p.parent_id is null and (p.author_id = me.uid
            or exists (select 1 from public.social_follows f where f.follower_id = me.uid and f.followee_id = p.author_id)))
    union all
    select r.post_id, r.created_at, r.user_id
      from public.social_reposts r, me
     where (p_mode = 'author' and r.user_id = p_target)
        or (p_mode = 'following' and exists (select 1 from public.social_follows f where f.follower_id = me.uid and f.followee_id = r.user_id))
  ),
  latest as (
    select distinct on (post_id) post_id, at, reposter from items order by post_id, at desc
  )
  select p.id, p.author_id, coalesce(nullif(a.username, ''), 'trader'), a.avatar_url, p.body, p.image_path, p.parent_id, p.created_at,
         l.at,
         case when l.reposter is null then null else (select coalesce(nullif(x.username, ''), 'trader') from public.profiles x where x.id = l.reposter) end,
         (select count(*) from public.social_likes k where k.post_id = p.id),
         (select count(*) from public.social_reposts k where k.post_id = p.id),
         (select count(*) from public.social_posts k where k.parent_id = p.id),
         exists (select 1 from public.social_likes k where k.post_id = p.id and k.user_id = me.uid),
         exists (select 1 from public.social_reposts k where k.post_id = p.id and k.user_id = me.uid),
         case when public.social_is_admin() then (select count(*) from public.social_reports k where k.post_id = p.id) else 0 end
    from latest l
    join public.social_posts p on p.id = l.post_id
    join public.profiles a on a.id = p.author_id
    cross join me
   where me.uid is not null
     and not public.social_hidden(me.uid, p.author_id)
     and (not coalesce(a.is_banned, false) or public.social_is_admin())
     and (p_before is null or l.at < p_before)
   order by
     case when p_mode = 'thread' and p.id = p_target then 0 else 1 end,
     case when p_mode = 'thread' then l.at end asc,
     l.at desc
   limit least(greatest(p_limit, 1), 60);
$$;

create or replace function public.social_profile(p_user uuid)
returns table (user_id uuid, username text, avatar_url text, followers bigint, following bigint, posts bigint, am_following boolean, i_blocked boolean)
language sql stable security definer set search_path = public as $$
  select a.id, coalesce(nullif(a.username, ''), 'trader'), a.avatar_url,
         (select count(*) from public.social_follows f where f.followee_id = a.id),
         (select count(*) from public.social_follows f where f.follower_id = a.id),
         (select count(*) from public.social_posts p where p.author_id = a.id),
         exists (select 1 from public.social_follows f where f.follower_id = auth.uid() and f.followee_id = a.id),
         exists (select 1 from public.social_blocks b where b.blocker_id = auth.uid() and b.blocked_id = a.id)
    from public.profiles a
   where auth.uid() is not null and a.id = p_user;
$$;

-- people to follow (p_query empty: those who posted recently), or a username search
create or replace function public.social_people(p_query text default '', p_limit int default 5)
returns table (user_id uuid, username text, avatar_url text)
language sql stable security definer set search_path = public as $$
  select a.id, coalesce(nullif(a.username, ''), 'trader'), a.avatar_url
    from public.profiles a
    left join lateral (select max(p.created_at) as last from public.social_posts p where p.author_id = a.id) x on true
   where auth.uid() is not null and a.id <> auth.uid()
     and not coalesce(a.is_banned, false)
     and not public.social_hidden(auth.uid(), a.id)
     and case when btrim(p_query) = '' then
               x.last is not null and not exists (select 1 from public.social_follows f where f.follower_id = auth.uid() and f.followee_id = a.id)
             else position(lower(btrim(p_query)) in lower(coalesce(a.username, ''))) > 0 end
   order by x.last desc nulls last
   limit least(greatest(p_limit, 1), 20);
$$;

revoke all on function public.social_feed(text, uuid, timestamptz, int), public.social_profile(uuid), public.social_people(text, int),
  public.social_can_write(), public.social_is_admin(), public.social_hidden(uuid, uuid) from public, anon;
grant execute on function public.social_feed(text, uuid, timestamptz, int), public.social_profile(uuid), public.social_people(text, int),
  public.social_can_write(), public.social_is_admin(), public.social_hidden(uuid, uuid) to authenticated, service_role;

-- ---------- pictures on posts ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-images', 'social-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = 4194304, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists social_images_add on storage.objects;
create policy social_images_add on storage.objects for insert to authenticated
  with check (bucket_id = 'social-images' and (storage.foldername(name))[1] = auth.uid()::text and public.social_can_write());
drop policy if exists social_images_remove on storage.objects;
create policy social_images_remove on storage.objects for delete to authenticated
  using (bucket_id = 'social-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.social_is_admin()));
