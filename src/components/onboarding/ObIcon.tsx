import {
  ArrowLeftRight, Bitcoin, Building2, CalendarClock, Gauge, Layers, MessagesSquare, MoreHorizontal, PieChart,
  Repeat, SearchCheck, ShieldCheck, Sparkles, Sprout, Users, type LucideIcon,
} from "lucide-react";
import { platformFor } from "@/lib/platforms";

/* The little picture on each answer: the real logo where the answer is a brand, a plain symbol otherwise. */

const GOOGLE =
  "M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z";

const SYMBOLS: Record<string, LucideIcon> = {
  "discovery_source:ai": Sparkles,
  "discovery_source:friend": Users,
  "discovery_source:community": MessagesSquare,
  "discovery_source:other": MoreHorizontal,
  "markets:futures": CalendarClock,
  "markets:forex": ArrowLeftRight,
  "markets:stocks": Building2,
  "markets:crypto": Bitcoin,
  "markets:options": Layers,
  "markets:other": MoreHorizontal,
  "platforms:other": MoreHorizontal,
  "goals:discipline": ShieldCheck,
  "goals:performance": Gauge,
  "goals:mistakes": SearchCheck,
  "goals:statistics": PieChart,
  "goals:consistency": Repeat,
  "goals:habits": Sprout,
};

const LEVELS = ["just_started", "lt_6m", "6_12m", "1_2y", "2_5y", "5y_plus"];

export function ObIcon({ question, id }: { question: string; id: string }) {
  if (question === "experience_level") {
    // how far along: that many of six steps lit
    const level = LEVELS.indexOf(id) + 1;
    return (
      <span className="ob-ico" aria-hidden>
        <svg viewBox="0 0 24 24">
          {LEVELS.map((_, i) => (
            <rect key={i} x={1.6 + i * 3.7} y={17 - i * 2.4} width={2.4} height={4 + i * 2.4} rx={1.2} fill="currentColor" opacity={i < level ? 1 : 0.2} />
          ))}
        </svg>
      </span>
    );
  }
  const Symbol = SYMBOLS[`${question}:${id}`];
  if (Symbol) return <span className="ob-ico" aria-hidden><Symbol strokeWidth={1.8} /></span>;

  const brand = platformFor(`p-${id}`);
  const path = id === "google" ? GOOGLE : brand?.path;
  if (brand?.img) return <span className="ob-ico is-picture" aria-hidden><img src={brand.img} alt="" draggable={false} /></span>;
  if (path) return <span className="ob-ico" aria-hidden><svg viewBox={brand?.box ?? "0 0 24 24"} fill="currentColor"><path d={path} /></svg></span>;
  return <span className="ob-ico is-letter" aria-hidden>{id.charAt(0).toUpperCase()}</span>;
}
