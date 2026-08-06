import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  /** 24h value "HH:MM" (may be empty) */
  value: string;
  onChange: (v: string) => void;
  className?: string;
  id?: string;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function parse24(v: string) {
  const h = Number.parseInt(v.slice(0, 2), 10);
  const m = Number.parseInt(v.slice(3, 5), 10);
  return {
    h: Number.isFinite(h) ? Math.max(0, Math.min(23, h)) : 9,
    m: Number.isFinite(m) ? Math.max(0, Math.min(59, m)) : 30,
  };
}

/** 12-hour display, AM/PM derived automatically from the stored 24h value. */
export function TimeField({ value, onChange, className, id }: Props) {
  const [open, setOpen] = useState(false);
  const { h, m } = parse24(value || "09:30");
  const meridiem = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;

  const [hText, setHText] = useState(pad(h12));
  const [mText, setMText] = useState(pad(m));
  const mmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHText(pad(h12));
    setMText(pad(m));
  }, [h12, m]);

  const commit = (nextH12: number, nextM: number, nextMeridiem: string) => {
    const base = ((nextH12 % 12) + 12) % 12;
    const h24 = nextMeridiem === "PM" ? base + 12 : base;
    onChange(`${pad(h24)}:${pad(((nextM % 60) + 60) % 60)}`);
  };

  const step = (which: "h" | "m", delta: number) => {
    if (which === "h") {
      const next = (h + delta + 24) % 24;
      onChange(`${pad(next)}:${pad(m)}`);
    } else {
      const nextM = m + delta;
      const carry = nextM < 0 ? -1 : nextM > 59 ? 1 : 0;
      onChange(`${pad((h + carry + 24) % 24)}:${pad(((nextM % 60) + 60) % 60)}`);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className={cn(
            "h-10 w-full justify-between border-border/60 bg-background/60 px-3 hover:border-primary/50",
            className,
          )}
        >
          <span className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-primary" />
            <span className="metric-num tabular-nums text-sm">
              {pad(h12)}:{pad(m)}
            </span>
            <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-primary">
              {meridiem}
            </span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto rounded-xl border-primary/25 bg-background/95 p-3 backdrop-blur-xl shadow-[0_0_40px_-8px_rgba(var(--theme-ui-rgb),0.35)]"
      >
        <div className="mb-2 flex items-center justify-between gap-6">
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Select time
          </span>
          <span className="metric-num text-[11px] text-primary">{pad(h)}:{pad(m)} · 24h</span>
        </div>

        <div className="flex items-end gap-2">
          <Spinner
            label="Hour"
            text={hText}
            onText={(v) => {
              setHText(v);
              if (v.length === 2) {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n)) {
                  commit(Math.max(1, Math.min(12, n)), m, meridiem);
                  mmRef.current?.select();
                }
              }
            }}
            onBlur={() => {
              const n = Number.parseInt(hText || "0", 10);
              commit(Number.isFinite(n) ? Math.max(1, Math.min(12, n)) : h12, m, meridiem);
            }}
            onStep={(d) => step("h", d)}
          />
          <div className="metric-num pb-7 text-2xl text-foreground/60">:</div>
          <Spinner
            label="Min"
            inputRef={mmRef}
            text={mText}
            onText={(v) => {
              setMText(v);
              if (v.length === 2) {
                const n = Number.parseInt(v, 10);
                if (Number.isFinite(n)) commit(h12, Math.min(59, n), meridiem);
              }
            }}
            onBlur={() => {
              const n = Number.parseInt(mText || "0", 10);
              commit(h12, Number.isFinite(n) ? Math.min(59, n) : m, meridiem);
            }}
            onStep={(d) => step("m", d)}
          />

          <div className="ml-1 flex flex-col gap-1 pb-6">
            {(["AM", "PM"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => commit(h12, m, p)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-[11px] font-bold tracking-wider transition-all",
                  meridiem === p
                    ? "border-primary/60 bg-primary/15 text-primary shadow-[0_0_16px_-4px_rgba(var(--theme-ui-rgb),0.6)]"
                    : "border-border/60 text-muted-foreground hover:text-foreground",
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {["08:30", "09:30", "13:00", "15:30", "20:00"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChange(t)}
              className="metric-num rounded-md border border-border/60 bg-background/60 px-2 py-1 text-[10px] text-foreground/80 transition-colors hover:border-primary/50 hover:text-primary"
            >
              {(() => {
                const p = parse24(t);
                const hh = p.h % 12 === 0 ? 12 : p.h % 12;
                return `${pad(hh)}:${pad(p.m)} ${p.h >= 12 ? "PM" : "AM"}`;
              })()}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="ml-auto rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary hover:bg-primary/20"
          >
            Done
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Spinner({
  label,
  text,
  onText,
  onBlur,
  onStep,
  inputRef,
}: {
  label: string;
  text: string;
  onText: (v: string) => void;
  onBlur: () => void;
  onStep: (delta: number) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => onStep(1)}
        aria-label={`Increase ${label}`}
        className="rounded-md px-2 text-xs text-muted-foreground hover:text-primary"
      >
        ▲
      </button>
      <input
        ref={inputRef}
        inputMode="numeric"
        maxLength={2}
        value={text}
        onChange={(e) => onText(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
        onBlur={onBlur}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onStep(1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onStep(-1);
          } else if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        aria-label={label}
        className="metric-num h-12 w-14 rounded-lg border border-border/60 bg-background/80 text-center text-2xl tabular-nums text-foreground outline-none transition-all focus:border-primary/60 focus:shadow-[0_0_18px_-4px_rgba(var(--theme-ui-rgb),0.5)]"
      />
      <button
        type="button"
        onClick={() => onStep(-1)}
        aria-label={`Decrease ${label}`}
        className="rounded-md px-2 text-xs text-muted-foreground hover:text-primary"
      >
        ▼
      </button>
      <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}
