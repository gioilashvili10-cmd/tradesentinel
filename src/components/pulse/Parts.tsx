import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, MessageCircle, MoreHorizontal, Repeat2, Heart, Share, X, Flag, Ban, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { createPost, deletePost, imageUrl, reportPost, setBlock, setLike, setRepost, type Post } from "@/lib/social";

export function Avatar({ name, url, size = 40 }: { name: string; url: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  return url && !broken ? (
    <img src={url} alt="" onError={() => setBroken(true)} referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-foreground/10 font-bold uppercase" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {Array.from(name)[0] ?? "?"}
    </span>
  );
}

export function ago(iso: string) {
  const s = (Date.now() - +new Date(iso)) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
}

type Me = { id: string; name: string; avatar: string | null };

export function Composer({ me, parentId = null, placeholder, onPosted, autoFocus }: { me: Me; parentId?: string | null; placeholder: string; onPosted: () => void; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!file) return setPreview("");
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => {
    if (autoFocus) area.current?.focus();
  }, [autoFocus]);

  const left = 280 - text.length;
  const ready = (text.trim().length > 0 || !!file) && left >= 0 && !busy;
  const send = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      await createPost(me.id, text, file, parentId);
      setText("");
      setFile(null);
      if (area.current) area.current.style.height = "auto";
      onPosted();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex gap-3 border-b border-border px-4 py-3">
      <Avatar name={me.name} url={me.avatar} />
      <div className="min-w-0 flex-1">
        <textarea
          ref={area}
          value={text}
          rows={1}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          }}
          className="w-full resize-none overflow-hidden bg-transparent py-2 text-lg leading-snug outline-none placeholder:text-muted-foreground"
        />
        {preview && (
          <div className="relative mt-2 w-fit">
            <img src={preview} alt="Picture to post" className="max-h-72 rounded-2xl border border-border" />
            <button type="button" aria-label="Remove picture" onClick={() => setFile(null)} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/70 text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="mt-2 flex items-center justify-between gap-3">
          <button type="button" aria-label="Add a picture" onClick={() => input.current?.click()} className="grid h-9 w-9 place-items-center rounded-full text-sky-500! hover:bg-sky-500/10 [&_*]:text-inherit!">
            <ImagePlus className="h-5 w-5" />
          </button>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => (setFile(e.target.files?.[0] ?? null), (e.target.value = ""))} />
          <div className="flex items-center gap-3">
            {text.length > 0 && <span className={`text-xs tabular-nums ${left < 0 ? "font-bold text-red-500" : "text-muted-foreground"}`}>{left}</span>}
            <button type="button" disabled={!ready} onClick={() => void send()} className="inline-flex h-9 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-bold text-background! disabled:opacity-40 [&_*]:text-inherit!">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {parentId ? "Reply" : "Post"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PostCard({
  post,
  me,
  isAdmin,
  big,
  onOpen,
  onAuthor,
  onChanged,
}: {
  post: Post;
  me: Me;
  isAdmin: boolean;
  big?: boolean;
  onOpen: () => void;
  onAuthor: () => void;
  onChanged: () => void;
}) {
  const [p, setP] = useState(post);
  useEffect(() => setP(post), [post]);
  const mine = p.author_id === me.id;

  // show the change at once, undo it if the server says no
  const flip = async (kind: "like" | "repost") => {
    const before = p;
    const on = kind === "like" ? !p.liked : !p.reposted;
    setP(kind === "like" ? { ...p, liked: on, likes: p.likes + (on ? 1 : -1) } : { ...p, reposted: on, reposts: p.reposts + (on ? 1 : -1) });
    try {
      await (kind === "like" ? setLike : setRepost)(me.id, p.id, on);
    } catch (e) {
      setP(before);
      toast.error((e as Error).message);
    }
  };
  const act = async (fn: () => Promise<void>, done: string) => {
    try {
      await fn();
      toast.success(done);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const share = async () => {
    const url = `${window.location.origin}/pulse?post=${p.id}`;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied", { description: "It opens for people signed in to Realm." });
      }
    } catch {
      /* closed the share sheet */
    }
  };

  // the app forces one text colour on every button, so the state colours have to insist
  const action = "group inline-flex items-center gap-1.5 text-[13px] text-muted-foreground [&_*]:text-inherit!";
  const dot = "grid h-8 w-8 place-items-center rounded-full";

  return (
    <article className="border-b border-border px-4 py-3 transition-colors hover:bg-foreground/[0.025]">
      {p.reposted_by && (
        <p className="mb-1 ml-9 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <Repeat2 className="h-3.5 w-3.5" /> {p.reposted_by} reposted
        </p>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={onAuthor} aria-label={`Open ${p.username}'s profile`} className="self-start">
          <Avatar name={p.username} url={p.avatar_url} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onAuthor} className="truncate font-bold hover:underline">
              {p.username}
            </button>
            <span className="text-sm text-muted-foreground">·</span>
            <button type="button" onClick={onOpen} className="shrink-0 text-sm text-muted-foreground hover:underline">
              <time dateTime={p.created_at} title={new Date(p.created_at).toLocaleString()}>
                {ago(p.created_at)}
              </time>
            </button>
            {p.reports > 0 && <span className="rounded-full bg-red-500/15 px-2 text-xs font-bold text-red-500">{p.reports} reports</span>}
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Post options" className={`${dot} ml-auto text-muted-foreground hover:bg-foreground/10`}>
                <MoreHorizontal className="h-4 w-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {(mine || isAdmin) && (
                  <DropdownMenuItem className="text-red-500" onClick={() => window.confirm("Delete this post?") && void act(() => deletePost(p), "Post deleted")}>
                    <Trash2 className="mr-2 h-4 w-4" /> Delete
                  </DropdownMenuItem>
                )}
                {!mine && (
                  <>
                    <DropdownMenuItem
                      onClick={() => {
                        const reason = window.prompt("What's wrong with this post? (optional)");
                        if (reason !== null) void act(() => reportPost(me.id, p.id, reason), "Reported. Thank you.");
                      }}
                    >
                      <Flag className="mr-2 h-4 w-4" /> Report
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => window.confirm(`Block ${p.username}? You won't see each other's posts.`) && void act(() => setBlock(me.id, p.author_id, true), "Blocked")}>
                      <Ban className="mr-2 h-4 w-4" /> Block {p.username}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {p.body && (
            <p onClick={() => !window.getSelection()?.toString() && onOpen()} className={`cursor-pointer whitespace-pre-wrap break-words ${big ? "text-xl leading-relaxed" : "text-[15px] leading-normal"}`}>
              {p.body}
            </p>
          )}
          {p.image_path && (
            <button type="button" onClick={onOpen} className="mt-2 block w-full overflow-hidden rounded-2xl border border-border">
              <img src={imageUrl(p.image_path)} alt="Picture attached to the post" loading="lazy" className="max-h-[520px] w-full object-cover" />
            </button>
          )}
          <div className="mt-2 flex max-w-md items-center justify-between">
            <button type="button" onClick={onOpen} className={`${action} hover:text-sky-500!`} aria-label={`Reply, ${p.replies} so far`}>
              <span className={`${dot} group-hover:bg-sky-500/10`}>
                <MessageCircle className="h-[18px] w-[18px]" />
              </span>
              {p.replies || ""}
            </button>
            <button type="button" onClick={() => void flip("repost")} aria-pressed={p.reposted} aria-label={`Repost, ${p.reposts} so far`} className={`${action} hover:text-[#00ba7c]! ${p.reposted ? "text-[#00ba7c]!" : ""}`}>
              <span className={`${dot} group-hover:bg-[#00ba7c]/10`}>
                <Repeat2 className="h-[18px] w-[18px]" />
              </span>
              {p.reposts || ""}
            </button>
            <button type="button" onClick={() => void flip("like")} aria-pressed={p.liked} aria-label={`Like, ${p.likes} so far`} className={`${action} hover:text-pink-500! ${p.liked ? "text-pink-500!" : ""}`}>
              <span className={`${dot} group-hover:bg-pink-500/10`}>
                <Heart className={`h-[18px] w-[18px] ${p.liked ? "fill-current" : ""}`} />
              </span>
              {p.likes || ""}
            </button>
            <button type="button" onClick={() => void share()} className={`${action} hover:text-sky-500!`} aria-label="Share link">
              <span className={`${dot} group-hover:bg-sky-500/10`}>
                <Share className="h-[18px] w-[18px]" />
              </span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
