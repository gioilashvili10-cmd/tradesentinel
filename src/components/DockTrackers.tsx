import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, useLayoutEffect } from "react";
import { DockArt, drawerShape } from "@/components/DockArt";
import { getActiveAccountId, isAllAccounts, loadAccounts, onAccountsChange, setActiveAccountId, type Account } from "@/lib/accounts";
import { computeRuleState, hasRules, type RuleState } from "@/lib/account-rules";
import { loadTrades, type Trade } from "@/lib/trades";

/**
 * The trackers that live in the side docks. Each dock is a narrow drawer with three rings in it (left: the
 * evaluation and its limits, right: how you have been trading). Pulling the tab on its edge, or pressing a ring,
 * draws the dock itself out to show each ring's figures in detail beside it.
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

/* ── the pulled-out figures ── */

/** How much the account makes on a day that ends green, so a distance can be read as a number of days. */
function greenDay(trades: Trade[], accountId: string) {
  const green = byDay(trades.filter((t) => t.accountId === accountId)).filter(([, v]) => v > 0);
  return green.length ? green.reduce((s, [, v]) => s + v, 0) / green.length : 0;
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${usd(n)}`;
const signTone = (n: number): Tone | undefined => (n > 0 ? "win" : n < 0 ? "bad" : undefined);

type Cell = [label: string, value: ReactNode, tone?: Tone];

interface Stat {
  big: string;
  /** One word beside the headline, where the number alone would not say what it is. */
  note?: string;
  /** The headline in full, shown on hover. */
  caption: string;
  tone?: Tone;
  /** The bar under the headline, 0..1. */
  level: number;
  cells: Cell[];
}

function evalStat(kind: Kind, state: RuleState, trades: Trade[], account: Account): Stat {
  if (kind === "eval") {
    const left = Math.max(0, state.target - state.profit);
    const avg = greenDay(trades, account.id);
    const passed = state.profit >= state.target && !state.breached;
    return {
      big: state.breached ? "Failed" : passed ? "Passed" : usd(left),
      note: state.breached || passed ? undefined : "to go",
      caption: state.breached ? "loss limit hit" : passed ? "target reached" : "left until passed",
      tone: state.breached ? "bad" : passed ? "win" : undefined,
      level: state.progress,
      cells: [
        ["Profit", signed(state.profit), signTone(state.profit)],
        ["Target", usd(state.target)],
        ["Avg day", avg > 0 ? usd(avg) : "—"],
        ["Days left", avg > 0 && left > 0 && !state.breached ? Math.ceil(left / avg) : "—"],
      ],
    };
  }
  if (kind === "maxloss") {
    const level = clamp(state.buffer / state.mll);
    const tone: Tone = state.breached || level < 0.25 ? "bad" : level < 0.5 ? "warn" : "win";
    return {
      big: usd(Math.max(0, state.buffer)),
      note: "left",
      caption: "you can still lose",
      tone,
      level,
      cells: [
        ["Limit", usd(state.mll)],
        ["Used", usd((1 - level) * state.mll)],
        ["Fails", usd(state.floor)],
        ["Equity", usd(state.equity)],
      ],
    };
  }
  const left = Math.max(0, state.dll + Math.min(0, state.todayPnL));
  const today = new Date().toLocaleDateString("en-CA");
  const count = trades.filter((t) => t.accountId === account.id && new Date(t.datetime).toLocaleDateString("en-CA") === today).length;
  return {
    big: usd(left),
    note: "left",
    caption: state.dllBreached ? "limit hit: stop for today" : "left to lose today",
    tone: state.dllUsed > 0.75 ? "bad" : "win",
    level: 1 - state.dllUsed,
    cells: [
      ["Limit", usd(state.dll)],
      ["Used", `${Math.round(clamp(state.dllUsed) * 100)}%`],
      ["Today", signed(state.todayPnL), signTone(state.todayPnL)],
      ["Trades", count],
    ],
  };
}

function habitStat(kind: Kind, p: Performance): Stat {
  if (kind === "winrate") {
    const lost = -p.avgLoss * p.losses;
    return {
      big: pct(p.winRate),
      caption: `${p.wins} won · ${p.losses} lost`,
      level: p.winRate ?? 0,
      cells: [
        ["Avg W", p.wins ? signed(p.avgWin) : "—", "win"],
        ["Avg L", p.losses ? usd(p.avgLoss) : "—", "bad"],
        ["W/L", p.wins && p.losses ? `${(p.avgWin / -p.avgLoss).toFixed(2)}×` : "—"],
        ["PF", lost > 0 ? ((p.avgWin * p.wins) / lost).toFixed(2) : "—"],
      ],
    };
  }
  if (kind === "days") {
    const worst = p.days.reduce((m, [, v]) => Math.min(m, v), 0);
    return {
      big: pct(p.greenShare),
      caption: `${p.green} green · ${p.red} red`,
      level: p.greenShare ?? 0,
      cells: [
        ["Days", p.days.length],
        ["Streak", p.streak, p.streak ? "win" : undefined],
        ["Best", p.best > 0 ? signed(p.best) : "—", "win"],
        ["Worst", worst < 0 ? usd(worst) : "—", "bad"],
      ],
    };
  }
  const recent = p.days.slice(-5).reduce((s, [, v]) => s + v, 0);
  return {
    big: pct(p.bestShare),
    caption: "of profit from one day",
    level: p.bestShare ?? 0,
    cells: [
      ["Net", signed(p.net), signTone(p.net)],
      ["Best", p.best > 0 ? usd(p.best) : "—"],
      ["Avg", p.days.length ? signed(p.net / p.days.length) : "—", signTone(p.net)],
      ["5 days", p.days.length ? signed(recent) : "—", signTone(recent)],
    ],
  };
}

/** Five-figure amounts and up read as $150K / $145.5K in the small cells, so a row never runs out of room. */
const compact = (v: ReactNode) => typeof v === "string"
  ? v.replace(/\$(\d{2,3}(?:,\d{3})+)(?:\.\d+)?/g, (full, int) => {
      const n = Number(int.replace(/,/g, ""));
      return n >= 10000 ? `$${+(n / 1000).toFixed(1)}K` : full;
    })
  : v;

function StatBlock({ meter, stat, empty }: { meter: Meter; stat: Stat | null; empty: ReactNode }) {
  return (
    <section className="sdx-stat" data-hue={meter.hue} aria-label={meter.title}>
      <header className="sdx-head" title={stat?.caption}>
        <h3>{meter.title}</h3>
        {stat && (
          <p>
            <b className="metric-num" data-tone={stat.tone}>{stat.big}</b>
            {stat.note && <span>{stat.note}</span>}
          </p>
        )}
      </header>
      {stat ? (
        <>
          <div className="sdx-bar"><i style={{ transform: `scaleX(${clamp(stat.level)})` }} /></div>
          <dl className="sdx-cells">
            {stat.cells.map(([label, value, tone]) => (
              <div key={label} title={typeof value === "string" ? value : undefined}><dt>{label}</dt><dd data-tone={tone}>{compact(value)}</dd></div>
            ))}
          </dl>
        </>
      ) : (
        <div className="sdx-empty">{empty}</div>
      )}
    </section>
  );
}

/* ── the dock itself ── */

// sizes in rem: the width of the narrow drawer as it rests, and how much further it comes when pulled out
const NARROW = 3.25, GROW_X = 11.5;
const UNIT = NARROW / 480; // rem per drawing unit of the shape

/**
 * Glides to `target` (0..1) on a critically damped spring, or sits exactly on `held` while the mouse is holding it.
 * The spring sets off gently, lands without a bounce, and picks up the hand's own speed when a drag is let go.
 */
function useGlide(target: number, held: number | null, stiffness = 9) {
  const [p, setP] = useState(0);
  const pos = useRef(0), speed = useRef(0), heldAt = useRef(0);
  useEffect(() => {
    const put = (v: number) => { pos.current = v; setP(v); };
    if (held !== null) {
      const t = performance.now(), dt = (t - heldAt.current) / 1000;
      heldAt.current = t;
      speed.current = dt > 0 && dt < 0.1 ? Math.max(-4, Math.min(4, (held - pos.current) / dt)) : 0;
      return put(held);
    }
    // a hand that rested before letting go passes no speed on
    if (performance.now() - heldAt.current < 80) heldAt.current = 0;
    else if (heldAt.current) { speed.current = 0; heldAt.current = 0; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { speed.current = 0; return put(target); }
    let raf = 0, last = 0;
    const tick = (now: number) => {
      // a slow frame slows the glide for a moment instead of making it leap
      const dt = last ? Math.min((now - last) / 1000, 1 / 24) : 1 / 60;
      last = now;
      const away = pos.current - target, carry = speed.current + stiffness * away, fade = Math.exp(-stiffness * dt);
      const left = (away + carry * dt) * fade;
      speed.current = (carry - stiffness * (away + carry * dt)) * fade;
      if (Math.abs(left) < 0.0015 && Math.abs(speed.current) < 0.02) { speed.current = 0; return put(target); }
      put(Math.max(0, target + left));
      raf = requestAnimationFrame(tick);
    };
    if (pos.current !== target || speed.current) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, held, stiffness]);
  return p;
}

type NubHandlers = Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onClick">;

function PullDock({ side, open, out, held, nub, meters, stats }: { side: Side; open: boolean; out: boolean; held: number | null; nub: NubHandlers; meters: ReactNode; stats: ReactNode }) {
  const p = useGlide(out ? 1 : 0, held);
  const width = NARROW + GROW_X * p;
  const shape = drawerShape((GROW_X * p) / UNIT, clamp(p));
  const edge = side === "left" ? "left" : "right";
  // the page moves over by exactly as much as the dock has come out, and spreads back as it goes in
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = root.current?.closest<HTMLElement>(".sd-room");
    if (!room) return;
    // written on just the two boxes that move: an inherited variable would restyle the whole page on every frame
    for (const box of [room, room.querySelector<HTMLElement>(".sd-stretch")]) box?.style.setProperty(`--sd-push-${side}`, `${GROW_X * p}rem`);
  }, [p, side]);
  useLayoutEffect(() => {
    const room = root.current?.closest<HTMLElement>(".sd-room");
    return () => { for (const box of [room, room?.querySelector<HTMLElement>(".sd-stretch")]) box?.style.removeProperty(`--sd-push-${side}`); };
  }, [side]);
  return (
    <div ref={root} className={`sdx sdx-${side}`} data-open={open} data-out={out} data-drag={held !== null || undefined}>
      <div className="sdx-drawer" style={{ width: `${width}rem` }}>
        <svg className="sdx-shell" viewBox={`0 0 ${shape.width} ${shape.height}`} preserveAspectRatio="none" aria-hidden focusable="false">
          <DockArt shape={shape} side={side} />
        </svg>
        <div className="sdx-meters">{meters}</div>
        {/* the figures keep their size and slide out with the drawer's front edge */}
        <div className="sdx-stats" style={{ width: `${GROW_X * p}rem`, opacity: clamp((p - 0.25) / 0.6), visibility: p > 0.02 ? "visible" : "hidden" }} aria-hidden={!out}>
          <div style={{ width: `${GROW_X}rem` }}>{stats}</div>
        </div>
      </div>
      <button type="button" className="sdx-nub" style={{ [edge]: `${width}rem` }} aria-expanded={out} aria-label={`${out ? "Close" : "Open"} ${side === "left" ? "evaluation" : "trading"} details`} {...nub} />
    </div>
  );
}

export function DockTrackers() {
  const { account, others, trades } = useTracked();
  // turned on just after mounting, so the docks glide out of the edges and the rings fill as they arrive
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState<Record<Side, boolean>>({ left: false, right: false });
  const state = useMemo(() => (hasRules(account) ? computeRuleState(account, trades) : null), [account, trades]);
  const own = useMemo(() => (account ? trades.filter((t) => t.accountId === account.id) : trades), [account, trades]);
  const perf = useMemo(() => tradeStats(own), [own]);

  useEffect(() => {
    const t = setTimeout(() => setOpen(true), 250);
    return () => clearTimeout(t);
  }, []);

  // while the tab is being dragged, p (0..1) follows the mouse
  const [drag, setDrag] = useState<{ side: Side; p: number } | null>(null);
  const grab = useRef<{ x: number; from: number; travel: number; p: number; moved: boolean } | null>(null);
  const pull = (s: Side, out: boolean) => setWide((w) => ({ ...w, [s]: out }));
  const nubHandlers = (s: Side): NubHandlers => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault(); // no text selection while pulling
      e.currentTarget.setPointerCapture(e.pointerId);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const from = wide[s] ? 1 : 0;
      // the dock's edge stays under the mouse
      grab.current = { x: e.clientX, from, travel: GROW_X * rem, p: from, moved: false };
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
      // a plain click flips it; a pull counts once it has gone a quarter of the way
      pull(s, g.moved ? g.p > (g.from ? 0.75 : 0.25) : !g.from);
    },
    onPointerCancel: () => { grab.current = null; setDrag(null); },
    // Enter or Space: a click with no mouse behind it
    onClick: (e) => { if (e.detail === 0) pull(s, !wide[s]); },
  });

  // a pulled dock stays out while the page beside it is used; Escape puts both back
  useEffect(() => {
    if (!wide.left && !wide.right) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) setWide({ left: false, right: false }); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [wide]);

  const side = (s: Side) => {
    const meters = s === "left" ? evalMeters(state) : habitMeters(perf);
    const out = open && wide[s];

    const empty = (meter: Meter, first: boolean) => {
      const nothing = s === "right"
        ? meter.kind === "consistency" && perf.sorted.length ? "Consistency is measured once the account is in profit." : "Log a trade and this starts counting."
        : account && state
          ? meter.kind === "eval" ? "This account has no profit target to pass." : meter.kind === "maxloss" ? "This account has no max loss limit." : "This account has no daily loss limit."
          : "Choose an account with evaluation rules.";
      const choose = s === "left" && first ? others.filter((a) => a.id !== account?.id).slice(0, 2) : [];
      return (
        <>
          <p>{s === "left" && first && others.length === 0 ? "Create a prop firm evaluation in the account menu." : nothing}</p>
          {choose.length > 0 && (
            <div>
              {choose.map((a) => (
                <button key={a.id} type="button" tabIndex={out ? 0 : -1} onClick={() => setActiveAccountId(a.id)}>{a.name}</button>
              ))}
            </div>
          )}
        </>
      );
    };

    return (
      <PullDock
        key={s}
        side={s}
        open={open}
        out={out}
        held={drag?.side === s ? drag.p : null}
        nub={nubHandlers(s)}
        meters={meters.map((m, i) => (
          <button
            key={m.kind}
            type="button"
            className="sdx-meter"
            data-hue={m.hue}
            style={{ transitionDelay: open ? `${180 + i * 90}ms` : "0ms" }}
            tabIndex={open ? 0 : -1}
            aria-expanded={out}
            aria-label={`${m.title}: ${pct(m.value)}`}
            title={m.title}
            onClick={() => pull(s, !wide[s])}
          >
            <Ring meter={m} on={open} />
            <b className="metric-num">{pct(m.value)}</b>
          </button>
        ))}
        stats={meters.map((m, i) => (
          <StatBlock
            key={m.kind}
            meter={m}
            stat={m.value === undefined ? null : s === "right" ? habitStat(m.kind, perf) : state && account ? evalStat(m.kind, state, trades, account) : null}
            empty={empty(m, i === 0)}
          />
        ))}
      />
    );
  };

  return <>{(["left", "right"] as const).map(side)}</>;
}
