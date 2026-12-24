import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { DockArt, DRAWER } from "@/components/DockArt";
import { FirmMark } from "@/components/FirmMark";
import { getActiveAccountId, isAllAccounts, loadAccounts, onAccountsChange, setActiveAccountId, type Account } from "@/lib/accounts";
import { computeRuleState, hasRules, type RuleState } from "@/lib/account-rules";
import { loadTrades, type Trade } from "@/lib/trades";

/**
 * The trackers that live in the side docks. A grab bar just outside each dock (seen on hover) is pulled out (or just clicked) to widen it into a drawer with three rings in it (left: the
 * evaluation and its limits, right: how you have been trading); pressing a ring opens its detail card beside it.
 */

type Side = "left" | "right";
type Tone = "ok" | "warn" | "bad" | "win";

const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

/** The account being looked at, its trades, and every account that has something to track. */
function useTracked() {
  const [data, setData] = useState<{ account: Account | null; others: Account[]; trades: Trade[] }>({ account: null, others: [], trades: [] });
  useEffect(() => {
    const sync = () => {
      const all = loadAccounts();
      const id = getActiveAccountId();
      const account = !id || isAllAccounts(id) ? null : (all.find((a) => a.id === id) ?? null);
      setData({ account, others: all.filter((a) => !a.archived && hasRules(a)), trades: loadTrades() });
    };
    sync();
    const offAccounts = onAccountsChange(sync);
    window.addEventListener("ts-trades-change", sync);
    return () => {
      offAccounts();
      window.removeEventListener("ts-trades-change", sync);
    };
  }, []);
  return data;
}

/** Counts from the previous value to the next one, fast at first and settling softly. Stays at 0 until `on`. */
function useCountUp(value: number, on: boolean, ms = 1400) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (!on) {
      // wait for the card to finish leaving before rewinding, so the figures don't flicker on the way out
      const t = window.setTimeout(() => { from.current = 0; setShown(0); }, 500);
      return () => window.clearTimeout(t);
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = value; setShown(value); return; }
    const start = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = clamp((now - t0) / ms);
      from.current = start + (value - start) * (1 - Math.pow(1 - k, 4));
      setShown(from.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, on, ms]);
  return shown;
}

const ICONS = {
  flag: "M6 21V4M6 4.5H18L15 8.5L18 12.5H6",
  shield: "M12 3L19 6V11C19 16 16 19 12 21C8 19 5 16 5 11V6Z",
  clock: "M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5M12 7.5V12L15.5 14",
  target: "M12 3.5A8.5 8.5 0 1 0 12 20.5A8.5 8.5 0 1 0 12 3.5M12 8.5A3.5 3.5 0 1 0 12 15.5A3.5 3.5 0 1 0 12 8.5",
  calendar: "M5 5.5H19V20H5ZM5 10H19M9 3.5V7.5M15 3.5V7.5",
  scales: "M12 4V20M8 20H16M5 7H19M5 7L2.5 13H7.5ZM19 7L16.5 13H21.5Z",
};

type Kind = "eval" | "maxloss" | "daily" | "winrate" | "days" | "consistency";

interface Meter {
  kind: Kind;
  title: string;
  icon: keyof typeof ICONS;
  hue: "orange" | "green" | "yellow" | "red";
  /** How full the ring is, 0..1; undefined when there is nothing to measure. */
  value?: number;
}

function Ring({ meter, on }: { meter: Meter; on: boolean }) {
  const value = on ? clamp(meter.value ?? 0) : 0;
  return (
    // a raised disc, a pressed groove that the lit arc runs in, and a raised key in the middle
    <span className="sdx-ring">
      <span className="sdx-groove" />
      <svg className="sdx-gauge" viewBox="0 0 44 44" aria-hidden>
        <circle className="sdx-arc" cx="22" cy="22" r="16" pathLength={100} style={{ strokeDashoffset: 100 - value * 100 }} data-empty={value <= 0} />
      </svg>
      <span className="sdx-core">
        <svg viewBox="0 0 24 24" aria-hidden><path d={ICONS[meter.icon]} /></svg>
      </span>
    </span>
  );
}

const pct = (v?: number) => (v === undefined ? "—" : `${Math.floor(clamp(v) * 100 + 1e-9)}%`);

/** The left dock: the evaluation and the limits that can end it. */
function evalMeters(state: RuleState | null): Meter[] {
  const target = state && state.target > 0;
  return [
    { kind: "eval", title: "Eval pass", icon: "flag", hue: state?.breached ? "red" : "orange", value: target ? (state.profit >= state.target && !state.breached ? 1 : state.progress) : undefined },
    { kind: "maxloss", title: "Max loss", icon: "shield", hue: state?.mll && state.buffer < state.mll * 0.25 ? "red" : "green", value: state?.mll ? clamp(state.buffer / state.mll) : undefined },
    { kind: "daily", title: "Daily limit", icon: "clock", hue: state && state.dllUsed > 0.75 ? "red" : "yellow", value: state?.dll ? 1 - state.dllUsed : undefined },
  ];
}

/** Trading results per day, oldest first. */
function byDay(trades: Trade[]) {
  const days = new Map<string, number>();
  for (const t of trades) {
    const day = new Date(t.datetime).toLocaleDateString("en-CA");
    days.set(day, (days.get(day) ?? 0) + t.returned);
  }
  return [...days.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function tradeStats(trades: Trade[]) {
  const sorted = [...trades].sort((a, b) => a.datetime.localeCompare(b.datetime));
  const wins = sorted.filter((t) => t.returned > 0);
  const losses = sorted.filter((t) => t.returned < 0);
  const days = byDay(sorted);
  const green = days.filter(([, v]) => v > 0);
  const red = days.filter(([, v]) => v < 0);
  const net = days.reduce((s, [, v]) => s + v, 0);
  const best = green.reduce((m, [, v]) => Math.max(m, v), 0);
  let streak = 0;
  for (let i = days.length - 1; i >= 0 && days[i][1] > 0; i--) streak++;
  const mean = (list: Trade[]) => (list.length ? list.reduce((s, t) => s + t.returned, 0) / list.length : 0);
  return {
    sorted, days, streak, net, best,
    wins: wins.length, losses: losses.length, avgWin: mean(wins), avgLoss: mean(losses),
    green: green.length, red: red.length,
    winRate: wins.length + losses.length ? wins.length / (wins.length + losses.length) : undefined,
    greenShare: green.length + red.length ? green.length / (green.length + red.length) : undefined,
    bestShare: net > 0 && best > 0 ? clamp(best / net) : undefined,
  };
}
type Performance = ReturnType<typeof tradeStats>;

/** The right dock: how the account has been traded. */
function habitMeters(p: Performance): Meter[] {
  return [
    { kind: "winrate", title: "Win rate", icon: "target", hue: "green", value: p.winRate },
    { kind: "days", title: "Green days", icon: "calendar", hue: "orange", value: p.greenShare },
    { kind: "consistency", title: "Consistency", icon: "scales", hue: "yellow", value: p.bestShare },
  ];
}

/* ── illustrations ── */

// the climb to the flag: the lit part of the path is how far the evaluation has come
const CLIMB = "M14 104C44 104 50 84 78 84S112 92 132 70S164 62 182 52S206 34 226 30";

function Summit({ progress, on }: { progress: number; on: boolean }) {
  const path = useRef<SVGPathElement>(null);
  const shown = useCountUp(progress, on, 1800);
  const [at, setAt] = useState({ x: 14, y: 104 });
  useEffect(() => {
    const p = path.current;
    if (!p?.getTotalLength) return;
    const pt = p.getPointAtLength(p.getTotalLength() * clamp(shown));
    setAt({ x: pt.x, y: pt.y });
  }, [shown]);
  return (
    <svg className="sdx-art" viewBox="0 0 240 124" aria-hidden>
      <defs>
        <linearGradient id="sdx-peak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".13" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M58 118L140 50L166 72L226 30L240 40V118Z" fill="url(#sdx-peak)" />
      <path d="M0 118L62 72L96 96L128 74L188 118Z" fill="url(#sdx-peak)" />
      <path d={CLIMB} className="sdx-trail" />
      <path ref={path} d={CLIMB} className="sdx-trail-lit" pathLength={100} style={{ strokeDashoffset: 100 - clamp(shown) * 100, opacity: shown > 0 ? 1 : 0 }} />
      {/* flag on the summit */}
      <path d="M226 30V6" className="sdx-pole" />
      <path className="sdx-flag" data-won={progress >= 1} d="M226 7C218 4 214 12 204 9V21C214 24 218 16 226 19Z" />
      <circle cx={at.x} cy={at.y} r="9" className="sdx-halo" />
      <circle cx={at.x} cy={at.y} r="4.2" className="sdx-you" />
    </svg>
  );
}

const SHIELD = "M60 6L106 22V60C106 92 86 110 60 120C34 110 14 92 14 60V22Z";

function Shield({ level, tone, on }: { level: number; tone: Tone; on: boolean }) {
  const shown = useCountUp(level, on, 1800);
  const top = 122 - clamp(shown) * 118;
  return (
    <svg className="sdx-art sdx-shield" viewBox="0 0 120 124" data-tone={tone} aria-hidden>
      <defs>
        <clipPath id="sdx-shield-clip"><path d={SHIELD} /></clipPath>
        <linearGradient id="sdx-shield-gloss" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".34" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".28" />
        </linearGradient>
      </defs>
      <path d={SHIELD} className="sdx-shield-back" />
      <g clipPath="url(#sdx-shield-clip)">
        <g style={{ transform: `translateY(${top}px)` }}>
          <path className="sdx-wave sdx-wave-back" d="M-120 4Q-90 -4 -60 4T0 4T60 4T120 4T180 4T240 4V130H-120Z" />
          <path className="sdx-wave" d="M-120 6Q-90 14 -60 6T0 6T60 6T120 6T180 6T240 6V130H-120Z" />
        </g>
      </g>
      <path d={SHIELD} fill="url(#sdx-shield-gloss)" />
      <path d={SHIELD} className="sdx-shield-rim" />
      <text className="sdx-shield-pct" x="60" y="66" textAnchor="middle">{Math.floor(clamp(shown) * 100 + 0.05)}%</text>
    </svg>
  );
}

/* ── the detail cards ── */

/** Average of the days that ended in profit: what one more good day is usually worth. */
function greenDay(trades: Trade[], accountId: string) {
  const days = new Map<string, number>();
  for (const t of trades) {
    if (t.accountId !== accountId) continue;
    const day = new Date(t.datetime).toLocaleDateString("en-CA");
    days.set(day, (days.get(day) ?? 0) + t.returned);
  }
  const green = [...days.values()].filter((v) => v > 0);
  return green.length ? green.reduce((s, v) => s + v, 0) / green.length : 0;
}

function EvalDetail({ state, trades, account, on }: { state: RuleState; trades: Trade[]; account: Account; on: boolean }) {
  const done = Math.max(0, state.profit);
  const left = Math.max(0, state.target - state.profit);
  const doneShown = useCountUp(Math.min(done, state.target), on);
  const leftShown = useCountUp(left, on);
  const avg = greenDay(trades, account.id);
  const passed = state.profit >= state.target && !state.breached;
  const days = avg > 0 && left > 0 ? Math.ceil(left / avg) : 0;
  return (
    <>
      <Summit progress={state.progress} on={on} />
      <div className="sdx-pair">
        <div>
          <b className="metric-num" data-tone="win">{usd(passed ? done : doneShown)}</b>
          <span>completed</span>
        </div>
        <div>
          <b className="metric-num">{passed ? "Passed" : usd(leftShown)}</b>
          <span>{passed ? "target reached" : "left until passed"}</span>
        </div>
      </div>
      <div className="sdx-bar" data-tone={state.breached ? "bad" : passed ? "win" : "ok"}>
        <i style={{ transform: `scaleX(${on ? state.progress : 0})` }} />
        {[25, 50, 75].map((m) => <u key={m} style={{ left: `${m}%` }} />)}
      </div>
      <dl className="sdx-rows">
        <div><dt>Profit target</dt><dd>{usd(state.target)}</dd></div>
        {state.profit < 0 && <div><dt>Below the start</dt><dd data-tone="bad">{usd(state.profit)}</dd></div>}
        {avg > 0 && <div><dt>Your average green day</dt><dd>{usd(avg)}</dd></div>}
        {days > 0 && !state.breached && <div><dt>At that pace</dt><dd>{days} green {days === 1 ? "day" : "days"} to go</dd></div>}
      </dl>
      {state.breached && <p className="sdx-note" data-tone="bad">The loss limit was hit, so this evaluation cannot be passed.</p>}
    </>
  );
}

function Pair({ a, b }: { a: [string, string, string?]; b: [string, string, string?] }) {
  return (
    <div className="sdx-pair">
      {[a, b].map(([value, label, tone]) => (
        <div key={label}>
          <b className="metric-num" data-tone={tone}>{value}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${usd(n)}`;

function Rows({ rows }: { rows: ([string, ReactNode, string?] | false)[] }) {
  return (
    <dl className="sdx-rows">
      {rows.filter((r): r is [string, ReactNode, string?] => !!r).map(([k, v, tone]) => (
        <div key={k}><dt>{k}</dt><dd data-tone={tone}>{v}</dd></div>
      ))}
    </dl>
  );
}

function MaxLossDetail({ state, on }: { state: RuleState; on: boolean }) {
  const room = Math.max(0, state.buffer);
  const roomShown = useCountUp(room, on);
  const usedShown = useCountUp(clamp(1 - state.buffer / state.mll) * state.mll, on);
  const left = clamp(state.buffer / state.mll);
  const tone: Tone = state.breached || left < 0.25 ? "bad" : left < 0.5 ? "warn" : "ok";
  return (
    <>
      <Shield level={left} tone={tone} on={on} />
      <Pair a={[usd(roomShown), "you can still lose", tone === "ok" ? "win" : tone]} b={[usd(usedShown), `used of ${usd(state.mll)}`]} />
      <Rows rows={[["Account fails at", usd(state.floor)], ["Equity now", usd(state.equity)]]} />
      {state.breached && <p className="sdx-note" data-tone="bad">Max loss limit hit.</p>}
    </>
  );
}

// half-circle dial: the needle moves from a full allowance towards the limit
const DIAL = "M16 96A84 84 0 0 1 184 96";

function Dial({ used, on }: { used: number; on: boolean }) {
  const shown = useCountUp(used, on, 1800);
  return (
    <svg className="sdx-art sdx-dial" viewBox="0 0 200 112" aria-hidden>
      <path d={DIAL} className="sdx-dial-track" />
      <path d={DIAL} className="sdx-dial-lit" pathLength={100} style={{ strokeDashoffset: 100 - clamp(shown) * 100, opacity: shown > 0 ? 1 : 0 }} data-tone={used > 0.75 ? "bad" : used > 0.5 ? "warn" : "win"} />
      <g style={{ transform: `rotate(${-90 + clamp(shown) * 180}deg)`, transformOrigin: "100px 96px" }}>
        <path d="M100 30L104 96H96Z" className="sdx-needle" />
      </g>
      <circle cx="100" cy="96" r="8" className="sdx-needle" />
      <text x="16" y="110" textAnchor="middle" className="sdx-axis">0</text>
      <text x="184" y="110" textAnchor="middle" className="sdx-axis">LIMIT</text>
    </svg>
  );
}

function DailyDetail({ state, trades, on }: { state: RuleState; trades: Trade[]; on: boolean }) {
  const left = Math.max(0, state.dll + Math.min(0, state.todayPnL));
  const leftShown = useCountUp(left, on);
  const today = new Date().toLocaleDateString("en-CA");
  const count = trades.filter((t) => new Date(t.datetime).toLocaleDateString("en-CA") === today).length;
  return (
    <>
      <Dial used={state.dllUsed} on={on} />
      <Pair a={[usd(leftShown), "left to lose today", state.dllUsed > 0.75 ? "bad" : "win"]} b={[usd(state.dll), "daily limit"]} />
      <Rows rows={[["Today", signed(state.todayPnL), state.todayPnL > 0 ? "win" : state.todayPnL < 0 ? "bad" : undefined], ["Trades today", String(count)]]} />
      {state.dllBreached && <p className="sdx-note" data-tone="bad">Daily loss limit hit: stop for today.</p>}
    </>
  );
}

function WinRateDetail({ p }: { p: Performance }) {
  const last = p.sorted.slice(-30);
  return (
    <>
      <svg className="sdx-art" viewBox="0 0 200 62" aria-hidden>
        {last.map((t, i) => (
          <circle key={t.id} className="sdx-dot" cx={10 + (i % 10) * 20} cy={11 + Math.floor(i / 10) * 20} r="7" data-tone={t.returned > 0 ? "win" : t.returned < 0 ? "bad" : "ok"} style={{ animationDelay: `${i * 22}ms` }} />
        ))}
      </svg>
      <p className="sdx-caption">Your last {last.length} {last.length === 1 ? "trade" : "trades"}</p>
      <Pair a={[String(p.wins), "wins in total", "win"]} b={[String(p.losses), "losses in total", "bad"]} />
      <Rows rows={[["Average win", signed(p.avgWin), "win"], ["Average loss", usd(p.avgLoss), "bad"], p.avgLoss < 0 && ["Average win ÷ loss", `${(p.avgWin / -p.avgLoss).toFixed(2)}×`]]} />
    </>
  );
}

function DaysDetail({ p }: { p: Performance }) {
  // five weeks, Monday first, ending with the week of today
  const results = new Map(p.days);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 28);
  const cells = Array.from({ length: 35 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { key: d.toLocaleDateString("en-CA"), future: d > now };
  });
  return (
    <>
      <div className="sdx-cal" aria-hidden>
        {cells.map((c, i) => {
          const v = results.get(c.key);
          return <i key={c.key} data-tone={v === undefined ? undefined : v > 0 ? "win" : v < 0 ? "bad" : "ok"} data-future={c.future} style={{ animationDelay: `${i * 16}ms` }} />;
        })}
      </div>
      <p className="sdx-caption">Last five weeks</p>
      <Pair a={[String(p.green), "green days in total", "win"]} b={[String(p.red), "red days in total", "bad"]} />
      <Rows rows={[["Green days in a row", String(p.streak), p.streak ? "win" : undefined], ["Days traded", String(p.days.length)]]} />
    </>
  );
}

function ConsistencyDetail({ p }: { p: Performance }) {
  const last = p.days.slice(-14);
  const top = Math.max(1, ...last.map(([, v]) => Math.abs(v)));
  return (
    <>
      <svg className="sdx-art" viewBox="0 0 196 90" aria-hidden>
        <path d="M0 45H196" className="sdx-zero" />
        {last.map(([day, v], i) => {
          const h = Math.max(2, (Math.abs(v) / top) * 42);
          return <rect key={day} className="sdx-col" x={i * 14 + 2} y={v >= 0 ? 45 - h : 45} width="10" height={h} rx="3" data-tone={v === p.best && v > 0 ? "warn" : v > 0 ? "win" : "bad"} style={{ animationDelay: `${i * 35}ms` }} />;
        })}
      </svg>
      <p className="sdx-caption">Daily results, best day in gold</p>
      <Pair a={[pct(p.bestShare), "of profit from one day", "warn"]} b={[usd(p.best), "best day"]} />
      <Rows rows={[["Net profit", signed(p.net), p.net > 0 ? "win" : p.net < 0 ? "bad" : undefined]]} />
      <p className="sdx-note">The smaller the share, the steadier the account. Some firms cap it, so check your firm's rule.</p>
    </>
  );
}

const OPEN_KEY = "realm:docks-open";
/** How far the grab bar travels between shut and open; the same distance as in styles.css. */
const GRIP_TRAVEL_REM = 2;

export function DockTrackers() {
  const { account, others, trades } = useTracked();
  const [drawer, setDrawer] = useState<Record<Side, boolean>>({ left: false, right: false });
  const [card, setCard] = useState<Kind | null>(null);
  // the card keeps showing what it showed while it slides away
  const [shownCard, setShownCard] = useState<Record<Side, Kind>>({ left: "eval", right: "winrate" });
  const state = useMemo(() => (hasRules(account) ? computeRuleState(account, trades) : null), [account, trades]);
  const own = useMemo(() => (account ? trades.filter((t) => t.accountId === account.id) : trades), [account, trades]);
  const perf = useMemo(() => tradeStats(own), [own]);

  // while the bar is being dragged, p is how far out the drawer is (0..1) and it follows the mouse
  const [drag, setDrag] = useState<{ side: Side; p: number } | null>(null);
  const grab = useRef<{ x: number; from: number; travel: number; p: number; moved: boolean } | null>(null);
  const gripHandlers = (s: Side) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault(); // no text selection while pulling
      e.currentTarget.setPointerCapture(e.pointerId);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const from = drawer[s] ? 1 : 0;
      grab.current = { x: e.clientX, from, travel: GRIP_TRAVEL_REM * rem, p: from, moved: false };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => {
      const g = grab.current;
      if (!g) return;
      const dx = (e.clientX - g.x) * (s === "left" ? 1 : -1);
      if (!g.moved && Math.abs(dx) < 4) return;
      g.moved = true;
      g.p = clamp(g.from + dx / g.travel);
      setDrag({ side: s, p: g.p });
    },
    onPointerUp: () => {
      const g = grab.current;
      if (!g) return;
      grab.current = null;
      setDrag(null);
      // a plain click flips it; a pull counts once it has gone a third of the way
      if (!g.moved) setOpen(s, !drawer[s]);
      else if ((g.p > (g.from ? 2 / 3 : 1 / 3)) !== drawer[s]) setOpen(s, !drawer[s]);
    },
    onPointerCancel: () => { grab.current = null; setDrag(null); },
    // Enter or Space: a click with no mouse behind it
    onClick: (e: { detail: number }) => { if (e.detail === 0) setOpen(s, !drawer[s]); },
  });

  // a dock left open stays open on the next visit (only a convenience, so storage may be missing)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPEN_KEY) ?? "";
      setDrawer({ left: saved.includes("left"), right: saved.includes("right") });
    } catch { /* storage unavailable */ }
  }, []);

  const setOpen = (s: Side, open: boolean) => {
    const next = { ...drawer, [s]: open };
    setDrawer(next);
    setCard(null);
    try { localStorage.setItem(OPEN_KEY, (["left", "right"] as const).filter((k) => next[k]).join(",")); } catch { /* storage unavailable */ }
  };

  useEffect(() => {
    if (!card) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setCard(null); };
    const press = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".sdx")) setCard(null); };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", press);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("pointerdown", press); };
  }, [card]);

  const side = (s: Side) => {
    const meters = s === "left" ? evalMeters(state) : habitMeters(perf);
    const open = drawer[s];
    const meter = meters.find((m) => m.kind === shownCard[s]) ?? meters[0];
    const detail = open && card === meter.kind;

    const body = () => {
      const on = detail;
      if (meter.value !== undefined) {
        if (meter.kind === "winrate") return <WinRateDetail p={perf} />;
        if (meter.kind === "days") return <DaysDetail p={perf} />;
        if (meter.kind === "consistency") return <ConsistencyDetail p={perf} />;
        if (state && account) {
          if (meter.kind === "eval") return <EvalDetail state={state} trades={trades} account={account} on={on} />;
          if (meter.kind === "maxloss") return <MaxLossDetail state={state} on={on} />;
          return <DailyDetail state={state} trades={own} on={on} />;
        }
      }
      const nothing = s === "right"
        ? meter.kind === "consistency" && perf.sorted.length ? "Consistency is measured once the account is in profit." : "Log a trade and this starts counting."
        : account && state
          ? meter.kind === "eval" ? "This account has no profit target to pass." : meter.kind === "maxloss" ? "This account has no max loss limit." : "This account has no daily loss limit."
          : "Choose an account with evaluation rules.";
      return (
        <div className="sdx-empty">
          <p>{nothing}</p>
          {s === "left" && others.filter((a) => a.id !== account?.id).map((a) => (
            <button key={a.id} type="button" tabIndex={detail ? 0 : -1} onClick={() => setActiveAccountId(a.id)}>{a.name}</button>
          ))}
          {s === "left" && others.length === 0 && <p>Create a prop firm evaluation from the account menu and it will be tracked here.</p>}
        </div>
      );
    };

    return (
      <div key={s} className={`sdx sdx-${s}`} data-open={open} data-detail={detail} data-drag={drag?.side === s || undefined} style={drag?.side === s ? ({ "--p": drag.p } as CSSProperties) : undefined}>
        <button type="button" className="sdx-grip" aria-expanded={open} aria-label={`${open ? "Close" : "Open"} ${s === "left" ? "evaluation" : "trading"} trackers`} {...gripHandlers(s)} />

        <div className="sdx-drawer">
          <svg className="sdx-shell" viewBox={`0 0 ${DRAWER.width} ${DRAWER.height}`} aria-hidden focusable="false">
            <DockArt shape={DRAWER} side={s} />
            <path className="sd-arc" d="M272 2129A196 156 0 0 1 427 2243" transform={s === "left" ? `matrix(-1 0 0 1 ${DRAWER.width} 0)` : undefined} />
          </svg>
          <div className="sdx-meters">
            {meters.map((m, i) => (
              <button
                key={m.kind}
                type="button"
                className="sdx-meter"
                data-hue={m.hue}
                style={{ transitionDelay: open ? `${180 + i * 90}ms` : "0ms" }}
                tabIndex={open ? 0 : -1}
                aria-expanded={card === m.kind}
                aria-label={`${m.title}: ${pct(m.value)}`}
                title={m.title}
                onClick={() => {
                  setShownCard((v) => ({ ...v, [s]: m.kind }));
                  setCard(card === m.kind ? null : m.kind);
                }}
              >
                <Ring meter={m} on={open} />
                <b className="metric-num">{pct(m.value)}</b>
              </button>
            ))}
          </div>
        </div>

        <section className="sdx-card" aria-label={meter.title} aria-hidden={!detail}>
          <header>
            {s === "left" && account?.firm ? <FirmMark id={account.firm} size={28} /> : null}
            <div>
              <h3>{meter.title}</h3>
              <p>{account ? account.name : "All accounts"}</p>
            </div>
            <button type="button" className="sdx-close" tabIndex={detail ? 0 : -1} aria-label="Close" onClick={() => setCard(null)}>
              <svg viewBox="0 0 16 16" aria-hidden><path d="M4 4L12 12M12 4L4 12" /></svg>
            </button>
          </header>
          {/* remounted on each opening, so figures and drawings animate in again */}
          <div key={meter.kind}>{body()}</div>
        </section>
      </div>
    );
  };

  return <>{(["left", "right"] as const).map(side)}</>;
}
