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
import type { Direction, Emotion, Trade, TradeStatus } from "@/lib/trades";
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

  function reset() {
    setTicker("");
    setRisked("");
    setReturned("");
    setNotes("");
    setStatus("Win");
    setDirection("Long");
    setEmotion("Disciplined");
    setChartImage(undefined);
    setDatetime(new Date().toISOString().slice(0, 16));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) {
      toast.error("Ticker is required");
      return;
    }
    const r = parseFloat(risked);
    const ret = parseFloat(returned);
    if (Number.isNaN(r) || r < 0) {
      toast.error("Enter a valid risked amount");
      return;
    }
    if (Number.isNaN(ret)) {
      toast.error("Enter a valid return amount");
      return;
    }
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
    });
    toast.success("Trade logged");
    reset();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="datetime">Date / Time</Label>
          <Input
            id="datetime"
            type="datetime-local"
            value={datetime}
            onChange={(e) => setDatetime(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ticker">Asset / Ticker</Label>
          <Input
            id="ticker"
            placeholder="EURUSD, BTC, AAPL"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            maxLength={16}
          />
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
          <Input
            id="risked"
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="100"
            value={risked}
            onChange={(e) => setRisked(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="returned">Return Amount ($)</Label>
          <Input
            id="returned"
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="250"
            value={returned}
            onChange={(e) => setReturned(e.target.value)}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Chart Screenshot</Label>
          <ChartUpload value={chartImage} onChange={setChartImage} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Psychology / Emotion</Label>
          <div className="flex flex-wrap gap-2">
            {EMOTIONS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmotion(em)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  emotion === em
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-muted/40 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">Setup / Strategy Notes</Label>
          <Textarea
            id="notes"
            placeholder="Order Block, Liquidity Sweep, Tape Reading..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={500}
          />
        </div>
      </div>
      <Button type="submit" className="w-full gap-2 font-semibold">
        <Plus className="h-4 w-4" /> Log Trade
      </Button>
    </form>
  );
}
