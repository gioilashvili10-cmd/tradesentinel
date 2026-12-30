/**
 * The little "Interval" box of the charts: start typing a number and it opens. "15" = minutes, "1h" = hours, "1D" = days,
 * "1W" = weeks, "1M" (capital) = months. Shared by the backtester and the Trade Log's chart; its look is in btCss.
 */
import { toast } from "@/lib/island-toast";

const UNITS: Record<string, [number, string]> = { "": [1, "minute"], m: [1, "minute"], h: [60, "hour"], H: [60, "hour"], d: [1440, "day"], D: [1440, "day"], w: [10080, "week"], W: [10080, "week"], M: [43200, "month"] };

/** What is in the box after a key that opens it or comes before it has taken focus: the 2nd digit adds to the first. */
export const typeDigit = (current: string | null, key: string) => (current === null ? key : /^\d{1,3}$/.test(current) ? current + key : current);

export function IntervalPrompt({ value, onChange, onClose, onPick }: { value: string; onChange: (v: string) => void; onClose: () => void; onPick: (minutes: number) => void }) {
  const m = /^(\d{1,4})([a-zA-Z]?)$/.exec(value);
  const unit = m ? UNITS[m[2]] : undefined;
  const n = m ? Number(m[1]) : 0;
  const mins = unit && n > 0 ? n * unit[0] : null;
  const label = mins && unit ? `${n} ${unit[1]}${n === 1 ? "" : "s"}` : null;
  const submit = () => {
    if (mins) {
      onPick(mins);
      onClose();
    } else toast.error("Type a number, then m, h, D, W or M.");
  };
  return (
    <div className="bt-prompt-back" onPointerDown={onClose}>
      <form className="bt-prompt" onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="bt-prompt-h"><span>Interval</span><span>Enter ↵</span></div>
        <input autoFocus aria-label="Interval" value={value} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="text" name="bt-interval"
          // the first key that opened this box is already in the field: keep typing AFTER it, never before
          onFocus={(e) => { const el = e.currentTarget; const len = el.value.length; requestAnimationFrame(() => { try { el.setSelectionRange(len, len); } catch { /* ignore */ } }); }}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9a-zA-Z]/g, "");
            const digits = v.match(/^\d{0,4}/)?.[0] ?? "";
            const rest = v.slice(digits.length, digits.length + 1);
            onChange(digits + (rest && /[mhdwMHDW]/.test(rest) ? rest : ""));
          }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }} />
        <div className="bt-prompt-l" style={{ opacity: label ? 0.9 : 0.4 }}>{label ?? "e.g. 5, 15, 1h, 4h, 1D"}</div>
        <div style={{ display: "flex", gap: 5, marginTop: 10 }}>
          {["m", "h", "D", "W", "M"].map((x) => (
            <button key={x} type="button" className="bt-unit" onClick={() => onChange((value.replace(/[^0-9]/g, "") || "1") + x)}>{x}</button>
          ))}
        </div>
      </form>
    </div>
  );
}
