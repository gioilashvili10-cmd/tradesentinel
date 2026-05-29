import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  PSYCH_TAGS,
  SESSIONS,
  type Direction,
  type Emotion,
  type PsychTag,
  type Session,
  type Trade,
  type TradeStatus,
} from "@/lib/trades";
import { Plus } from "lucide-react";
import { ChartUpload } from "./ChartUpload";

interface Props {
  onAdd: (trade: Trade) => void;
}

const EMOTIONS: Emotion[] = ["Patient", "Disciplined", "Confident", "FOMO", "Anxious", "Greedy"];

export function AddTradeForm({ onAdd }: Props) {
  const [datetime, setDatetime] = useState(() => new Date().toISOString().slice(0, 16));
  const [ticker, setTicker] = useState("");
  const [direction, setDirection] = useState<Direction>("Long");
  const [status, setStatus] = useState<TradeStatus>("Win");
  const [risked, setRisked] = useState("");
  const [returned, setReturned] = useState("");
  const [notes, setNotes] = useState("");
  const [emotion, setEmotion] = useState<Emotion>("Disciplined");
  const [chartImage, setChartImage] = useState<string | undefined>();
  const [entryTime, setEntryTime] = useState("");
  const [exitTime, setExitTime] = useState("");
  const [session, setSession] = useState<Session>("London");
  const [psychTags, setPsychTags] = useState<PsychTag[]>([]);
  const [chartUrl, setChartUrl] = useState("");

  function reset() {
    setTicker("");
    setRisked("");
    setReturned("");
    setNotes("");
    setStatus("Win");
    setDirection("Long");
    setEmotion("Disciplined");
    setChartImage(undefined);
    setEntryTime("");
    setExitTime("");
    setSession("London");
    setPsychTags([]);
    setChartUrl("");
    setDatetime(new Date().toISOString().slice(0, 16));
  }

  function togglePsych(tag: PsychTag) {
    setPsychTags((prev) => (prev.includes(tag) ? prev.filter((p) => p !== tag) : [...prev, tag]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) return toast.error("Ticker is required");
    const r = parseFloat(risked);
    const ret = parseFloat(returned);
    if (Number.isNaN(r) || r < 0) return toast.error("Enter a valid risked amount");
    if (Number.isNaN(ret)) return toast.error("Enter a valid return amount");
    let signed = ret;
    if (status === "Win") signed = Math.abs(ret);
    else if (status === "Loss") signed = -Math.abs(ret);
    else signed = 0;

    onAdd({
      id: crypto.randomUUID(),
      datetime,
      ticker: ticker.trim().toUpperCase(),
      direction,
      status,
      risked: r,
      returned: signed,
      notes: notes.trim() || undefined,
      emotion,
      chartImage,
      entryTime: entryTime || undefined,
      exitTime: exitTime || undefined,
      session,
      psychTags: psychTags.length ? psychTags : undefined,
      chartUrl: chartUrl.trim() || undefined,
    });
    toast.success("Trade logged");
    reset();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="datetime">Date / Time</Label>
          <Input id="datetime" type="datetime-local" value={datetime} onChange={(e) => setDatetime(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ticker">Asset / Ticker</Label>
          <Input id="ticker" placeholder="EURUSD, BTC, AAPL" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={16} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="entryTime">Entry Time</Label>
          <Input id="entryTime" type="time" value={entryTime} onChange={(e) => setEntryTime(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="exitTime">Exit Time</Label>
          <Input id="exitTime" type="time" value={exitTime} onChange={(e) => setExitTime(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Trading Session</Label>
          <Select value={session} onValueChange={(v) => setSession(v as Session)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {SESSIONS.map((s) => (
                <SelectItem key={s} value={s}>{s} Session</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Direction</Label>
          <Select value={direction} onValueChange={(v) => setDirection(v as Direction)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Long">Long</SelectItem>
              <SelectItem value="Short">Short</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as TradeStatus)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Win">Win</SelectItem>
              <SelectItem value="Loss">Loss</SelectItem>
              <SelectItem value="Break-Even">Break-Even</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="risked">Risked Amount ($)</Label>
          <Input id="risked" type="number" inputMode="decimal" step="0.01" placeholder="100" value={risked} onChange={(e) => setRisked(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="returned">Return Amount ($)</Label>
          <Input id="returned" type="number" inputMode="decimal" step="0.01" placeholder="250" value={returned} onChange={(e) => setReturned(e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="chartUrl">Chart Screenshot URL (TradingView / Lightshot)</Label>
          <Input id="chartUrl" type="url" placeholder="https://..." value={chartUrl} onChange={(e) => setChartUrl(e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Chart Screenshot Upload</Label>
          <ChartUpload value={chartImage} onChange={setChartImage} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Psychology Tags</Label>
          <div className="flex flex-wrap gap-2">
            {PSYCH_TAGS.map((tag) => {
              const active = psychTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => togglePsych(tag)}
                  className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-muted/40 text-foreground/70 hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Primary Emotion</Label>
          <div className="flex flex-wrap gap-2">
            {EMOTIONS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmotion(em)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  emotion === em
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-muted/40 text-foreground/70 hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">Setup / Strategy Notes</Label>
          <Textarea id="notes" placeholder="Order Block, Liquidity Sweep, Tape Reading..." value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={500} />
        </div>
      </div>
      <Button type="submit" className="w-full gap-2 font-semibold">
        <Plus className="h-4 w-4" /> Log Trade
      </Button>
    </form>
  );
}
