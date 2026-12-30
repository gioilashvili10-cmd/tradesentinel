import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Home, Loader2, PenLine, Search, User } from "lucide-react";
import { toast } from "sonner";

import { Avatar, Composer, PostCard } from "@/components/pulse/Parts";
import { PulseMark } from "@/components/pulse/PulseMark";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getSession } from "@/lib/auth";
import { fetchFeed, fetchPeople, fetchProfile, NotInstalled, setBlock, setFollow, type FeedMode, type Person, type Post, type Profile } from "@/lib/social";

type PulseSearch = { post?: string; u?: string; tab?: "following" };

export const Route = createFileRoute("/pulse")({
  validateSearch: (s: Record<string, unknown>): PulseSearch => {
    const id = (v: unknown) => (typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
    return { post: id(s.post), u: id(s.u), tab: s.tab === "following" ? "following" : undefined };
  },
  head: () => ({ meta: [{ title: "Pulse — Realm" }, { name: "robots", content: "noindex" }] }),
  component: PulsePage,
});

const PAGE = 30;

function FollowButton({ me, person, following, onChange }: { me: string; person: string; following: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={async () => {
        onChange(!following);
        try {
          await setFollow(me, person, !following);
        } catch (e) {
          onChange(following);
          toast.error((e as Error).message);
        }
      }}
      className={`h-8 shrink-0 rounded-full px-4 text-sm font-bold ${following ? "border border-border" : "bg-foreground text-background!"}`}
    >
      {following ? "Following" : "Follow"}
    </button>
  );
}

function PulsePage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/pulse" });
  const { isAdmin } = useIsAdmin();
  const session = getSession();
  const me = { id: session?.userId ?? "", name: session?.fullName || "You", avatar: session?.avatarUrl ?? null };

  const mode: FeedMode = search.post ? "thread" : search.u ? "author" : search.tab === "following" ? "following" : "all";
  const target = search.post ?? search.u ?? null;

  const [posts, setPosts] = useState<Post[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [more, setMore] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState("");
  const [followed, setFollowed] = useState<Set<string>>(new Set());
  const [composeFocus, setComposeFocus] = useState(0);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const [rows, who] = await Promise.all([fetchFeed(mode, target, null, PAGE), mode === "author" && target ? fetchProfile(target) : Promise.resolve(null)]);
      if (mine !== seq.current) return;
      setPosts(rows);
      setProfile(who);
      setMore(mode !== "thread" && rows.length === PAGE);
      setFresh(false);
      setState("ready");
    } catch (e) {
      if (mine !== seq.current) return;
      console.error(e);
      setState(e instanceof NotInstalled ? "missing" : "error");
    }
  }, [mode, target]);

  useEffect(() => {
    setState("loading");
    setPosts([]);
    void load();
    window.scrollTo({ top: 0 });
  }, [load]);

  // like X: tell the person there is something new instead of moving the list under their eyes
  useEffect(() => {
    if (state !== "ready" || mode === "thread" || mode === "author") return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const [top] = await fetchFeed(mode, null, null, 1);
        if (top && posts[0] && top.id !== posts[0].id && top.author_id !== me.id) setFresh(true);
      } catch {
        /* try again next time */
      }
    }, 45_000);
    return () => window.clearInterval(id);
  }, [state, mode, posts, me.id]);

  useEffect(() => {
    const id = window.setTimeout(
      async () => {
        try {
          setPeople(await fetchPeople(query));
        } catch {
          setPeople([]);
        }
      },
      query ? 250 : 0,
    );
    return () => window.clearTimeout(id);
  }, [query, state]);

  const loadMore = async () => {
    const last = posts[posts.length - 1];
    if (!last) return;
    try {
      const rows = await fetchFeed(mode, target, last.activity_at, PAGE);
      setPosts((p) => [...p, ...rows.filter((r) => !p.some((x) => x.id === r.id))]);
      setMore(rows.length === PAGE);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const go = (s: PulseSearch) => void navigate({ search: s });
  const openUser = (id: string) => go({ u: id });
  const home = () => go({});
  const compose = () => {
    if (mode === "thread" || mode === "author") home();
    setComposeFocus((n) => n + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const rail: { label: string; icon: ReactNode; on: boolean; click: () => void }[] = [
    { label: "Home", icon: <Home className="h-6 w-6" />, on: mode === "all" || mode === "following", click: home },
    { label: "Profile", icon: <User className="h-6 w-6" />, on: search.u === me.id, click: () => openUser(me.id) },
  ];

  const card = (p: Post, big?: boolean) => (
    <PostCard
      key={`${p.id}-${p.activity_at}`}
      post={p}
      me={me}
      isAdmin={isAdmin}
      big={big}
      onOpen={() => go({ post: p.id })}
      onAuthor={() => openUser(p.author_id)}
      onChanged={() => (mode === "thread" && p.id === target ? home() : void load())}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1180px] justify-center gap-6 px-0 sm:px-4">
      {/* left rail */}
      <nav aria-label="Pulse" className="sticky top-24 hidden h-fit w-[190px] shrink-0 flex-col gap-1 pt-2 lg:flex">
        <div className="mb-3 flex items-center gap-2 px-3 text-xl font-extrabold">
          <PulseMark className="h-7 w-7" /> Pulse
        </div>
        {rail.map((r) => (
          <button key={r.label} type="button" onClick={r.click} aria-current={r.on ? "page" : undefined} className={`flex items-center gap-4 rounded-full px-3 py-2.5 text-lg hover:bg-foreground/5 ${r.on ? "font-extrabold" : ""}`}>
            {r.icon} {r.label}
          </button>
        ))}
        <button type="button" onClick={compose} className="mt-3 h-12 rounded-full bg-foreground text-base font-bold text-background!">
          Post
        </button>
      </nav>

      {/* feed */}
      <main className="min-h-[80vh] w-full max-w-[600px] border-x border-border">
        <div className="sticky top-16 z-10 border-b border-border bg-background/85 backdrop-blur">
          {mode === "thread" || mode === "author" ? (
            <div className="flex h-[52px] items-center gap-4 px-3">
              <button type="button" aria-label="Back" onClick={() => (window.history.length > 1 ? window.history.back() : home())} className="grid h-9 w-9 place-items-center rounded-full hover:bg-foreground/10">
                <ArrowLeft className="h-5 w-5" />
              </button>
              <h1 className="text-lg font-bold">{mode === "thread" ? "Post" : (profile?.username ?? "Profile")}</h1>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 px-4 pt-2 lg:hidden">
                <PulseMark className="h-6 w-6" />
                <span className="font-extrabold">Pulse</span>
                <button type="button" onClick={() => openUser(me.id)} aria-label="My profile" className="ml-auto">
                  <Avatar name={me.name} url={me.avatar} size={28} />
                </button>
              </div>
              <div role="tablist" className="flex">
                {(
                  [
                    ["For you", undefined],
                    ["Following", "following"],
                  ] as const
                ).map(([label, tab]) => {
                  const on = search.tab === tab;
                  return (
                    <button key={label} type="button" role="tab" aria-selected={on} onClick={() => go({ tab })} className={`relative h-[52px] flex-1 text-[15px] hover:bg-foreground/5 ${on ? "font-bold" : "text-muted-foreground"}`}>
                      {label}
                      {on && <span className="absolute bottom-0 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-sky-500" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {state === "missing" ? (
          <div className="px-8 py-16 text-center">
            <PulseMark className="mx-auto h-12 w-12" />
            <h2 className="mt-4 text-xl font-extrabold">Pulse is almost ready</h2>
            <p className="mt-2 text-muted-foreground">{isAdmin ? "Run supabase/migrations/20261228000000_pulse_social.sql once in Supabase → SQL Editor, then reload." : "It will open here soon."}</p>
          </div>
        ) : (
          <>
            {mode === "author" && profile && (
              <div className="border-b border-border px-4 py-4">
                <div className="flex items-start justify-between">
                  <Avatar name={profile.username} url={profile.avatar_url} size={80} />
                  {profile.user_id !== me.id &&
                    (profile.i_blocked ? (
                      <button type="button" className="h-8 rounded-full border border-border px-4 text-sm font-bold" onClick={() => void setBlock(me.id, profile.user_id, false).then(load)}>
                        Unblock
                      </button>
                    ) : (
                      <FollowButton
                        me={me.id}
                        person={profile.user_id}
                        following={profile.am_following}
                        onChange={(v) => setProfile((p) => p && { ...p, am_following: v, followers: p.followers + (v ? 1 : -1) })}
                      />
                    ))}
                </div>
                <h2 className="mt-3 text-xl font-extrabold">{profile.username}</h2>
                <p className="mt-2 flex gap-4 text-sm text-muted-foreground">
                  <span>
                    <b className="text-foreground">{profile.following}</b> Following
                  </span>
                  <span>
                    <b className="text-foreground">{profile.followers}</b> Followers
                  </span>
                  <span>
                    <b className="text-foreground">{profile.posts}</b> Posts
                  </span>
                </p>
              </div>
            )}

            {(mode === "all" || mode === "following") && (
              <>
                <Composer key={composeFocus} me={me} placeholder="What's happening in your trading?" autoFocus={composeFocus > 0} onPosted={() => void load()} />
                <p className="border-b border-border px-4 py-1.5 text-center text-xs text-muted-foreground">Everyone signed in to Realm can see what you post.</p>
              </>
            )}

            {fresh && (
              <button type="button" onClick={() => void load()} className="block w-full border-b border-border py-3 text-sm font-semibold text-sky-500 hover:bg-sky-500/5">
                Show new posts
              </button>
            )}

            {state === "loading" && (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            )}
            {state === "error" && (
              <div className="py-12 text-center">
                <p className="text-muted-foreground">Couldn't load posts.</p>
                <button type="button" onClick={() => void load()} className="mt-3 rounded-full border border-border px-5 py-2 text-sm font-bold">
                  Try again
                </button>
              </div>
            )}

            {state === "ready" && mode === "thread" && posts.length > 0 && (
              <>
                {card(posts[0], true)}
                <Composer me={me} parentId={posts[0].id} placeholder="Post your reply" onPosted={() => void load()} />
                {posts.slice(1).map((p) => card(p))}
              </>
            )}
            {state === "ready" && mode !== "thread" && posts.map((p) => card(p))}

            {state === "ready" && posts.length === 0 && (
              <p className="px-8 py-14 text-center text-muted-foreground">
                {mode === "following"
                  ? "Posts from people you follow show up here."
                  : mode === "thread"
                    ? "This post isn't available."
                    : mode === "author"
                      ? "No posts yet."
                      : "No posts yet. Be the first."}
              </p>
            )}
            {state === "ready" && more && (
              <button type="button" onClick={() => void loadMore()} className="block w-full py-4 text-sm font-semibold text-sky-500 hover:bg-sky-500/5">
                Show more
              </button>
            )}
          </>
        )}
      </main>

      {/* right column */}
      <aside className="sticky top-24 hidden h-fit w-[300px] shrink-0 flex-col gap-4 pt-2 xl:flex">
        <label className="flex h-11 items-center gap-3 rounded-full border border-border px-4">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people" aria-label="Search people" className="w-full bg-transparent text-sm outline-none" />
        </label>
        <section className="premium-card rounded-2xl p-4">
          <h2 className="mb-3 text-lg font-extrabold">{query ? "People" : "Who to follow"}</h2>
          {people.length === 0 && <p className="text-sm text-muted-foreground">{query ? "Nobody by that name." : "New people will appear as they post."}</p>}
          <ul className="flex flex-col gap-3">
            {people.map((p) => (
              <li key={p.user_id} className="flex items-center gap-3">
                <button type="button" onClick={() => openUser(p.user_id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <Avatar name={p.username} url={p.avatar_url} size={36} />
                  <span className="truncate text-sm font-bold">{p.username}</span>
                </button>
                <FollowButton
                  me={me.id}
                  person={p.user_id}
                  following={followed.has(p.user_id)}
                  onChange={(v) => setFollowed((s) => (v ? new Set(s).add(p.user_id) : new Set([...s].filter((x) => x !== p.user_id))))}
                />
              </li>
            ))}
          </ul>
        </section>
        <button type="button" onClick={compose} className="inline-flex items-center justify-center gap-2 text-sm font-semibold text-muted-foreground lg:hidden">
          <PenLine className="h-4 w-4" /> Write a post
        </button>
      </aside>
    </div>
  );
}
