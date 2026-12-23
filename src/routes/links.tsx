import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Eye, EyeOff, GripVertical, Link2, Loader2, Monitor, Pencil, Plus, Search, Share2, Smartphone, Trash2, Upload, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BioView, iconFor, initials } from "@/components/bio/BioView";
import {
  BACKGROUNDS, DEFAULT_LOOK, LINK_ICONS, NAME_FX, PARTICLES, cleanHandle, handleAvailable, handleProblem, loadMyBio, newId,
  linkHref, normalizeBio, saveMyBio, uploadBioMedia, type BioBlock, type BioData, type BioLook, type BioStats, type LinkIcon,
} from "@/lib/bio";
import { getSession, onAuthChange, type Session } from "@/lib/auth";
import { loadTrades, type Trade } from "@/lib/trades";
import { loadAccounts, type Account } from "@/lib/accounts";
import { useLang } from "@/lib/i18n";
import { platformFor, searchPlatforms, type Platform } from "@/lib/platforms";

export const Route = createFileRoute("/links")({
  head: () => ({ meta: [{ title: "Links — Realm" }, { name: "robots", content: "noindex" }] }),
  component: LinksPage,
});

const BG_LABEL: Record<(typeof BACKGROUNDS)[number], string> = { liquid: "Black liquid", midnight: "Midnight", aurora: "Aurora", ember: "Ember", paper: "Light", image: "Picture", video: "Video" };
const ACCENTS = ["#8b8cf8", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#c084fc", "#e5e7eb"];
type Draft = { handle: string; published: boolean; data: BioData };

const draftKey = (uid: string) => `ts:bio-draft:${uid}`;
/** The saved page as last seen on this device, so the editor opens at once and is refreshed behind. */
const cacheKey = (uid: string) => `ts:bio-cache:${uid}`;
function readCache(uid: string): { page: Draft; views: number } | null {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey(uid)) || "null");
    const d = c?.page;
    return d && typeof d.handle === "string" ? { page: { handle: d.handle, published: !!d.published, data: normalizeBio(d.data, false) }, views: Number(c.views) || 0 } : null;
  } catch { return null; }
}
function writeCache(uid: string, page: Draft | null, views: number) {
  try {
    if (page) localStorage.setItem(cacheKey(uid), JSON.stringify({ page, views }));
    else localStorage.removeItem(cacheKey(uid));
  } catch { /* storage full or blocked */ }
}

function readDraft(uid: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(uid)) || "null");
    return d && typeof d.handle === "string" ? { handle: d.handle, published: !!d.published, data: normalizeBio(d.data, false) } : null;
  } catch {
    return null;
  }
}

function freshDraft(s: Session): Draft {
  let handle = cleanHandle(s.email.split("@")[0] || "");
  if (handleProblem(handle)) handle = `trader-${s.userId.slice(0, 6)}`;
  return {
    handle,
    published: false,
    data: { name: s.fullName, bio: "Futures trader", avatar: "", tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", blocks: [], look: { ...DEFAULT_LOOK } },
  };
}

/** The same numbers the public page gets from the database, worked out here from this device's trades for the preview. */
function previewStats(blocks: BioBlock[], trades: Trade[]): Record<string, BioStats> {
  const out: Record<string, BioStats> = {};
  const today = new Date().toDateString();
  for (const b of blocks) {
    if (b.type !== "stats") continue;
    const list = trades
      .filter((t) => (b.accountId ? t.accountId === b.accountId : !t.copyOf))
      .sort((a, z) => new Date(a.datetime).getTime() - new Date(z.datetime).getTime());
    const wins = list.filter((t) => t.status === "Win").length;
    const decided = wins + list.filter((t) => t.status === "Loss").length;
    let run = 0;
    const totals = list.map((t) => (run += t.returned)).slice(-30);
    const lo = Math.min(...totals), hi = Math.max(...totals);
    out[b.id] = {
      trades: list.length,
      winRate: decided ? (wins / decided) * 100 : null,
      today: list.filter((t) => new Date(t.datetime).toDateString() === today).reduce((s, t) => s + t.returned, 0),
      curve: totals.length ? totals.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo))) : null,
    };
  }
  return out;
}

function LinksPage() {
  const [session, setSession] = useState<Session | null>(() => getSession());
  useEffect(() => onAuthChange(() => setSession(getSession())), []);
  if (!session) return null;
  return <Editor key={session.userId} session={session} />;
}

function Editor({ session }: { session: Session }) {
  const uid = session.userId;
  const [first] = useState(() => {
    const c = readCache(uid);
    if (!c) return null;
    const local = readDraft(uid);
    return { draft: local ? { ...local, published: c.page.published } : c.page, saved: JSON.stringify(c.page), views: c.views };
  });
  const [draft, setDraft] = useState<Draft | null>(first?.draft ?? null);
  const [saved, setSaved] = useState<string>(first?.saved ?? "");
  const [ready, setReady] = useState(true);
  const [views, setViews] = useState(first?.views ?? 0);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"content" | "look">("content");
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [full, setFull] = useState(false);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [nameCheck, setNameCheck] = useState<{ handle: string; free: boolean | null } | null>(null);
  const { t } = useLang();

  // ask the database, a moment after typing stops, whether this username already belongs to someone else
  const wanted = draft?.handle ?? "";
  useEffect(() => {
    if (!ready || handleProblem(wanted)) return;
    let live = true;
    const id = window.setTimeout(() => {
      void handleAvailable(wanted).then((free) => { if (live) setNameCheck({ handle: wanted, free }); });
    }, 350);
    return () => { live = false; window.clearTimeout(id); };
  }, [wanted, ready]);

  useEffect(() => {
    const sync = () => { setTrades(loadTrades()); setAccounts(loadAccounts()); };
    sync();
    window.addEventListener("ts-trades-change", sync);
    window.addEventListener("ts-accounts-change", sync);
    return () => { window.removeEventListener("ts-trades-change", sync); window.removeEventListener("ts-accounts-change", sync); };
  }, []);

  useEffect(() => {
    let live = true;
    void loadMyBio(uid).then(({ ready, row, error }) => {
      if (!live) return;
      setReady(ready);
      if (ready && error) toast.error("Couldn't load your saved page. Check your connection and reload.");
      const cloud = row ? { handle: row.handle, published: row.published, data: row.data } : null;
      // a failed read keeps what this device already shows
      if (error && first) return;
      setSaved(cloud ? JSON.stringify(cloud) : "");
      setViews(row?.views ?? 0);
      // unsaved edits from this device win over the saved copy; publishing state always comes from the server
      const local = readDraft(uid);
      const next = local ? { ...local, published: cloud?.published ?? false } : cloud ?? freshDraft(session);
      if (ready && !error) writeCache(uid, cloud, row?.views ?? 0);
      // anything typed while the answer was on its way stays
      setDraft((cur) => (cur && cur !== first?.draft ? { ...cur, published: cloud?.published ?? false } : next));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  const dirty = !!draft && JSON.stringify(draft) !== saved;

  useEffect(() => {
    if (!draft) return;
    try {
      if (dirty) localStorage.setItem(draftKey(uid), JSON.stringify(draft));
      else localStorage.removeItem(draftKey(uid));
    } catch { /* storage full or blocked */ }
  }, [draft, dirty, uid]);

  const stats = useMemo(() => previewStats(draft?.data.blocks ?? [], trades), [draft?.data.blocks, trades]);

  if (!draft) {
    return (
      <div className="late-in grid min-h-[60vh] place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const data = draft.data;
  const setData = (patch: Partial<BioData>) => setDraft((d) => (d ? { ...d, data: { ...d.data, ...patch } } : d));
  const setLook = (patch: Partial<BioLook>) => setDraft((d) => (d ? { ...d, data: { ...d.data, look: { ...d.data.look, ...patch } } } : d));
  const setBlocks = (fn: (b: BioBlock[]) => BioBlock[]) => setDraft((d) => (d ? { ...d, data: { ...d.data, blocks: fn(d.data.blocks) } } : d));

  const host = typeof window === "undefined" ? "tradesentinel.co" : window.location.host.replace(/^www\./, "");
  const origin = typeof window === "undefined" ? "https://tradesentinel.co" : window.location.origin;
  const link = `${origin}/@${draft.handle}`;
  const live = !!saved && (JSON.parse(saved) as Draft).published;
  const problem = handleProblem(draft.handle);
  const previewData = normalizeBio(data);
  const mine = !!saved && (JSON.parse(saved) as Draft).handle === draft.handle;
  const checked = nameCheck?.handle === draft.handle ? nameCheck : null;
  const taken = !problem && checked?.free === false;

  const save = async (published = draft.published) => {
    if (problem) { toast.error(problem); return; }
    if (taken) { toast.error(t("This username is taken")); return; }
    const page: Draft = {
      handle: draft.handle,
      published,
      data: { ...data, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" },
    };
    setBusy(true);
    try {
      await saveMyBio(uid, page);
      writeCache(uid, page, views);
      setSaved(JSON.stringify(page));
      setDraft(page);
      setReady(true);
      toast.success(published ? "Saved — your page is live" : "Saved as a draft");
    } catch (e) {
      // someone else can take the name between the check and the save; the database refuses the duplicate
      const message = e instanceof Error ? e.message : "Couldn't save";
      if (message === "That username is already taken") {
        setNameCheck({ handle: page.handle, free: false });
        toast.error(t("This username is taken"));
      } else toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(live ? "Link copied" : "Link copied — publish the page so others can open it");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };
  const share = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: data.name, url: link }); } catch { /* closed */ }
  };

  const upload = async (file: File | undefined, kind: "avatar" | "image" | "video" | "music", done: (url: string) => void) => {
    if (!file) return;
    setBusy(true);
    try {
      done(await uploadBioMedia(uid, file, kind));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[77.5rem] px-4 py-5 sm:px-6">
      <header className="mb-4">
        <h1 className="text-2xl font-bold tracking-tight">Links</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Your trading bio &amp; public page · Free on all plans</p>
      </header>

      {!ready && (
        <Card className="mb-4 border-amber-500/40 p-4 text-sm">
          Publishing isn't set up yet: the database part of this feature has not been switched on. You can build the page now; it is kept on this device.
        </Card>
      )}

      <Card className="mb-4 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1 basis-80">
          <p className="text-sm text-muted-foreground">Your public bio page</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            {/* the hidden twin sizes the field to the username, so the "Live" pill sits right after it */}
            <label className="flex min-w-0 max-w-full items-baseline text-xl font-bold tracking-tight sm:text-3xl" title="Click the username to change it">
              <span className="shrink-0">{host}/@</span>
              <span className="relative inline-block min-w-[3ch] overflow-hidden">
                <span aria-hidden className="invisible whitespace-pre pr-1">{draft.handle || " "}</span>
                <input
                  value={draft.handle}
                  onChange={(e) => setDraft({ ...draft, handle: cleanHandle(e.target.value) })}
                  aria-label="Username"
                  aria-invalid={!!problem || taken}
                  size={1}
                  spellCheck={false}
                  autoCapitalize="none"
                  className={`absolute inset-0 w-full border-0 border-b-2 border-dashed bg-transparent p-0 font-bold outline-none ${problem || taken ? "border-destructive" : "border-border focus:border-foreground"}`}
                />
              </span>
            </label>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${live ? "border-emerald-500/40" : "border-border"}`}>
              <i className={`h-1.5 w-1.5 rounded-full ${live ? "bg-emerald-500" : "bg-muted-foreground/50"}`} />
              {live ? "Live" : "Draft"}
            </span>
          </div>
          <p role="status" className="mt-1 text-xs font-semibold empty:hidden">
            {problem ? <span className="text-destructive">{problem}</span>
              : taken ? <span className="text-destructive">✕ {t("This username is taken")}</span>
              : mine || !ready ? null
              : !checked ? <span className="text-muted-foreground">{t("Checking…")}</span>
              : checked.free ? <span className="text-emerald-600">✓ {t("Username is available")}</span>
              : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copy}><Copy className="mr-1.5 h-4 w-4" />Copy link</Button>
          <Button variant="outline" size="sm" onClick={share}><Share2 className="mr-1.5 h-4 w-4" />Share</Button>
          <Button variant="outline" size="sm" onClick={() => setFull(true)}><ExternalLink className="mr-1.5 h-4 w-4" />Full preview</Button>
          <Button size="sm" disabled={busy || !dirty || taken} onClick={() => save()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}
            {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Page Content</h2>
            <Segment value={tab} onChange={setTab} options={[["content", "Content"], ["look", "Appearance"]]} />
          </div>

          {tab === "content" ? (
            <Content data={data} accounts={accounts} busy={busy} setData={setData} setBlocks={setBlocks} upload={upload} />
          ) : (
            <Appearance look={data.look} busy={busy} setLook={setLook} upload={upload} />
          )}
        </Card>

        <Card className="p-4 sm:p-5 lg:sticky lg:top-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">Live Preview</h2>
            <Segment value={device} onChange={setDevice} options={[["desktop", <><Monitor className="mr-1 inline h-3.5 w-3.5" />Desktop</>], ["phone", <><Smartphone className="mr-1 inline h-3.5 w-3.5" />Phone</>]]} />
          </div>
          <div className={`mx-auto overflow-hidden border border-border shadow-xl ${device === "phone" ? "max-w-[19.375rem] rounded-[1.875rem]" : "w-full rounded-xl"}`}>
            <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2">
              <span className="flex gap-1.5">{["#ff5f57", "#febc2e", "#28c840"].map((c) => <i key={c} className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />)}</span>
              <span className="min-w-0 flex-1 truncate rounded-full bg-background px-3 py-0.5 text-center text-[0.6875rem] text-muted-foreground">{host}/@{draft.handle}</span>
            </div>
            <Screen {...(device === "phone" ? { w: 390, h: 780 } : { w: 1280, h: 720 })}>
              <BioView data={previewData} handle={draft.handle} stats={stats} views={views} mode="preview" />
            </Screen>
          </div>
        </Card>
      </div>

      <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 p-3 px-4 text-sm">
        <label className="flex cursor-pointer items-center gap-2.5 font-semibold">
          <Switch checked={live} disabled={busy} onCheckedChange={(v) => save(v)} />
          {live ? "Live page" : "Draft"}
          <span className="font-normal text-muted-foreground">{live ? "Anyone with the link can see it" : "Only you can see it"}</span>
        </label>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Eye className="h-4 w-4" />{views.toLocaleString("en-US")} views</span>
      </Card>

      {full && createPortal(
        <div className="fixed inset-0 z-[10000]">
          <BioView data={previewData} handle={draft.handle} stats={stats} views={views} mode="page" />
          <button type="button" onClick={() => setFull(false)} aria-label="Close preview" className="fixed right-4 top-4 z-[10001] grid h-10 w-10 place-items-center rounded-full border border-border bg-background text-foreground shadow-lg">
            <X className="h-5 w-5" />
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** A real screen drawn to scale: laid out at w×h (what a visitor's PC or phone shows), then shrunk to fit the column.
 *  The app's sizes are rem and follow the window, so the screen is measured in the same unit to keep its proportions. */
function Screen({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fitted, setFitted] = useState({ unit: 1, scale: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const unit = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;
      setFitted({ unit, scale: el.clientWidth / (w * unit) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={ref} className="relative w-full overflow-hidden" style={{ aspectRatio: `${w} / ${h}` }}>
      <div className="absolute left-0 top-0" style={{ width: w * fitted.unit, height: h * fitted.unit, transform: `scale(${fitted.scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}

function Avatar({ data, className }: { data: BioData; className: string }) {
  return data.avatar ? (
    <img src={data.avatar} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-full bg-muted text-sm font-bold`}>{initials(data.name)}</span>
  );
}

function Segment<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, ReactNode][] }) {
  return (
    <div className="flex rounded-full border border-border bg-muted p-0.5 text-xs font-semibold">
      {options.map(([v, label]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`whitespace-nowrap rounded-full px-3 py-1.5 transition ${value === v ? "bg-background shadow" : "opacity-60"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function FileButton({ accept, busy, onFile, children }: { accept: string; busy: boolean; onFile: (f: File | undefined) => void; children: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>
        <Upload className="mr-1.5 h-4 w-4" />{children}
      </Button>
    </>
  );
}

const Label = ({ children }: { children: ReactNode }) => <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{children}</p>;

type Upload = (file: File | undefined, kind: "avatar" | "image" | "video" | "music", done: (url: string) => void) => void;

function Content({ data, accounts, busy, setData, setBlocks, upload }: {
  data: BioData; accounts: Account[]; busy: boolean;
  setData: (p: Partial<BioData>) => void; setBlocks: (fn: (b: BioBlock[]) => BioBlock[]) => void; upload: Upload;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const drag = useRef<number | null>(null);

  const patch = (id: string, p: Partial<Record<string, unknown>>) => setBlocks((list) => list.map((b) => (b.id === id ? ({ ...b, ...p } as BioBlock) : b)));
  const move = (from: number, to: number) =>
    setBlocks((list) => {
      if (to < 0 || to >= list.length || from === to) return list;
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  const add = (b: BioBlock) => { setBlocks((list) => [...list, b]); setOpen(b.id); setAdding(false); };
  const { t } = useLang();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Avatar data={data} className="h-16 w-16" />
        <div>
          <Label>Profile</Label>
          <div className="flex flex-wrap gap-2">
            <FileButton accept="image/png,image/jpeg,image/webp,image/gif" busy={busy} onFile={(f) => upload(f, "avatar", (url) => setData({ avatar: url }))}>Upload photo</FileButton>
            {data.avatar && <Button type="button" variant="ghost" size="sm" onClick={() => setData({ avatar: "" })}>Remove</Button>}
          </div>
        </div>
      </div>
      <div>
        <Label>Name</Label>
        <Input value={data.name} maxLength={60} onChange={(e) => setData({ name: e.target.value })} />
      </div>
      <div>
        <Label>Bio</Label>
        <Input value={data.bio} maxLength={180} onChange={(e) => setData({ bio: e.target.value })} placeholder="Futures trader · NQ & ES" />
      </div>

      <div>
        <Label>Links &amp; Blocks</Label>
        <div className="space-y-2">
          {data.blocks.map((b, i) => {
            const Icon = b.type === "link" ? iconFor(b.icon, b.url) : null;
            const isOpen = open === b.id;
            return (
              <div
                key={b.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (drag.current !== null) move(drag.current, i); drag.current = null; }}
                className={`rounded-xl border border-border ${b.hidden ? "opacity-55" : ""}`}
              >
                <div className="flex items-center gap-2 px-2.5 py-2">
                  <span draggable onDragStart={(e) => { drag.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", b.id); }} className="cursor-grab text-muted-foreground" aria-hidden>
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-muted text-xs font-bold">
                    {Icon ? <Icon className="h-4 w-4" /> : b.type === "stats" ? "%" : "T"}
                  </span>
                  <button type="button" onClick={() => setOpen(isOpen ? null : b.id)} className="min-w-0 flex-1 truncate text-left text-sm font-semibold">
                    {b.title || (b.type === "link" ? "New link" : b.type === "stats" ? "Trading stats" : "Heading")}
                    {b.type === "link" && b.url && !linkHref(b.url, b.icon) && <span className="ml-2 text-xs font-normal text-destructive">check the address</span>}
                  </button>
                  <button type="button" aria-label="Edit" onClick={() => setOpen(isOpen ? null : b.id)} className="rounded-md p-1.5 hover:bg-muted"><Pencil className="h-4 w-4" /></button>
                </div>

                {isOpen && (
                  <div className="space-y-3 border-t border-border p-3">
                    <Input value={b.title} maxLength={80} placeholder="Title" onChange={(e) => patch(b.id, { title: e.target.value })} />
                    {b.type === "link" && (
                      <>
                        <Input value={b.url} maxLength={500} placeholder={platformFor(b.icon)?.base ? t("Your username or the full address") : "https://…"} inputMode="url" autoCapitalize="none" onChange={(e) => patch(b.id, { url: e.target.value })} />
                        <div className="flex flex-wrap items-center gap-2">
                          <Segment value={b.display} onChange={(v) => patch(b.id, { display: v })} options={[["button", "Button"], ["icon", "Icon only"]]} />
                          {!platformFor(b.icon) && (
                            <div className="flex flex-wrap gap-1">
                              {LINK_ICONS.map((k) => {
                                const I = k === "auto" ? null : iconFor(k, "");
                                return (
                                  <button key={k} type="button" aria-label={`Icon: ${k}`} aria-pressed={b.icon === k} onClick={() => patch(b.id, { icon: k })} className={`grid h-8 min-w-8 place-items-center rounded-lg border px-1.5 text-[0.6875rem] font-semibold ${b.icon === k ? "border-foreground bg-muted" : "border-border"}`}>
                                    {I ? <I className="h-4 w-4" /> : "Auto"}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    {b.type === "stats" && (
                      <>
                        <select value={b.accountId ?? ""} onChange={(e) => patch(b.id, { accountId: e.target.value || null })} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
                          <option value="">All accounts (copied trades counted once)</option>
                          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                          {([["winRate", "Win rate"], ["today", "Today's P&L"], ["chart", "Chart (shape only)"]] as const).map(([k, label]) => (
                            <label key={k} className="flex cursor-pointer items-center gap-2"><Switch checked={b[k]} onCheckedChange={(v) => patch(b.id, { [k]: v })} />{label}</label>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">Anyone who opens your page will see the numbers you switch on here. They come from your journal.</p>
                      </>
                    )}
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="ghost" size="sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp className="h-4 w-4" /></Button>
                      <Button type="button" variant="ghost" size="sm" aria-label="Move down" disabled={i === data.blocks.length - 1} onClick={() => move(i, i + 1)}><ArrowDown className="h-4 w-4" /></Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => patch(b.id, { hidden: !b.hidden })}>
                        {b.hidden ? <><Eye className="mr-1.5 h-4 w-4" />Show</> : <><EyeOff className="mr-1.5 h-4 w-4" />Hide</>}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setBlocks((list) => list.filter((x) => x.id !== b.id))}>
                        <Trash2 className="mr-1.5 h-4 w-4" />Delete
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {adding ? (
          <AddPicker
            onPlatform={(p) => add({ id: newId(), type: "link", title: p.name, url: "", icon: p.key as LinkIcon, display: "icon", hidden: false })}
            onCustom={() => add({ id: newId(), type: "link", title: "", url: "", icon: "auto", display: "button", hidden: false })}
            onStats={() => add({ id: newId(), type: "stats", title: accounts[0]?.name ? `${accounts[0].name} Stats` : "My trading stats", accountId: accounts[0]?.id ?? null, winRate: true, today: true, chart: true, hidden: false })}
            onHeading={() => add({ id: newId(), type: "text", title: "", hidden: false })}
            onClose={() => setAdding(false)}
          />
        ) : (
          <button type="button" disabled={data.blocks.length >= 40} onClick={() => setAdding(true)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-3 text-sm font-semibold hover:bg-muted">
            <Plus className="h-4 w-4" />{t("Add link")}
          </button>
        )}
      </div>
    </div>
  );
}

/** "Add link": search every platform, each with its logo; the other block types sit above the list. */
function AddPicker({ onPlatform, onCustom, onStats, onHeading, onClose }: {
  onPlatform: (p: Platform) => void; onCustom: () => void; onStats: () => void; onHeading: () => void; onClose: () => void;
}) {
  const { t } = useLang();
  const [query, setQuery] = useState("");
  const found = searchPlatforms(query);
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-dashed border-border p-3" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && query.trim() && found[0]) { e.preventDefault(); onPlatform(found[0]); } }}
            placeholder={t("Search platforms…")}
            aria-label={t("Search platforms…")}
            className="pl-9"
          />
        </div>
        <Button type="button" variant="ghost" size="sm" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCustom}><Link2 className="mr-1.5 h-4 w-4" />{t("Custom link")}</Button>
        <Button type="button" variant="outline" size="sm" onClick={onStats}>% Trading stats</Button>
        <Button type="button" variant="outline" size="sm" onClick={onHeading}>Heading</Button>
      </div>
      <div className="grid max-h-[18rem] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        {found.map((p) => {
          const Logo = iconFor(p.key as LinkIcon, "");
          return (
            <button key={p.key} type="button" onClick={() => onPlatform(p)} className="flex min-w-0 items-center gap-2.5 rounded-lg bg-muted px-3 py-2.5 text-left text-sm hover:ring-1 hover:ring-foreground/30">
              <Logo className="h-5 w-5 shrink-0 rounded-[0.25rem] object-contain" />
              <span className="truncate">{p.name}</span>
            </button>
          );
        })}
      </div>
      {!found.length && <p className="text-sm text-muted-foreground">{t("Not in the list? Add it as a custom link.")}</p>}
    </div>
  );
}

function Appearance({ look, busy, setLook, upload }: { look: BioLook; busy: boolean; setLook: (p: Partial<BioLook>) => void; upload: Upload }) {
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-semibold capitalize ${on ? "border-foreground bg-muted" : "border-border"}`;
  const range = (label: string, k: "dim" | "glass" | "blur" | "radius", max: number) => (
    <label className="block">
      <span className="flex justify-between text-xs font-semibold text-muted-foreground"><span>{label}</span><span>{look[k]}</span></span>
      <input type="range" min={0} max={max} value={look[k]} onChange={(e) => setLook({ [k]: Number(e.target.value) })} className="mt-1 w-full accent-current" />
    </label>
  );
  const toggle = (label: string, k: "typewriter" | "tilt" | "trail" | "enter" | "showViews" | "atTitle") => (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">{label}<Switch checked={look[k]} onCheckedChange={(v) => setLook({ [k]: v })} /></label>
  );

  return (
    <div className="space-y-5">
      <div>
        <Label>Background</Label>
        <div className="flex flex-wrap gap-2">
          {BACKGROUNDS.map((b) => <button key={b} type="button" aria-pressed={look.bg === b} className={chip(look.bg === b)} onClick={() => setLook({ bg: b, ...(look.bg !== b && (b === "image" || b === "video") ? { bgUrl: "" } : {}) })}>{BG_LABEL[b]}</button>)}
        </div>
        {(look.bg === "image" || look.bg === "video") && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Input className="min-w-0 flex-1 basis-52" value={look.bgUrl} placeholder={look.bg === "video" ? "Link to an .mp4 or .webm video" : "Link to a picture"} onChange={(e) => setLook({ bgUrl: e.target.value })} />
            <FileButton accept={look.bg === "video" ? "video/mp4,video/webm" : "image/png,image/jpeg,image/webp,image/gif"} busy={busy} onFile={(f) => upload(f, look.bg === "video" ? "video" : "image", (url) => setLook({ bgUrl: url }))}>Upload</FileButton>
          </div>
        )}
      </div>
      <div>
        <Label>Accent colour</Label>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENTS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={look.accent === c} onClick={() => setLook({ accent: c })} className={`h-7 w-7 rounded-full border-2 ${look.accent === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />)}
          <input type="color" value={look.accent} onChange={(e) => setLook({ accent: e.target.value })} aria-label="Custom colour" className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {range("Darken background", "dim", 80)}
        {range("Card opacity", "glass", 100)}
        {range("Card blur", "blur", 40)}
        {range("Corner rounding", "radius", 40)}
      </div>
      <div>
        <Label>Particles</Label>
        <div className="flex flex-wrap gap-2">{PARTICLES.map((p) => <button key={p} type="button" className={chip(look.particles === p)} onClick={() => setLook({ particles: p })}>{p}</button>)}</div>
      </div>
      <div>
        <Label>Name effect</Label>
        <div className="flex flex-wrap gap-2">{NAME_FX.map((p) => <button key={p} type="button" className={chip(look.nameFx === p)} onClick={() => setLook({ nameFx: p })}>{p}</button>)}</div>
      </div>
      <div className="space-y-3">
        {toggle("Show @username as the title", "atTitle")}
        {toggle("Typewriter bio", "typewriter")}
        {toggle("3D tilt on hover", "tilt")}
        {toggle("Sparkle cursor trail", "trail")}
        {toggle("Show view counter", "showViews")}
        {toggle("\"Click to enter\" screen", "enter")}
        {look.enter && <Input value={look.enterText} maxLength={40} onChange={(e) => setLook({ enterText: e.target.value })} />}
      </div>
      <div>
        <Label>Background music</Label>
        <div className="flex flex-wrap gap-2">
          <Input className="min-w-0 flex-1 basis-52" value={look.music} placeholder="Link to an .mp3 file" onChange={(e) => setLook({ music: e.target.value })} />
          <FileButton accept="audio/mpeg,audio/mp4,audio/ogg,audio/wav" busy={busy} onFile={(f) => upload(f, "music", (url) => setLook({ music: url }))}>Upload</FileButton>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Browsers only start music after a click, so turn on the enter screen to have it play on arrival. Upload only music you're allowed to use.</p>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={() => setLook({ ...DEFAULT_LOOK })}>Reset appearance</Button>
    </div>
  );
}
