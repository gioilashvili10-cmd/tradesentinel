import { loadTrades } from "./trades";
import { nsGet, nsSet } from "./storage";

/* ---------- Breathing sessions ---------- */
const BREATH_KEY = "trading-journal-breath-count-v1";

export function recordBreathingSession() {
  if (typeof window === "undefined") return;
  const n = getBreathingSessions() + 1;
  nsSet(BREATH_KEY, String(n));
  window.dispatchEvent(new Event("stats-change"));
}

export function getBreathingSessions(): number {
  if (typeof window === "undefined") return 0;
  return Number(nsGet(BREATH_KEY) || 0);
}

/* ---------- Pre-market checklist streak ---------- */
const RULES_STREAK_KEY = "trading-journal-rules-streak-v1";
interface StreakState {
  streak: number;
  lastDate: string;
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function getRulesStreak(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = nsGet(RULES_STREAK_KEY);
    if (!raw) return 0;
    const s = JSON.parse(raw) as StreakState;
    if (s.lastDate !== todayKey() && s.lastDate !== yesterdayKey()) return 0;
    return s.streak;
  } catch {
    return 0;
  }
}

export function recordRulesCompletedToday() {
  if (typeof window === "undefined") return;
  const today = todayKey();
  const yesterday = yesterdayKey();
  let prev: StreakState | null = null;
  try {
    const raw = nsGet(RULES_STREAK_KEY);
    if (raw) prev = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  if (prev?.lastDate === today) return;
  const streak = prev?.lastDate === yesterday ? prev.streak + 1 : 1;
  nsSet(RULES_STREAK_KEY, JSON.stringify({ streak, lastDate: today }));
  window.dispatchEvent(new Event("stats-change"));
}

/* ---------- Achievements & level ---------- */
export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progress: number;
  current: number;
  target: number;
}

export interface LevelInfo {
  level: number;
  title: string;
  xp: number;
  nextLevelAt: number;
  progress: number;
}

const LEVEL_TITLES = [
  "Curious Observer",
  "Apprentice Trader",
  "Disciplined Trader",
  "Risk Strategist",
  "Edge Architect",
  "Market Sentinel",
];

export function computeStats() {
  const trades = loadTrades();
  const breathing = getBreathingSessions();
  const rulesStreak = getRulesStreak();

  const losses = trades.filter((t) => t.status === "Loss");
  const riskRespected =
    trades.length >= 5 && losses.every((t) => Math.abs(t.returned) <= t.risked + 0.0001);

  const achievements: Achievement[] = [
    {
      id: "first-brick",
      title: "First Brick",
      description: "Log 10 trades in your journal",
      current: trades.length,
      target: 10,
      progress: Math.min(1, trades.length / 10),
      unlocked: trades.length >= 10,
    },
    {
      id: "zen-master",
      title: "Zen Master",
      description: "Use the breathing tool 5 times",
      current: breathing,
      target: 5,
      progress: Math.min(1, breathing / 5),
      unlocked: breathing >= 5,
    },
    {
      id: "rule-follower",
      title: "Rule Follower",
      description: "Complete the pre-market checklist 5 days in a row",
      current: rulesStreak,
      target: 5,
      progress: Math.min(1, rulesStreak / 5),
      unlocked: rulesStreak >= 5,
    },
    {
      id: "risk-manager",
      title: "Risk Manager",
      description: "No single loss exceeds your defined risk (min 5 trades)",
      current: riskRespected ? 1 : 0,
      target: 1,
      progress: riskRespected ? 1 : Math.min(1, trades.length / 5) * 0.5,
      unlocked: riskRespected,
    },
  ];

  const xp =
    trades.length * 10 +
    breathing * 5 +
    rulesStreak * 20 +
    achievements.filter((a) => a.unlocked).length * 50;

  const levelSize = 200;
  const level = Math.min(LEVEL_TITLES.length, Math.floor(xp / levelSize) + 1);
  const xpInLevel = xp - (level - 1) * levelSize;
  const nextLevelAt = levelSize;
  const levelInfo: LevelInfo = {
    level,
    title: LEVEL_TITLES[level - 1],
    xp: xpInLevel,
    nextLevelAt,
    progress: Math.min(1, xpInLevel / nextLevelAt),
  };

  return { achievements, levelInfo, totals: { trades: trades.length, breathing, rulesStreak } };
}
