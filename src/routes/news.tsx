import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Activity, ArrowUpRight, Bell, BellOff, RefreshCw } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { FuturesRail, MacroRail, MarketStrip, StocksRail, MarketStyles, SessionsRail, WeekLoad } from "@/components/news/MarketRails";
import { ImpactPanel, loadImpact } from "@/components/news/ImpactPanel";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { familyFor } from "@/lib/news-impact";
import { LEAD_OPTIONS, NOTIFY_ICON, refreshBreaking, refreshMarkets, refreshNews, useBreaking, useNewsFeed, useNewsPrefs } from "@/lib/news-store";
import type { BreakingItem, NewsEvent, NewsImpact } from "@/lib/news.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/news")({
  head: () => ({
    meta: [
      { title: "News — Realm" },
      { name: "description", content: "USD economic events with impact levels and instant alerts." },
    ],
  }),
  component: NewsPage,
});

/** Impact is shown with bars (1–3) AND a colour from the user's theme, so it never depends on colour alone. */
const IMPACT: Record<NewsImpact, { label: string; level: 1 | 2 | 3; cls: string }> = {
  High: { label: "High", level: 3, cls: "nws-hi" },
  Medium: { label: "Medium", level: 2, cls: "nws-med" },
  Low: { label: "Low", level: 1, cls: "nws-low" },
};

const pad = (n: number) => String(n).padStart(2, "0");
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

/** "1.2%", "-0.3K", "$4.5B" → number (null when it isn't a plain figure). */
function figure(s: string): number | null {
  const m = /^[^\d-]*(-?\d[\d,]*\.?\d*)\s*([KMBT%]?)/i.exec(s.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const k = ({ K: 1e3, M: 1e6, B: 1e9, T: 1e12 } as Record<string, number>)[m[2].toUpperCase()] ?? 1;
  return n * k;
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function Bars({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className="nws-bars" aria-hidden>
      <i data-on={level >= 1 ? "1" : undefined} />
      <i data-on={level >= 2 ? "1" : undefined} />
      <i data-on={level >= 3 ? "1" : undefined} />
    </span>
  );
}

/** Ticks every second on its own so the rest of the page does not re-render each time. */
function Countdown({ to }: { to: number }) {
  const now = useNow(1000);
  const sec = Math.max(0, Math.floor((to - now) / 1000));
  const d = Math.floor(sec / 86400);
  const parts: [string, string][] = [
    ...(d > 0 ? ([[String(d), "days"]] as [string, string][]) : []),
    [pad(Math.floor((sec % 86400) / 3600)), "hrs"],
    [pad(Math.floor((sec % 3600) / 60)), "min"],
    [pad(sec % 60), "sec"],
  ];
  return (
    <div className="nws-cd" role="timer" aria-label="Time until the next release">
      {parts.map(([v, l], i) => (
        <Fragment key={l}>
          {i > 0 && <i className="nws-cd-sep" aria-hidden>:</i>}
          <div className="nws-cd-cell">
            <b className="metric-num">{v}</b>
            <span>{l}</span>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

function NewsPage() {
  const { events, status } = useNewsFeed();
  const { prefs, update } = useNewsPrefs();
  const now = useNow(5000);
  const bk = useBreaking();
  const [tab, setTab] = useState<"calendar" | "breaking">("calendar");
  const [showPast, setShowPast] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [impOpen, setImpOpen] = useState<string | null>(null);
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
    void refreshMarkets();
    const id = window.setInterval(() => { if (!document.hidden) void refreshMarkets(); }, 30_000);
    const vis = () => { if (!document.hidden) void refreshMarkets(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []);
  useEffect(() => {
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);

  const visible = useMemo(() => events.filter((e) => e.holiday || prefs.impacts[e.impact]), [events, prefs.impacts]);

  // Warm the "Impact" history for the next few releases, one at a time and quietly: when it is opened the numbers are already here.
  useEffect(() => {
    if (!events.length) return;
    const fams = new Map<string, string>();
    for (const e of events) {
      if (e.impact !== "High" || e.ts < Date.now() - 3_600_000) continue;
      const f = familyFor(e.title);
      if (f && !fams.has(f.id)) fams.set(f.id, e.title);
      if (fams.size >= 4) break;
    }
    let live = true;
    void (async () => {
      for (const [id, title] of fams) {
        if (!live) return;
        await loadImpact(title, id);
        await new Promise((r) => setTimeout(r, 1200));
      }
    })();
    return () => { live = false; };
  }, [events]);
  const upcoming = useMemo(() => visible.filter((e) => !e.holiday && e.ts > now), [visible, now]);
  const next = upcoming[0] ?? null;
  const groups = useMemo(() => {
    const m = new Map<string, { ts: number; items: NewsEvent[] }>();
    for (const e of visible) {
      const k = dayKey(e.ts);
      if (!m.has(k)) m.set(k, { ts: e.ts, items: [] });
      m.get(k)!.items.push(e);
    }
    return [...m.values()];
  }, [visible]);

  // days before today are tucked away; the week strip + list start at today
  const dayStart = useMemo(() => new Date(new Date(now).setHours(0, 0, 0, 0)).getTime(), [now]);
  const pastDays = groups.filter((g) => g.ts < dayStart).length;
  // every trading day from today to Friday (or to the last day that has releases) gets a slot, so quiet days read as quiet instead of missing
  const days = useMemo(() => {
    const by = new Map(groups.map((g) => [dayKey(g.ts), g]));
    const base = new Date(dayStart);
    const toFri = base.getDay() === 6 ? 6 : base.getDay() === 0 ? 5 : 5 - base.getDay();
    const lastEvent = groups.reduce((m, g) => Math.max(m, g.ts), 0);
    const end = Math.max(lastEvent, new Date(base.getFullYear(), base.getMonth(), base.getDate() + toFri).getTime());
    const out: { ts: number; items: NewsEvent[] }[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      if (d.getTime() > end) break;
      const k = dayKey(d.getTime());
      const g = by.get(k);
      if (!g && (d.getDay() === 0 || d.getDay() === 6)) continue;
      const items = g?.items ?? [];
      out.push({ ts: g?.ts ?? d.getTime(), items });
    }
    return out;
  }, [groups, dayStart]);
  const shown = showPast ? [...groups.filter((g) => g.ts < dayStart), ...days] : days;
  const selKey = sel && shown.some((g) => dayKey(g.ts) === sel) ? sel : shown.some((g) => dayKey(g.ts) === dayKey(now)) ? dayKey(now) : shown[0] ? dayKey(shown[0].ts) : "";
  const curDay = shown.find((g) => dayKey(g.ts) === selKey) ?? null;
  const curReal = curDay ? curDay.items.filter((e) => !e.holiday) : [];
  const curHol = curDay ? curDay.items.filter((e) => e.holiday) : [];
  const tick = (ts: number) => (dayKey(ts) === dayKey(now) ? "" : dayKey(ts) === dayKey(now + 86400000) ? "Tmrw " : `${new Date(ts).toLocaleDateString(undefined, { weekday: "short" })} `);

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
  const soon = next ? Math.min(1, Math.max(0, 1 - (next.ts - now) / (6 * 3600_000))) : 0;

  return (
    <div className="nws relative mx-auto max-w-[92rem] px-4 py-5 sm:px-6 sm:py-7">
      <NewsStyles />
      <MarketStyles />

      <div className="nws-shell">
      <aside className="nws-rail nws-rail-l" aria-label="Index futures">
        <FuturesRail />
        <SessionsRail />
      </aside>

      <div className="nws-main">
      <header className="nws-head">
        <div className="nws-head-l">
          <h1>Economic News</h1>
          <p><span className="nws-tz">USD</span> · times in {tz.replace("_", " ")}</p>
        </div>
        <div className="nws-head-r">
          <div className="nws-seg" role="tablist" aria-label="News view">
            {([["calendar", "Calendar"], ["breaking", "Breaking"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>
                {k === "breaking" && <span className="nws-live" aria-hidden />}
                {l}
              </button>
            ))}
          </div>
          <button type="button" className="nws-icon" aria-label="Refresh" title="Refresh" onClick={() => void refreshNews().then(() => toast.success("Updated"))}>
            <RefreshCw className={cn("h-3.5 w-3.5", status === "loading" && "animate-spin")} />
          </button>
        </div>
      </header>

      <div className="nws-strip"><MarketStrip /></div>

      {tab === "breaking" && (
        <BreakingPanel
          items={bk.items}
          status={bk.status}
          sources={bk.sources}
          hotOnly={prefs.hotOnly}
          setHotOnly={(v) => update({ hotOnly: v })}
          alertsOn={prefs.breaking && prefs.notify}
          setAlertsOn={(v) => {
            update({ breaking: v });
            if (v && !prefs.notify) void toggleNotify(true);
          }}
          now={now}
        />
      )}

      {tab === "calendar" && (
        <>
          {/* Next release: the one thing that matters right now */}
          <Card className={cn("dashboard-widget nws-hero", next && IMPACT[next.impact].cls)}>
            {next ? (
              <>
                <div className="nws-hero-top">
                  <div className="min-w-0">
                    <div className="nws-kicker">
                      <Bars level={IMPACT[next.impact].level} /> Next release · {next.impact} impact
                    </div>
                    <div className="nws-hero-title">{next.title}</div>
                    <div className="nws-hero-meta">
                      {dayLabel(next.ts)} · <span className="metric-num">{timeStr(next.ts)}</span>
                    </div>
                    {(next.forecast || next.previous) && (
                      <dl className="nws-hero-fig">
                        {next.forecast && <div><dt>Forecast</dt><dd className="metric-num">{next.forecast}</dd></div>}
                        {next.previous && <div><dt>Previous</dt><dd className="metric-num">{next.previous}</dd></div>}
                      </dl>
                    )}
                  </div>
                  <Countdown to={next.ts} />
                </div>
                <div className="nws-track" aria-hidden><span style={{ width: `${Math.round(soon * 100)}%` }} /></div>
                {upcoming.length > 1 && (
                  <ul className="nws-later" aria-label="Following releases">
                    {upcoming.slice(1, 4).map((e) => (
                      <li key={e.id} className={IMPACT[e.impact].cls}>
                        <Bars level={IMPACT[e.impact].level} />
                        <span className="metric-num">{tick(e.ts)}{timeStr(e.ts)}</span>
                        <span className="nws-later-t">{e.title}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <div className="nws-empty">
                {status === "loading" || status === "idle" ? "Loading events…" : status === "error" ? "Couldn't load the calendar. Try Refresh in a moment." : "No upcoming events for the impact levels you selected."}
              </div>
            )}
          </Card>

          {/* One quiet control row: days on the left, what to show + alerts on the right */}
          <div className="nws-bar">
            {(events.length > 0 || status === "ready") && shown.length > 0 && (
              <nav
                className="nws-days-nav"
                aria-label="Day"
                onKeyDown={(e) => {
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  const i = shown.findIndex((g) => dayKey(g.ts) === selKey);
                  const n = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))];
                  if (n) { setSel(dayKey(n.ts)); e.preventDefault(); }
                }}
              >
                {pastDays > 0 && (
                  <button type="button" className="nws-earlier" onClick={() => setShowPast((v) => !v)} aria-label={showPast ? "Hide earlier days" : "Show earlier days"}>
                    {showPast ? "Hide" : "Earlier"}
                  </button>
                )}
                {shown.map((g) => {
                  const k = dayKey(g.ts);
                  const on = k === selKey;
                  const today = k === dayKey(now);
                  const hol = g.items.some((e) => e.holiday);
                  const real = g.items.filter((e) => !e.holiday);
                  const none = real.length === 0;
                  return (
                    <button
                      key={g.ts}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      className={cn("nws-d", on && "is-on", today && "is-today", none && "is-none", g.ts < dayStart && "is-past")}
                      title={hol ? "Bank holiday" : undefined}
                      onClick={() => setSel(k)}
                    >
                      <span className="nws-d-n">{new Date(g.ts).toLocaleDateString(undefined, { weekday: "short" })}</span>
                      <b className="metric-num">{new Date(g.ts).getDate()}</b>
                      <span className="nws-d-t" aria-hidden>
                        {none ? <u /> : real.slice(0, 6).map((e) => <i key={e.id} className={IMPACT[e.impact].cls} />)}
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}
            <div className="nws-tools">
              <div className="nws-chips" aria-label="Impact">
                {(["High", "Medium", "Low"] as NewsImpact[]).map((k) => {
                  const on = prefs.impacts[k];
                  return (
                    <button key={k} type="button" aria-pressed={on} title={`${IMPACT[k].label} impact`} onClick={() => update({ impacts: { ...prefs.impacts, [k]: !on } })} className={cn("nws-chip", IMPACT[k].cls)}>
                      <Bars level={IMPACT[k].level} />
                      {IMPACT[k].label}
                    </button>
                  );
                })}
              </div>
              <div className="nws-alerts" title={perm === "denied" ? "Blocked in browser settings" : inApp ? "Desktop notifications" : "While Realm is open"}>
                {prefs.notify ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5 opacity-60" />}
                <span>Alerts</span>
                <Switch checked={prefs.notify} onCheckedChange={(v) => void toggleNotify(v)} aria-label="Alerts" />
              </div>
            </div>
          </div>
          {prefs.notify && (
            <div className="nws-leads">
              <span>Notify me</span>
              {LEAD_OPTIONS.map((l) => (
                <button key={l} type="button" aria-pressed={prefs.leads.includes(l)} onClick={() => toggleLead(l)} className="nws-chip nws-chip-sm">
                  {l === 0 ? "At release" : `${l} min before`}
                </button>
              ))}
            </div>
          )}

          {/* The selected day */}
          {groups.length === 0 && status !== "ready" ? (
            <Card className="dashboard-widget nws-card nws-empty">
              {status === "error" ? "Couldn't load the calendar." : "Loading…"}
            </Card>
          ) : curDay ? (
            <section key={selKey} className="nws-sec nws-fade">
              <h2 className="nws-day"><span>{dayLabel(curDay.ts)}</span><em>{curReal.length ? `${curReal.length} ${curReal.length === 1 ? "release" : "releases"}` : ""}</em><i /></h2>
              {curHol.length > 0 && (
                <div className="nws-hol" role="note">
                  <b>{curHol.map((h) => h.title).join(" · ")}</b>
                  <em>US bank holiday · expect thin, quiet trading</em>
                </div>
              )}
              {curReal.length === 0 ? (
                curHol.length > 0 ? null : (
                <div className="nws-quiet">
                  <span className="nws-quiet-ring" aria-hidden />
                  <b>No events</b>
                  <em>A clear tape on {new Date(curDay.ts).toLocaleDateString(undefined, { weekday: "long" })}</em>
                </div>
                )
              ) : (
                <Card className="dashboard-widget nws-card nws-list">
                  {curReal.map((e, idx) => {
                    const past = e.ts <= now;
                    const isNext = next?.id === e.id;
                    const a = figure(e.actual), f = figure(e.forecast);
                    const dir = a != null && f != null ? (a > f ? "up" : a < f ? "down" : "flat") : null;
                    const marker = idx > 0 && !past && curReal[idx - 1].ts <= now;
                    const fam = e.impact === "High" ? familyFor(e.title) : null;
                                        return (
                      <div key={e.id}>
                        {marker && <div className="nws-now" aria-label="Now"><span>Now</span></div>}
                        <div className={cn("nws-row", IMPACT[e.impact].cls, past && "is-past", isNext && "is-next")}>
                          <span className="nws-edge" />
                          <div className="nws-time metric-num">{timeStr(e.ts)}</div>
                          <div className="nws-what">
                            <Bars level={IMPACT[e.impact].level} />
                            <span className="nws-name" title={e.title}>{e.title}</span>
                            {isNext && <em className="nws-tag">Next</em>}
                            {fam && (
                              <button type="button" className="nws-imp" aria-haspopup="dialog" title="How the market reacted the last times" onClick={() => setImpOpen(e.id)} onPointerEnter={() => void loadImpact(e.title, fam.id)} onFocus={() => void loadImpact(e.title, fam.id)}>
                                <i><Activity size={11} strokeWidth={2.2} /></i>Impact<ArrowUpRight className="nws-imp-go" size={12} strokeWidth={2} />
                              </button>
                            )}
                          </div>
                          <div className="nws-figs">
                            <Fig label="Actual" v={e.actual} strong dir={dir} />
                            <Fig label="Forecast" v={e.forecast} />
                            <Fig label="Previous" v={e.previous} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </Card>
              )}
            </section>
          ) : null}
        </>
      )}

      </div>

      <ImpactDialog event={events.find((e) => e.id === impOpen) ?? null} onClose={() => setImpOpen(null)} />

      <aside className="nws-rail nws-rail-r" aria-label="Macro gauges and release load">
        <MacroRail />
        <StocksRail />
        <WeekLoad events={events} now={now} />
      </aside>
      </div>
    </div>
  );
}

/** The history of past reactions opens in a dialog (not under the row), with the release's own numbers on top. */
function ImpactDialog({ event, onClose }: { event: NewsEvent | null; onClose: () => void }) {
  const fam = event ? familyFor(event.title) : null;
  const last = event;
  return (
    <Dialog open={!!event && !!fam} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="nws-dlg max-h-[92dvh] max-w-[47.5rem] gap-0 overflow-y-auto rounded-[1.625rem] p-0">
        {last && fam && (
          <>
            <style>{DLG_CSS}</style>
            <div className={cn("nws-dlg-head", IMPACT[last.impact].cls)}>
              <span className="nws-dlg-eye"><Bars level={IMPACT[last.impact].level} />{IMPACT[last.impact].label} impact · {dayLabel(last.ts)} · {timeStr(last.ts)}</span>
              <DialogTitle className="nws-dlg-title">{last.title}</DialogTitle>
              <DialogDescription className="nws-dlg-sub">How the market reacted after the last releases of this number.</DialogDescription>
              <div className="nws-dlg-figs">
                <Fig label="Actual" v={last.actual} strong />
                <Fig label="Forecast" v={last.forecast} />
                <Fig label="Previous" v={last.previous} />
              </div>
            </div>
            <ImpactPanel title={last.title} familyId={fam.id} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const DLG_CSS = `
.nws-dlg{--glow:1;--line:rgba(var(--tint-rgb),.09);--dim:color-mix(in oklab,var(--foreground) 42%,transparent);background:linear-gradient(180deg,rgba(var(--tint-rgb),.045),transparent 10rem),var(--background)}
.nws-dlg-head{padding:1.625rem 1.75rem 1.25rem;display:flex;flex-direction:column;gap:0.375rem}
.nws-dlg-eye{display:inline-flex;align-items:center;gap:0.5rem;font-size:0.59375rem;letter-spacing:.18em;text-transform:uppercase;color:var(--dim)}
.nws-dlg-title{font-size:1.375rem;font-weight:600;letter-spacing:-.025em;line-height:1.15;padding-right:1.75rem}
.nws-dlg-sub{font-size:0.75rem;color:var(--dim)}
.nws-dlg-figs{display:flex;gap:1.75rem;margin-top:0.875rem}
@media (max-width:640px){.nws-dlg-head{padding:1.375rem 1.25rem 1rem}.nws-dlg-figs{gap:1.25rem}}
`;

function Fig({ label, v, strong, dir }: { label: string; v: string; strong?: boolean; dir?: "up" | "down" | "flat" | null }) {
  return (
    <div className="nws-fig">
      <span>{label}</span>
      <b className={cn("metric-num", strong && "is-strong")}>
        {v || "—"}
        {strong && dir && dir !== "flat" && <i className="nws-dir" title="vs forecast">{dir === "up" ? "▲" : "▼"}</i>}
      </b>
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
  items: BreakingItem[];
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
      <Card className="dashboard-widget nws-card nws-bk-head">
        <div className="nws-bk-top">
          <span className="nws-ping" aria-hidden><i /><i /></span>
          <div className="min-w-0">
            <b>Live headlines</b>
            <span>{sources.length ? sources.join(" · ") : "Fed · BLS"} · updates every few seconds</span>
          </div>
        </div>
        <ToggleRow title="Market-moving only" desc="Just what can move futures: Fed, data, tariffs, oil, major geopolitics, mega-cap news" checked={hotOnly} onChange={setHotOnly} />
        <ToggleRow title="Alert me" desc="Notification the moment a market-moving headline appears" checked={alertsOn} onChange={setAlertsOn} last />
      </Card>

      {list.length === 0 ? (
        <Card className="dashboard-widget nws-card nws-empty">
          {status === "error" ? "Couldn't load headlines. They'll retry automatically." : status === "ready" ? "Nothing new right now." : "Loading…"}
        </Card>
      ) : (
        <Card className="dashboard-widget nws-card nws-list">
          {list.map((i) => {
            const fresh = now - i.ts < 10 * 60_000;
            const body = (
              <div className={cn("nws-hl", i.hot && "is-hot")}>
                <span className="nws-hl-dot" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="nws-hl-t">{i.title}</div>
                  <div className="nws-hl-m">
                    <span>{i.source}</span>
                    <span>·</span>
                    <span className={cn(fresh && "is-fresh")}>{ago(now - i.ts)}</span>
                    {fresh && <em className="nws-tag">New</em>}
                  </div>
                </div>
              </div>
            );
            return i.url ? (
              <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer" className="nws-link">{body}</a>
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
    <div className={cn("nws-tr", !last && "has-line")}>
      <button type="button" onClick={() => onChange(!checked)} className="nws-tr-b">
        <b>{title}</b>
        <span>{desc}</span>
      </button>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}

/**
 * Every colour comes from the Appearance settings: --tint-rgb (flips on a light canvas), --theme-ui-rgb, --theme-neg-rgb,
 * --foreground and --glow. High impact uses the "negative" colour, Medium orange (--theme-warn-rgb), Low a quiet tint.
 */
function NewsStyles() {
  return (
    <style>{`
      .nws{--line:rgba(var(--tint-rgb),.09);--soft:rgba(var(--tint-rgb),.04);--mute:color-mix(in oklab,var(--foreground) 58%,transparent);--dim:color-mix(in oklab,var(--foreground) 40%,transparent)}
      .nws-hi{--c:var(--theme-neg-rgb)}
      .nws-med{--c:var(--theme-warn-rgb,255,159,28)}
      .nws-low{--c:var(--tint-rgb);--ca:.42}
      .nws-main{max-width:56rem;margin:0 auto;min-width:0}
      .nws-rail{display:none}
      @media (min-width:1280px){
        .nws-shell{display:grid;grid-template-columns:minmax(17.5rem,1fr) minmax(0,48rem) minmax(17.5rem,1fr);column-gap:1.75rem;align-items:start}
        .nws-main{max-width:none;width:100%;margin:0}
        .nws-rail{display:block;position:sticky;top:5.25rem;width:100%;max-width:21rem;padding-top:0.375rem}
        .nws-rail-l{justify-self:end}
        .nws-rail-r{justify-self:start}
        .nws-strip{display:none}
      }
      .nws-head{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:0.875rem;margin-bottom:1.625rem}
      .nws-head h1{font-size:1.6875rem;font-weight:600;letter-spacing:-.04em;line-height:1.05}
      .nws-head p{margin-top:0.5rem;font-size:0.75rem;letter-spacing:.02em;color:var(--dim)}
      .nws-tz{margin-right:0.1875rem;padding:2px 0.5rem;border-radius:6.1875rem;border:1px solid var(--line);font-size:0.59375rem;font-weight:600;letter-spacing:.14em;color:var(--mute)}
      .nws-head-r{display:flex;align-items:center;gap:0.625rem}
      .nws-icon{display:grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:6.1875rem;border:1px solid var(--line);background:var(--soft);color:var(--mute);transition:background .15s,border-color .15s,color .15s}
      .nws-icon:hover{background:rgba(var(--tint-rgb),.09);border-color:rgba(var(--tint-rgb),.22);color:var(--foreground)}
      .nws-seg{display:inline-flex;gap:2px;padding:0.1875rem;border-radius:62.4375rem;border:1px solid var(--line);background:var(--soft)}

      .nws-hero{position:relative;margin-bottom:0;padding:2rem 2.125rem 1.5rem;overflow:hidden}
      .nws-hero-title{margin-top:0.875rem;font-size:clamp(1.55rem,3.1vw,2.2rem);font-weight:600;letter-spacing:-.04em;line-height:1.08}
      .nws-hero-meta{margin-top:0.75rem;font-size:0.78125rem;color:var(--mute)}
      .nws-hero-fig{display:flex;gap:2.375rem;margin-top:1.625rem}
      .nws-hero-fig dt{font-size:0.59375rem;letter-spacing:.17em;text-transform:uppercase;color:var(--dim)}
      .nws-hero-fig dd{margin-top:0.375rem;font-size:1.3125rem;font-weight:600;letter-spacing:-.03em;line-height:1}
      .nws-cd{display:flex;align-items:flex-start;gap:2px}
      .nws-cd-cell{min-width:0;padding:0 0.1875rem;text-align:center}
      .nws-cd-cell b{display:block;font-size:clamp(2.5rem,5.4vw,3.7rem);font-weight:300;line-height:1;letter-spacing:-.045em;font-variant-numeric:tabular-nums}
      .nws-cd-cell span{display:block;margin-top:0.5625rem;font-size:0.5625rem;letter-spacing:.18em;text-transform:uppercase;color:var(--dim)}
      .nws-cd-sep{font-style:normal;padding:0 1px;font-size:clamp(1.8rem,4vw,2.7rem);font-weight:300;line-height:1.1;color:rgba(var(--tint-rgb),.25)}

      .nws-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.875rem 1.375rem;margin:1.875rem 0 1rem;padding-bottom:0;border-bottom:1px solid var(--line)}
      .nws-days-nav{display:flex;align-items:stretch;gap:2px;max-width:100%;overflow-x:auto;scrollbar-width:none}
      .nws-days-nav::-webkit-scrollbar{display:none}
      .nws-d{position:relative;display:flex;flex-direction:column;align-items:center;gap:0.375rem;min-width:3.375rem;padding:0.5625rem 0.6875rem 0.875rem;border-radius:0.75rem;color:var(--dim);transition:color .15s,background .15s,opacity .15s}
      .nws-d:hover{color:var(--foreground);background:var(--soft)}
      .nws-d-n{font-size:0.59375rem;letter-spacing:.17em;text-transform:uppercase}
      .nws-d b{font-size:1.3125rem;font-weight:500;line-height:1;color:inherit}
      .nws-d.is-on{color:var(--foreground)}
      .nws-d.is-on::after{content:"";position:absolute;left:0.75rem;right:0.75rem;bottom:0;height:2px;border-radius:2px;background:rgb(var(--theme-ui-rgb));box-shadow:0 0 0.75rem rgba(var(--theme-ui-rgb),calc(.7*var(--glow)))}
      .nws-d.is-today .nws-d-n{color:rgb(var(--theme-ui-rgb))}
      .nws-hol{display:flex;align-items:baseline;gap:0.625rem;margin:0 0 0.625rem;padding:0.75rem 1rem;border:1px solid color-mix(in oklab,var(--foreground) 10%,transparent);border-radius:0.875rem}
      .nws-hol b{font-size:0.8125rem;font-weight:600;letter-spacing:-.01em}
      .nws-hol em{font-style:normal;font-size:0.75rem;opacity:.55}
      .nws-d.is-none:not(.is-on),.nws-d.is-past:not(.is-on){opacity:.5}
      .nws-d-t{display:flex;align-items:center;justify-content:center;gap:2px;height:0.375rem}
      .nws-d-t i{display:block;width:0.25rem;height:0.375rem;border-radius:2px;background:rgba(var(--c,var(--tint-rgb)),var(--ca,1))}
      .nws-d-t u{display:block;width:0.625rem;height:1px;background:rgba(var(--tint-rgb),.22)}
      .nws-earlier{align-self:center;margin-right:0.375rem;padding:0 0.375rem;font-size:0.6875rem;letter-spacing:.06em;color:var(--dim);transition:color .15s}
      .nws-earlier:hover{color:var(--foreground)}
      .nws-tools{display:flex;flex-wrap:wrap;align-items:center;gap:0.75rem 1.125rem;padding-bottom:0.75rem}
      .nws-chips{display:flex;gap:0.375rem}
      .nws-chip{display:inline-flex;align-items:center;gap:0.4375rem;height:1.75rem;padding:0 0.75rem;border-radius:62.4375rem;border:1px solid var(--line);font-size:0.75rem;font-weight:500;color:var(--dim);transition:background .15s,border-color .15s,color .15s}
      .nws-alerts{display:flex;align-items:center;gap:0.5625rem;padding-left:1.125rem;border-left:1px solid var(--line);font-size:0.75rem;color:var(--mute)}
      .nws-leads{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;margin:-2px 0 1rem}
      .nws-leads>span{margin-right:0.25rem;font-size:0.71875rem;color:var(--dim)}

      .nws-days{display:grid;gap:1.375rem}
      .nws-day{display:flex;align-items:baseline;gap:0.75rem;margin:2px 0 0.75rem;padding:0 2px;font-size:0.6875rem;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--mute)}
      .nws-day em{font-style:normal;font-size:0.65625rem;font-weight:500;letter-spacing:.08em;color:var(--dim)}
      .nws-quiet{display:flex;flex-direction:column;align-items:center;gap:0.375rem;padding:3.625rem 1.25rem;border-radius:1.375rem;border:1px dashed var(--line);text-align:center}
      .nws-quiet-ring{width:2.25rem;height:2.25rem;border-radius:6.1875rem;border:1px solid rgba(var(--tint-rgb),.18);box-shadow:inset 0 0 0 0.5rem rgba(var(--tint-rgb),.04)}
      .nws-quiet b{margin-top:0.625rem;font-size:0.875rem;font-weight:600;color:var(--mute)}
      .nws-quiet em{font-style:normal;font-size:0.75rem;color:var(--dim)}
      .nws-fade{animation:nws-in .3s ease both}
      @keyframes nws-in{from{opacity:0;transform:translateY(0.375rem)}to{opacity:1;transform:none}}
      @media (max-width:640px){.nws-bar{margin-top:1.375rem}.nws-alerts{padding-left:0;border-left:0}.nws-hero{padding:1.5rem 1.25rem 1.125rem}.nws-hero-fig{gap:1.625rem}}
      .nws-seg button{display:inline-flex;align-items:center;gap:0.4375rem;height:1.875rem;padding:0 1.125rem;border-radius:62.4375rem;font-size:0.78125rem;font-weight:500;color:var(--mute);transition:background .15s,color .15s}
      .nws-seg button:hover{color:var(--foreground)}
      .nws-seg button[aria-selected=true]{background:rgba(var(--tint-rgb),.13);color:var(--foreground)}
      .nws-live{width:0.375rem;height:0.375rem;border-radius:6.1875rem;background:rgb(var(--theme-neg-rgb));box-shadow:0 0 0.5rem rgba(var(--theme-neg-rgb),calc(.8*var(--glow)))}

      .nws-card{margin-bottom:0.875rem;padding:0;overflow:hidden}
      .nws-empty{padding:1.875rem 1.25rem;text-align:center;font-size:0.8125rem;color:var(--mute)}
      .nws-hero::before{content:"";position:absolute;right:-5.625rem;top:-6.875rem;width:20rem;height:20rem;border-radius:6.1875rem;pointer-events:none;background:radial-gradient(closest-side,rgba(var(--c,var(--theme-ui-rgb)),calc(.2*var(--glow))),transparent);filter:blur(0.5rem)}
      .nws-hero-top{position:relative;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:1.25rem}
      .nws-kicker{display:flex;align-items:center;gap:0.5625rem;font-size:0.6875rem;letter-spacing:.15em;text-transform:uppercase;color:var(--mute)}
      .nws-track{position:relative;height:2px;margin-top:1.125rem;border-radius:6.1875rem;background:var(--line);overflow:hidden}
      .nws-track span{position:absolute;left:0;top:0;bottom:0;border-radius:6.1875rem;background:rgb(var(--c,var(--theme-ui-rgb)));box-shadow:0 0 0.625rem rgba(var(--c,var(--theme-ui-rgb)),calc(.7*var(--glow)));transition:width 1s linear}
      .nws-later{position:relative;display:flex;flex-wrap:wrap;gap:0.375rem 1.375rem;margin-top:0.875rem;font-size:0.75rem;color:var(--mute)}
      .nws-later li{display:flex;align-items:center;gap:0.5rem;min-width:0}
      .nws-later-t{max-width:15rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

      .nws-bars{display:inline-flex;align-items:flex-end;gap:2px;height:0.6875rem;flex-shrink:0}
      .nws-bars i{display:block;width:0.1875rem;border-radius:1px;background:rgba(var(--tint-rgb),.18)}
      .nws-bars i:nth-child(1){height:0.3125rem}.nws-bars i:nth-child(2){height:0.5rem}.nws-bars i:nth-child(3){height:0.6875rem}
      .nws-bars i[data-on]{background:rgba(var(--c,var(--tint-rgb)),var(--ca,1))}
      .nws-hi .nws-bars i[data-on]{box-shadow:0 0 0.375rem rgba(var(--c),calc(.55*var(--glow)))}

      .nws-chip:hover{border-color:rgba(var(--tint-rgb),.24);color:var(--foreground)}
      .nws-chip[aria-pressed=true]{color:var(--foreground);background:rgba(var(--c,var(--tint-rgb)),calc(var(--ca,1)*.12));border-color:rgba(var(--c,var(--tint-rgb)),calc(var(--ca,1)*.45))}
      .nws-chip-sm{height:1.75rem;padding:0 0.75rem;font-size:0.75rem}
      .nws-chip-sm[aria-pressed=true]{background:rgba(var(--tint-rgb),.1);border-color:rgba(var(--tint-rgb),.32)}

      .nws-sec{scroll-margin-top:1rem}
      .nws-day i{flex:1;height:1px;background:linear-gradient(90deg,rgba(var(--tint-rgb),.16),transparent)}
      .nws-list{margin-bottom:0}
      .nws-row{position:relative;display:grid;grid-template-columns:3.375rem minmax(0,1fr);align-items:center;gap:0.375rem 0.875rem;padding:0.75rem 1rem 0.75rem 1.25rem;border-top:1px solid var(--line);transition:background .15s}
      .nws-list>div:first-child .nws-row,.nws-list>div:first-child>.nws-row{border-top:0}
      .nws-row:hover{background:var(--soft)}
      .nws-edge{position:absolute;left:0;top:0.6875rem;bottom:0.6875rem;width:0.1875rem;border-radius:0 0.1875rem 0.1875rem 0;background:rgba(var(--c,var(--tint-rgb)),var(--ca,1))}
      .nws-hi .nws-edge{box-shadow:0 0 0.75rem rgba(var(--c),calc(.6*var(--glow)))}
      .nws-row.is-past{opacity:.5}
      .nws-row.is-next{background:linear-gradient(90deg,rgba(var(--c,var(--theme-ui-rgb)),.09),transparent 70%)}
      .nws-time{font-size:0.84375rem;font-weight:600;font-variant-numeric:tabular-nums}
      .nws-imp{display:inline-flex;align-items:center;gap:0.4375rem;height:1.625rem;margin-left:0.375rem;padding:0 0.5625rem 0 0.1875rem;border:0;border-radius:6.1875rem;background:linear-gradient(180deg,rgba(var(--tint-rgb),.1),rgba(var(--tint-rgb),.03));box-shadow:inset 0 0 0 1px rgba(var(--tint-rgb),.15),inset 0 1px 0 rgba(var(--tint-rgb),.12);color:var(--foreground);font-size:0.6875rem;font-weight:600;letter-spacing:.02em;cursor:pointer;flex:none;transition:transform .25s cubic-bezier(.2,.8,.2,1),box-shadow .25s,background .25s}
      .nws-imp i{display:grid;place-items:center;width:1.25rem;height:1.25rem;border-radius:6.1875rem;background:rgb(var(--tint-rgb));color:rgb(var(--bg-rgb));font-style:normal}
      .nws-imp-go{opacity:.45;transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .25s}
      .nws-imp:hover{transform:translateY(-1px);box-shadow:inset 0 0 0 1px rgba(var(--tint-rgb),.3),inset 0 1px 0 rgba(var(--tint-rgb),.16),0 0.625rem 1.375rem -0.75rem rgba(0,0,0,.9),0 0 1.25rem -0.5rem rgba(var(--tint-rgb),.4)}
      .nws-imp:hover .nws-imp-go{opacity:1;transform:translate(1px,-1px)}
      .nws-imp:active{transform:translateY(0) scale(.97)}
      .nws-imp:focus-visible{outline:2px solid rgba(var(--tint-rgb),.5);outline-offset:2px}
      .nws-what{display:flex;align-items:center;gap:0.625rem;min-width:0}
      .nws-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.84375rem;font-weight:500}
      .nws-hi .nws-name{font-weight:600}
      .nws-tag{flex-shrink:0;font-style:normal;font-size:0.59375rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;padding:2px 0.5rem;border-radius:6.1875rem;border:1px solid rgba(var(--tint-rgb),.24)}
      .nws-figs{grid-column:2;display:flex;gap:1.375rem}
      .nws-fig{min-width:3.5rem}
      .nws-fig span{display:block;font-size:0.59375rem;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
      .nws-fig b{display:block;margin-top:2px;font-size:0.78125rem;font-weight:500;font-variant-numeric:tabular-nums;color:color-mix(in oklab,var(--foreground) 80%,transparent)}
      .nws-fig b.is-strong{font-weight:700;color:var(--foreground)}
      .nws-dir{margin-left:0.3125rem;font-style:normal;font-size:0.5rem;vertical-align:1px;color:var(--mute)}
      .nws-now{position:relative;height:0;border-top:1px solid rgba(var(--theme-ui-rgb),.55);box-shadow:0 0 0.625rem rgba(var(--theme-ui-rgb),calc(.6*var(--glow)))}
      .nws-now span{position:absolute;left:0.75rem;top:-0.5rem;padding:0 0.5rem;border-radius:6.1875rem;font-size:0.5625rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;line-height:0.9375rem;background:rgb(var(--theme-ui-rgb));color:var(--background)}
      @media (min-width:640px){
        .nws-row{grid-template-columns:3.5rem minmax(0,1fr) auto}
        .nws-figs{grid-column:3}
      }

      .nws-bk-head{margin-bottom:0.875rem}
      .nws-bk-top{display:flex;align-items:center;gap:0.875rem;padding:1rem 1.25rem;border-bottom:1px solid var(--line)}
      .nws-bk-top b{display:block;font-size:0.875rem;font-weight:600}
      .nws-bk-top span{display:block;margin-top:2px;font-size:0.71875rem;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .nws-ping{position:relative;display:inline-block;width:0.625rem;height:0.625rem;flex-shrink:0}
      .nws-ping i{position:absolute;inset:0;border-radius:6.1875rem;background:rgb(var(--theme-neg-rgb))}
      .nws-ping i:first-child{opacity:.55;animation:nws-ping 1.8s cubic-bezier(0,0,.2,1) infinite}
      @keyframes nws-ping{75%,100%{transform:scale(2.4);opacity:0}}
      .nws-tr{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:0.875rem 1.25rem}
      .nws-tr.has-line{border-bottom:1px solid var(--line)}
      .nws-tr-b{min-width:0;flex:1;text-align:left}
      .nws-tr-b b{display:block;font-size:0.84375rem;font-weight:500}
      .nws-tr-b span{display:block;margin-top:2px;font-size:0.71875rem;line-height:1.4;color:var(--mute)}
      .nws-link{display:block;transition:background .15s}
      .nws-link:hover{background:var(--soft)}
      .nws-list>.nws-link+.nws-link,.nws-list>div+div,.nws-list>div+.nws-link,.nws-list>.nws-link+div{border-top:1px solid var(--line)}
      .nws-hl{display:flex;align-items:flex-start;gap:0.875rem;padding:0.9375rem 1.25rem}
      .nws-hl-dot{flex-shrink:0;width:0.5rem;height:0.5rem;margin-top:0.4375rem;border-radius:6.1875rem;border:1.5px solid rgba(var(--tint-rgb),.3)}
      .nws-hl.is-hot .nws-hl-dot{border-color:rgb(var(--theme-ui-rgb));background:rgb(var(--theme-ui-rgb));box-shadow:0 0 0.5rem rgba(var(--theme-ui-rgb),calc(.6*var(--glow)))}
      .nws-hl-t{font-size:0.875rem;line-height:1.4;color:color-mix(in oklab,var(--foreground) 82%,transparent)}
      .nws-hl.is-hot .nws-hl-t{font-weight:500;color:var(--foreground)}
      .nws-hl-m{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;margin-top:0.3125rem;font-size:0.71875rem;color:var(--mute)}
      .nws-hl-m .is-fresh{color:var(--foreground)}
      .nws-foot{margin-top:1.5rem;padding:0 0.25rem;font-size:0.71875rem;line-height:1.6;color:var(--mute)}
      @media (max-width:520px){
        .nws-row{padding-left:1rem}
        .nws-figs{gap:1rem}
      }
      @media (prefers-reduced-motion:reduce){.nws-ping i:first-child{animation:none}.nws-track span{transition:none}.nws-fade{animation:none}}
    `}</style>
  );
}
