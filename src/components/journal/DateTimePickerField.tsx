import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

interface Props {
  /** ISO datetime-local string e.g. "2026-05-30T14:25" */
  value: string;
  onChange: (v: string) => void;
  className?: string;
}

function toLocalIso(date: Date, time: string): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}T${time}`;
}

function pad(n: number) {
  return String(Math.max(0, Math.min(99, n))).padStart(2, "0");
}

function clampHour(n: number) {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(23, n));
}

function clampMinute(n: number) {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(59, n));
}

/** Custom 24-hour HH:MM picker — no native time input, no AM/PM. */
function TimePicker24({
  value,
  onChange,
}: {
  value: string; // "HH:MM"
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hh, setHh] = useState(value.slice(0, 2));
  const [mm, setMm] = useState(value.slice(3, 5));
  const hhRef = useRef<HTMLInputElement>(null);
  const mmRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHh(value.slice(0, 2));
    setMm(value.slice(3, 5));
  }, [value]);

  const commit = (h: string, m: string) => {
    const hClean = pad(clampHour(parseInt(h || "0", 10)));
    const mClean = pad(clampMinute(parseInt(m || "0", 10)));
    setHh(hClean);
    setMm(mClean);
    onChange(`${hClean}:${mClean}`);
  };

  const adjust = (which: "h" | "m", delta: number) => {
    if (which === "h") {
      const next = pad((clampHour(parseInt(hh || "0", 10)) + delta + 24) % 24);
      setHh(next);
      onChange(`${next}:${mm}`);
    } else {
      const next = pad((clampMinute(parseInt(mm || "0", 10)) + delta + 60) % 60);
      setMm(next);
      onChange(`${hh}:${next}`);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="metric-num w-28 justify-center gap-2 border-border/60 bg-background/60 font-mono text-xs tabular-nums"
        >
          <Clock className="h-3.5 w-3.5 text-primary" />
          {hh}:{mm}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-auto rounded-md border-primary/30 bg-background p-3 shadow-[0_0_1.875rem_rgba(var(--theme-ui-rgb),calc(0.1*var(--glow)))]"
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[0.625rem] font-semibold uppercase tracking-widest text-muted-foreground">
            24-Hour Time
          </div>
          <div className="text-[0.625rem] font-mono text-primary">HH:MM</div>
        </div>
        <div className="flex items-center gap-2">
          <TimeSpinner
            label="HH"
            value={hh}
            inputRef={hhRef}
            onChange={(v) => {
              const next = v.replace(/[^0-9]/g, "").slice(0, 2);
              setHh(next);
            }}
            onBlur={() => commit(hh, mm)}
            onStep={(d) => adjust("h", d)}
            max={23}
          />
          <div className="metric-num pb-4 font-mono text-2xl font-bold text-foreground/70">:</div>
          <TimeSpinner
            label="MM"
            value={mm}
            inputRef={mmRef}
            onChange={(v) => {
              const next = v.replace(/[^0-9]/g, "").slice(0, 2);
              setMm(next);
            }}
            onBlur={() => commit(hh, mm)}
            onStep={(d) => adjust("m", d)}
            max={59}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {["08:00", "09:30", "13:00", "15:30", "20:00"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                commit(t.slice(0, 2), t.slice(3, 5));
              }}
              className="metric-num rounded-md border border-border/60 bg-background/60 px-2 py-1 font-mono text-[0.625rem] text-foreground/80 transition-colors hover:border-primary/50 hover:text-primary"
            >
              {t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="ml-auto rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[0.625rem] font-semibold uppercase tracking-wider text-primary hover:bg-primary/20"
          >
            Done
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function TimeSpinner({
  label,
  value,
  inputRef,
  onChange,
  onBlur,
  onStep,
  max,
}: {
  label: string;
  value: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (v: string) => void;
  onBlur: () => void;
  onStep: (delta: number) => void;
  max: number;
}) {
  const replaceOnNextDigitRef = useRef(true);
  const valueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const updateValue = (next: string) => {
    valueRef.current = next;
    onChange(next);
  };

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={() => onStep(1)}
        className="rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:text-primary"
        aria-label={`Increase ${label}`}
      >
        ▲
      </button>
      <input
        ref={inputRef}
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={2}
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, "");
          updateValue(digits.slice(-2));
          replaceOnNextDigitRef.current = false;
        }}
        onBlur={() => {
          replaceOnNextDigitRef.current = true;
          onBlur();
        }}
        onFocus={(e) => {
          replaceOnNextDigitRef.current = true;
          e.currentTarget.select();
        }}
        onKeyDown={(e) => {
          if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
            e.preventDefault();
            const current = valueRef.current;
            const next = replaceOnNextDigitRef.current || current.length >= 2
              ? e.key
              : `${current}${e.key}`;
            replaceOnNextDigitRef.current = false;
            updateValue(next);
          } else if (e.key === "Backspace" || e.key === "Delete") {
            e.preventDefault();
            replaceOnNextDigitRef.current = false;
            updateValue("");
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            replaceOnNextDigitRef.current = true;
            onStep(1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            replaceOnNextDigitRef.current = true;
            onStep(-1);
          } else if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
        aria-label={`${label} 00-${pad(max)}`}
        className="metric-num h-12 w-14 rounded-md border border-border/60 bg-background/80 text-center font-mono text-2xl font-bold tabular-nums text-foreground outline-none transition-all focus:border-primary/60 focus:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]"
      />
      <button
        type="button"
        onClick={() => onStep(-1)}
        className="rounded-md px-2 py-0.5 text-xs text-muted-foreground hover:text-primary"
        aria-label={`Decrease ${label}`}
      >
        ▼
      </button>
      <div className="mt-0.5 text-[0.5625rem] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
    </div>
  );
}

export function DateTimePickerField({ value, onChange, className }: Props) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(value) : undefined;
  const time = value && value.length >= 16 ? value.slice(11, 16) : "09:30";

  return (
    <div className={cn("flex gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="flex-1 justify-start border-border/60 bg-background/60 font-mono text-xs"
          >
            <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
            {date ? format(date, "PPP") : "Pick a date"}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto rounded-md border-primary/30 bg-background p-0 shadow-[0_0_1.875rem_rgba(var(--theme-ui-rgb),calc(0.1*var(--glow)))]"
        >
          <Calendar
            mode="single"
            selected={date}
            onSelect={(d) => {
              if (d) onChange(toLocalIso(d, time));
              setOpen(false);
            }}
            initialFocus
            className="pointer-events-auto p-3"
          />
        </PopoverContent>
      </Popover>
      <TimePicker24
        value={time}
        onChange={(t) => onChange(date ? toLocalIso(date, t) : toLocalIso(new Date(), t))}
      />
    </div>
  );
}
