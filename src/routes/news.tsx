import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Newspaper, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { LEAD_OPTIONS, NOTIFY_ICON, refreshBreaking, refreshNews, useBreaking, useNewsFeed, useNewsPrefs } from "@/lib/news-store";
import type { NewsEvent, NewsImpact } from "@/lib/news.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/news")({
  head: () => ({
    meta: [
      { title: "News — Trade Sentinel" },
      { name: "description", content: "USD economic events with impact levels and instant alerts." },
    ],
  }),
  component: NewsPage,
});

const IMPACT: Record<NewsImpact, { label: string; dot: string; chip: string; bar: string; glow: string }> = {
  High: { label: "High", dot: "bg-[#ff5a5f]", chip: "border-[#ff5a5f]/40 text-[#ff8a8e]", bar: "bg-[#ff5a5f]", glow: "rgba(255,90,95,0.16)" },
  Medium: { label: "Medium", dot: "bg-[#ffb020]", chip: "border-[#ffb020]/40 text-[#ffc965]", bar: "bg-[#ffb020]", glow: "rgba(255,176,32,0.14)" },
  Low: { label: "Low", dot: "bg-[#c9c24a]", chip: "border-[#c9c24a]/35 text-[#d8d27a]", bar: "bg-[#c9c24a]/70", glow: "rgba(201,194,74,0.10)" },
};

const pad = (n: number) => String(n).padStart(2, "0");
function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (d > 0 ? `${d}d ` : "") + `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
}
const dayKey = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
function dayLabel(ts: number) {
  const now = new Date();
  const d = new Date(ts);
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
  const base = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
  return diff === 0 ? `Today · ${base}` : diff === 1 ? `Tomorrow · ${base}` : base;
}
const timeStr = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function NewsPage() {
  const { events, status, fetchedAt } = useNewsFeed();
  const { prefs, update } = useNewsPrefs();
  const now = useNow();
  const bk = useBreaking();
  const [tab, setTab] = useState<"calendar" | "breaking">("calendar");
  const [hotOnly, setHotOnly] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const inApp = typeof window !== "undefined" && !!(window as unknown as { tsDesktop?: { isDesktop?: boolean } }).tsDesktop?.isDesktop;

  useEffect(() => {
    void refreshNews();
    const id = window.setInterval(() => void refreshNews(), 60_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    void refreshBreaking();
    const id = window.setInterval(() => void refreshBreaking(), 25_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);

  const visible = useMemo(() => events.filter((e) => prefs.impacts[e.impact]), [events, prefs.impacts]);
  const next = useMemo(() => visible.find((e) => e.ts > now) ?? null, [visible, now]);
  const groups = useMemo(() => {
    const m = new Map<string, { ts: number; items: NewsEvent[] }>();
    for (const e of visible) {
      const k = dayKey(e.ts);
      if (!m.has(k)) m.set(k, { ts: e.ts, items: [] });
      m.get(k)!.items.push(e);
    }
    return [...m.values()];
  }, [visible]);

  const toggleNotify = async (on: boolean) => {
    if (!on) return update({ notify: false });
    if (typeof Notification === "undefined") {
      toast.error("This browser doesn't support notifications.");
      return;
    }
    let p = Notification.permission;
    if (p === "default") p = await Notification.requestPermission();
    setPerm(p);
    if (p !== "granted") {
      toast.error("Notifications are blocked. Allow them in your browser/site settings, then try again.");
      return;
    }
    update({ notify: true });
    try {
      new Notification("Alerts are on", { body: "You'll be notified before the USD events you selected.", icon: NOTIFY_ICON, badge: NOTIFY_ICON });
    } catch {
      /* ignore */
    }
  };

  const toggleLead = (lead: number) => {
    const has = prefs.leads.includes(lead);
    const leads = has ? prefs.leads.filter((l) => l !== lead) : [...prefs.leads, lead];
    update({ leads: leads.sort((a, b) => b - a) });
  };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="relative mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.09] to-white/[0.02] shadow-[0_8px_30px_-12px_rgba(255,255,255,0.25)]">
            <Newspaper className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Economic News</h1>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">USD events · times in {tz.replace("_", " ")}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshNews().then(() => toast.success("Updated"))}
          className="inline-flex h-9 items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-4 text-[12.5px] font-medium transition-colors hover:bg-white/[0.09]"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", status === "loading" && "animate-spin")} /> Refresh
        </button>
      </div>

      <div className="mb-4 inline-flex rounded-full border border-white/10 bg-white/[0.03] p-1 shadow-inner">
        {([["calendar", "Calendar"], ["breaking", "Breaking"]] as const).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-pressed={tab === k}
            className={cn("h-7 rounded-full px-4 text-[12px] font-medium transition-colors", tab === k ? "bg-white/[0.14] text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "breaking" && (
        <BreakingPanel
          items={bk.items}
          status={bk.status}
          sources={bk.sources}
          hotOnly={hotOnly}
          setHotOnly={setHotOnly}
          alertsOn={prefs.breaking && prefs.notify}
          setAlertsOn={(v) => {
            update({ breaking: v });
            if (v && !prefs.notify) void toggleNotify(true);
          }}
          now={now}
        />
      )}

      {tab === "calendar" && (<>
      {/* Next event */}
      <Card className="dashboard-widget relative mb-3 overflow-hidden p-5">
        {next && (
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl"
            style={{ background: `radial-gradient(closest-side, ${IMPACT[next.impact].glow}, transparent)` }}
          />
        )}
        {next ? (
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                <span className={cn("h-2 w-2 rounded-full", IMPACT[next.impact].dot)} /> Next · {next.impact} impact
              </div>
              <div className="mt-2 text-[1.2rem] font-semibold leading-tight tracking-tight sm:text-[1.35rem]">{next.title}</div>
              <div className="mt-1.5 text-[12.5px] text-muted-foreground">
                {dayLabel(next.ts)} · {timeStr(next.ts)}
                {next.forecast && <> · Forecast <span className="metric-num text-foreground">{next.forecast}</span></>}
                {next.previous && <> · Previous <span className="metric-num text-foreground">{next.previous}</span></>}
              </div>
            </div>
            <div className="metric-num relative rounded-2xl border border-white/10 bg-black/25 px-4 py-2.5 text-[1.7rem] font-semibold leading-none tracking-tight tabular-nums sm:text-[2.1rem]">{countdown(next.ts - now)}</div>
          </div>
        ) : (
          <div className="text-[13px] text-muted-foreground">
            {status === "loading" || status === "idle" ? "Loading events…" : status === "error" ? "Couldn't load the calendar. Try Refresh in a moment." : "No upcoming events for the impact levels you selected."}
          </div>
        )}
      </Card>

      {/* Filters + alerts */}
      <Card className="dashboard-widget mb-5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Show</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["High", "Medium", "Low"] as NewsImpact[]).map((k) => {
                const on = prefs.impacts[k];
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => update({ impacts: { ...prefs.impacts, [k]: !on } })}
                    className={cn(
                      "inline-flex h-8 items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-medium transition-colors",
                      on ? cn("bg-white/[0.07]", IMPACT[k].chip) : "border-white/10 text-muted-foreground hover:border-white/25",
                    )}
                  >
                    <span className={cn("h-2 w-2 rounded-full", on ? IMPACT[k].dot : "bg-white/25")} />
                    {IMPACT[k].label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {prefs.notify ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4 text-muted-foreground" />}
            <div>
              <div className="text-[13px] font-semibold">Alerts</div>
              <div className="text-[11.5px] text-muted-foreground">
                {perm === "denied" ? "Blocked in browser settings" : inApp ? "Desktop notifications" : "While Trade Sentinel is open"}
              </div>
            </div>
            <Switch checked={prefs.notify} onCheckedChange={(v) => void toggleNotify(v)} aria-label="Alerts" />
          </div>
        </div>
        {prefs.notify && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-4">
            <span className="mr-1 text-[11.5px] text-muted-foreground">Notify me</span>
            {LEAD_OPTIONS.map((l) => {
              const on = prefs.leads.includes(l);
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleLead(l)}
                  className={cn(
                    "h-7 rounded-full border px-3 text-[12px] transition-colors",
                    on ? "border-white/40 bg-white/[0.09] text-foreground" : "border-white/10 text-muted-foreground hover:border-white/25",
                  )}
                >
                  {l === 0 ? "At release" : `${l} min before`}
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Events */}
      {groups.length === 0 ? (
        <Card className="dashboard-widget p-8 text-center text-[13px] text-muted-foreground">
          {status === "error" ? "Couldn't load the calendar." : status === "ready" ? "No events for the selected impact levels this week." : "Loading…"}
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.ts}>
              <h2 className="mb-2 flex items-center gap-3 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <span>{dayLabel(g.ts)}</span>
                <span className="h-px flex-1 bg-gradient-to-r from-white/12 to-transparent" />
              </h2>
              <Card className="dashboard-widget divide-y divide-white/[0.06] overflow-hidden p-0">
                {g.items.map((e) => {
                  const past = e.ts <= now;
                  const isNext = next?.id === e.id;
                  return (
                    <div
                      key={e.id}
                      className={cn(
                        "relative grid grid-cols-[52px_1fr] items-center gap-x-3 gap-y-1 py-2.5 pl-4 pr-3 transition-colors hover:bg-white/[0.025] sm:grid-cols-[56px_1fr_auto]",
                        past && "opacity-45",
                        isNext && "bg-white/[0.04]",
                      )}
                    >
                      <span className={cn("absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full", IMPACT[e.impact].bar)} />
                      <div className="metric-num text-[13.5px] font-semibold tabular-nums">{timeStr(e.ts)}</div>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", IMPACT[e.impact].dot)} title={`${e.impact} impact`} />
                        <span className="truncate text-[13.5px] font-medium">{e.title}</span>
                        {isNext && <span className="shrink-0 rounded-full border border-white/20 px-2 py-0.5 text-[10px] uppercase tracking-wider">Next</span>}
                      </div>
                      <div className="col-start-2 flex gap-5 text-[12px] sm:col-start-3">
                        <Fig label="Actual" v={e.actual} strong />
                        <Fig label="Forecast" v={e.forecast} />
                        <Fig label="Previous" v={e.previous} />
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
      )}

      </>)}

      <p className="mt-6 px-1 text-[11.5px] leading-relaxed text-muted-foreground">
        Calendar data comes from a free public feed{fetchedAt ? ` (updated ${timeStr(fetchedAt)})` : ""}. Release times and forecasts are reliable; the released figure may not appear here,
        so keep your broker or news squawk open for the exact number.
      </p>
    </div>
  );
}

function Fig({ label, v, strong }: { label: string; v: string; strong?: boolean }) {
  return (
    <div className="min-w-[54px] text-right sm:text-left">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("metric-num mt-0.5 tabular-nums", strong ? "font-semibold" : "text-foreground/80")}>{v || "—"}</div>
    </div>
  );
}

function ago(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

function BreakingPanel({
  items, status, sources, hotOnly, setHotOnly, alertsOn, setAlertsOn, now,
}: {
  items: import("@/lib/news.functions").BreakingItem[];
  status: string;
  sources: string[];
  hotOnly: boolean;
  setHotOnly: (v: boolean) => void;
  alertsOn: boolean;
  setAlertsOn: (v: boolean) => void;
  now: number;
}) {
  const list = hotOnly ? items.filter((i) => i.hot) : items;
  return (
    <div>
      <Card className="dashboard-widget mb-5 overflow-hidden p-0">
        <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ff5a5f] opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#ff5a5f]" />
          </span>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold leading-tight">Live headlines</div>
            <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
              {sources.length ? sources.join(" · ") : "Fed · BLS"} · updates every few seconds
            </div>
          </div>
        </div>
        <ToggleRow title="Market-moving only" desc="Hide routine items — keep Fed, rates, inflation, jobs, tariffs, geopolitics" checked={hotOnly} onChange={setHotOnly} />
        <ToggleRow title="Alert me" desc="Notification the moment a market-moving headline appears" checked={alertsOn} onChange={setAlertsOn} last />
      </Card>

      {list.length === 0 ? (
        <Card className="dashboard-widget p-8 text-center text-[13px] text-muted-foreground">
          {status === "error" ? "Couldn't load headlines. They'll retry automatically." : status === "ready" ? "Nothing new right now." : "Loading…"}
        </Card>
      ) : (
        <Card className="dashboard-widget divide-y divide-white/[0.06] overflow-hidden p-0">
          {list.map((i) => {
            const fresh = now - i.ts < 10 * 60_000;
            const body = (
              <div className="flex items-start gap-3 px-4 py-3.5">
                <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", i.hot ? "bg-[#ffb020]" : "bg-white/25")} />
                <div className="min-w-0 flex-1">
                  <div className={cn("text-[14px] leading-snug", i.hot ? "font-medium" : "text-foreground/80")}>{i.title}</div>
                  <div className="mt-1 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                    <span>{i.source}</span>
                    <span>·</span>
                    <span className={cn(fresh && "text-foreground")}>{ago(now - i.ts)}</span>
                    {fresh && <span className="rounded-full border border-white/20 px-1.5 py-px text-[9.5px] uppercase tracking-wider text-foreground">New</span>}
                  </div>
                </div>
              </div>
            );
            return i.url ? (
              <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer" className="block transition-colors hover:bg-white/[0.035]">{body}</a>
            ) : (
              <div key={i.id}>{body}</div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

function ToggleRow({ title, desc, checked, onChange, last }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  // Not a <label>: a label around a button re-fires its click and cancels the toggle.
  return (
    <div className={cn("flex items-center justify-between gap-4 px-5 py-3.5", !last && "border-b border-white/[0.05]")}>
      <button type="button" onClick={() => onChange(!checked)} className="min-w-0 flex-1 text-left">
        <div className="text-[13.5px] font-medium">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{desc}</div>
      </button>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}
