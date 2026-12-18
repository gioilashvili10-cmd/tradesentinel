import { useState, useEffect } from "react";
import { Glyph } from "@/components/Glyph";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/island-toast";
import {
  PSYCH_TAGS,
  SESSIONS,
  detectSession,
  SESSION_WINDOWS_ET,
  TIMEFRAMES,
  knownStrategies,
  tradeStrategy,
  tradeTimeframe,
  withStrategyTimeframe,
  type Direction,
  type Emotion,
  type Session,
  type Trade,
  type TradeStatus,
} from "@/lib/trades";
import { loadAccounts, getLoggingAccountId, type Account } from "@/lib/accounts";
import { Check, Newspaper, Plus, X } from "lucide-react";
import { ChartUpload } from "./ChartUpload";
import { DateTimePickerField } from "./DateTimePickerField";
import { TimeField } from "./TimeField";

interface Props {
  /** When provided, the form pre-fills with this trade and submits as an update. */
  initial?: Trade;
  /** Optional pre-fill values for new trades (e.g., from a strategy template). Does not enable edit mode. */
  prefill?: Partial<Trade>;
  /** Single-trade create. */
  onAdd?: (trade: Trade) => void;
  /** Edit-mode update for a single trade. */
  onUpdate?: (trade: Trade) => void;
  /** Optional: copy-trading propagation across many accounts on create. */
  onAddMulti?: (trades: Trade[]) => void;
  submitLabel?: string;
}

/** Current wall-clock time as "YYYY-MM-DDTHH:MM" (local, not UTC — toISOString would be hours off). */
function localNowIso(): string {
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

const EMOTIONS: Emotion[] = ["Patient", "Disciplined", "Confident", "FOMO", "Anxious", "Greedy"];

export function AddTradeForm({ initial, prefill, onAdd, onUpdate, onAddMulti, submitLabel }: Props) {
  const isEdit = !!initial;


  const [datetime, setDatetime] = useState(
    () => initial?.datetime ?? prefill?.datetime ?? localNowIso(),
  );
  const [ticker, setTicker] = useState(initial?.ticker ?? prefill?.ticker ?? "");
  const [direction, setDirection] = useState<Direction>(initial?.direction ?? prefill?.direction ?? "Long");
  const [status, setStatus] = useState<TradeStatus>(initial?.status ?? prefill?.status ?? "Win");
  const [risked, setRisked] = useState(initial ? String(initial.risked) : prefill?.risked != null ? String(prefill.risked) : "");
  // Partials keep their sign when a trade is re-opened for editing, so a small
  // net loss is not silently flipped to a profit on the next save.
  const [returned, setReturned] = useState(
    initial
      ? String(initial.status === "Partials" ? initial.returned : Math.abs(initial.returned))
      : prefill?.returned != null
        ? String(prefill.status === "Partials" ? prefill.returned : Math.abs(prefill.returned))
        : "",
  );
  const [entryPrice, setEntryPrice] = useState(initial?.entryPrice != null ? String(initial.entryPrice) : prefill?.entryPrice != null ? String(prefill.entryPrice) : "");
  const [exitPrice, setExitPrice] = useState(initial?.exitPrice != null ? String(initial.exitPrice) : prefill?.exitPrice != null ? String(prefill.exitPrice) : "");
  const [quantity, setQuantity] = useState(initial?.quantity != null ? String(initial.quantity) : prefill?.quantity != null ? String(prefill.quantity) : "");
  const [notes, setNotes] = useState(initial?.notes ?? prefill?.notes ?? "");
  const [strategy, setStrategy] = useState(tradeStrategy(initial ?? prefill ?? {}) ?? "");
  const [timeframe, setTimeframe] = useState(tradeTimeframe(initial ?? prefill ?? {}) ?? "");
  const [emotion, setEmotion] = useState<Emotion>(initial?.emotion ?? prefill?.emotion ?? "Disciplined");
  const [chartImages, setChartImages] = useState<string[]>(
    initial?.chartImages ?? (initial?.chartImage ? [initial.chartImage] : prefill?.chartImages ?? (prefill?.chartImage ? [prefill.chartImage] : [])),
  );
  const [entryTime, setEntryTime] = useState(initial?.entryTime ?? prefill?.entryTime ?? "");
  const [exitTime, setExitTime] = useState(initial?.exitTime ?? prefill?.exitTime ?? "");
  const [session, setSession] = useState<Session>(initial?.session ?? prefill?.session ?? "London");
  // Auto-detect session from entry time (ET windows) unless the user manually
  // overrides it. Session is always based on the trade's OPEN time.
  // The session field is read-only in the form, so it always tracks entry time —
  // including when an existing trade's entry time is corrected in the edit form.
  const [sessionAuto, setSessionAuto] = useState(true);
  useEffect(() => {
    if (!sessionAuto) return;
    const detected = detectSession(entryTime || undefined, datetime);
    setSession(detected);
  }, [entryTime, datetime, sessionAuto]);
  const [psychTags, setPsychTags] = useState<string[]>(initial?.psychTags ?? prefill?.psychTags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [chartUrl, setChartUrl] = useState(initial?.chartUrl ?? prefill?.chartUrl ?? "");
  const [narrativeCorrect, setNarrativeCorrect] = useState<boolean>(
    initial?.narrativeCorrect ?? prefill?.narrativeCorrect ?? false,
  );
  const [news, setNews] = useState<boolean>(initial?.news ?? prefill?.news ?? false);



  // Copy-trading
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [copyMode, setCopyMode] = useState(false);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);

  useEffect(() => {
    setAccounts(loadAccounts().filter((a) => !a.archived));
  }, []);

  function reset() {
    setTicker("");
    setRisked("");
    setReturned("");
    setEntryPrice("");
    setExitPrice("");
    setQuantity("");
    setNotes("");
    setStatus("Win");
    setDirection("Long");
    setEmotion("Disciplined");
    setChartImages([]);
    setEntryTime("");
    setExitTime("");
    setSession("London");
    setSessionAuto(true);
    setPsychTags([]);
    setTagInput("");
    setChartUrl("");
    setNarrativeCorrect(false);
    setNews(false);
    setDatetime(localNowIso());
    setCopyMode(false);
    setSelectedAccounts([]);
  }


  function togglePsych(tag: string) {
    setPsychTags((prev) => (prev.includes(tag) ? prev.filter((p) => p !== tag) : [...prev, tag]));
  }

  function addCustomTag() {
    const raw = tagInput.trim();
    if (!raw) return;
    const formatted = raw.startsWith("#") ? raw : `#${raw}`;
    if (psychTags.includes(formatted)) {
      setTagInput("");
      return;
    }
    setPsychTags((prev) => [...prev, formatted]);
    setTagInput("");
  }

  function toggleAccount(id: string) {
    setSelectedAccounts((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function selectAllAccounts() {
    setSelectedAccounts(accounts.map((a) => a.id));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticker.trim()) return toast.error("Ticker is required");
    const r = parseFloat(risked);
    const ret = parseFloat(returned);
    if (Number.isNaN(r) || r < 0) return toast.error("Enter a valid risked amount");
    if (Number.isNaN(ret)) return toast.error("Enter a valid return amount");
    // Win is always positive, Loss always negative. Partials keeps the amount
    // exactly as typed (positive = banked profit, e.g. -20 for a small net loss).
    // Only Break-Even is forced to zero.
    let signed = ret;
    if (status === "Win") signed = Math.abs(ret);
    else if (status === "Loss") signed = -Math.abs(ret);
    else if (status === "Partials") signed = ret;
    else signed = 0;

    const base: Omit<Trade, "id" | "accountId"> = {
      datetime,
      ticker: ticker.trim().toUpperCase(),
      direction,
      status,
      risked: r,
      returned: signed,
      entryPrice: entryPrice.trim() !== "" && !Number.isNaN(parseFloat(entryPrice)) ? parseFloat(entryPrice) : undefined,
      exitPrice: exitPrice.trim() !== "" && !Number.isNaN(parseFloat(exitPrice)) ? parseFloat(exitPrice) : undefined,
      quantity: quantity.trim() !== "" && !Number.isNaN(parseFloat(quantity)) ? parseFloat(quantity) : undefined,
      notes: notes.trim() || undefined,
      confluences: withStrategyTimeframe((initial ?? prefill)?.confluences, strategy, timeframe),
      emotion,
      chartImage: chartImages[0],
      chartImages: chartImages.length ? chartImages : undefined,
      entryTime: entryTime || undefined,
      exitTime: exitTime || undefined,
      session,
      psychTags: psychTags.length ? psychTags : undefined,
      chartUrl: chartUrl.trim() || undefined,
      narrativeCorrect,
      news,
    };


    if (isEdit && onUpdate && initial) {
      onUpdate({ ...initial, ...base });
      toast.success("Trade successfully updated");
      return;
    }

    if (copyMode && selectedAccounts.length > 0 && onAddMulti) {
      // Always include the active account and put it first, so the new trade is
      // guaranteed to be visible in the journal's current scope.
      const activeId = getLoggingAccountId();
      const targets = selectedAccounts.includes(activeId)
        ? [activeId, ...selectedAccounts.filter((id) => id !== activeId)]
        : selectedAccounts;
      const sourceId = crypto.randomUUID();
      const list: Trade[] = targets.map((accId, i) => ({
        ...base,
        id: i === 0 ? sourceId : crypto.randomUUID(),
        accountId: accId,
        copyOf: i === 0 ? undefined : sourceId,
      }));
      onAddMulti(list);
      toast.success(`Trade copied across ${targets.length} account${targets.length === 1 ? "" : "s"}`);
      reset();
      return;
    }

    if (onAdd) {
      const activeAccountId = getLoggingAccountId();
      onAdd({
        ...base,
        id: crypto.randomUUID(),
        accountId: activeAccountId,
      });
      toast.success("Trade logged");
      reset();
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label>Date / Time</Label>
          <DateTimePickerField value={datetime} onChange={setDatetime} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ticker">Asset / Ticker</Label>
          <Input id="ticker" placeholder="EURUSD, BTC, AAPL" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={16} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Trading Session</Label>
            <span className="text-[10px] font-mono uppercase tracking-wider text-primary/80">Auto · entry time</span>
          </div>
          <div className="flex h-10 items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3">
            <span className="text-sm font-semibold text-foreground">{session}</span>
            <span className="text-xs text-muted-foreground">
              {SESSION_WINDOWS_ET.find((w) => w.session === session)?.label ?? "Any time"}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="strategy">Strategy</Label>
          <Input id="strategy" placeholder="e.g. Liquidity Sweep + FVG" value={strategy} onChange={(e) => setStrategy(e.target.value)} maxLength={60} list="strategy-suggestions" autoComplete="off" />
          <datalist id="strategy-suggestions">
            {knownStrategies().map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>
        <div className="space-y-2">
          <Label>Timeframe</Label>
          <Select value={timeframe || "none"} onValueChange={(v) => setTimeframe(v === "none" ? "" : v)}>
            <SelectTrigger><SelectValue placeholder="Chart it was opened on" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not set</SelectItem>
              {TIMEFRAMES.map((tf) => <SelectItem key={tf} value={tf}>{tf}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="entryTime">Entry Time</Label>
          <TimeField id="entryTime" value={entryTime} onChange={setEntryTime} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="exitTime">Exit Time</Label>
          <TimeField id="exitTime" value={exitTime} onChange={setExitTime} />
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
              <SelectItem value="Partials">Partials</SelectItem>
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

        <div className="space-y-2">
          <Label htmlFor="entryPrice">Entry Price</Label>
          <Input id="entryPrice" type="number" inputMode="decimal" step="any" placeholder="1.0850" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="exitPrice">Exit Price</Label>
          <Input id="exitPrice" type="number" inputMode="decimal" step="any" placeholder="1.0920" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="quantity">Size / Contracts</Label>
          <Input id="quantity" type="number" inputMode="decimal" step="any" placeholder="2" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>

        {/* Narrative Validation */}
        <div className="sm:col-span-2">
          <div className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-background/40 p-3">
            <div className="min-w-0">
              <Label className="cursor-pointer">Was the initial narrative/direction correct?</Label>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Check this if the market eventually moved in your predicted direction, even if you got stopped out, hit Break-Even, or exited early.
              </p>
            </div>
            <Switch checked={narrativeCorrect} onCheckedChange={setNarrativeCorrect} />
          </div>
        </div>

        {/* News event */}
        <div className="sm:col-span-2">
          <div
            className={`flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors ${
              news ? "border-primary/50 bg-primary/[0.06]" : "border-border/60 bg-background/40"
            }`}
          >
            <div className="min-w-0">
              <Label className="flex cursor-pointer items-center gap-2">
                <Newspaper className={`h-3.5 w-3.5 ${news ? "text-primary" : "text-muted-foreground"}`} />
                News
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    news ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {news ? "On" : "Off"}
                </span>
              </Label>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Turn on if a news event / economic release was active when you opened this trade.
              </p>
            </div>
            <Switch checked={news} onCheckedChange={setNews} />
          </div>
        </div>



        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="chartUrl">Chart Screenshot URL (TradingView / Lightshot)</Label>
          <Input id="chartUrl" type="url" placeholder="https://..." value={chartUrl} onChange={(e) => setChartUrl(e.target.value)} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label>Chart Screenshot Upload</Label>
          <ChartUpload value={chartImages} onChange={setChartImages} />
        </div>

        {/* Dynamic Psychology Tags */}
        <div className="space-y-2 sm:col-span-2">
          <Label>Psychology Tags</Label>
          <div className="flex flex-wrap gap-2">
            {/* default suggestions */}
            {PSYCH_TAGS.map((tag) => {
              const active = psychTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => togglePsych(tag)}
                  className={`rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary/15 text-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]"
                      : "border-border bg-muted/40 text-foreground/70 hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            {/* user-added tags not in defaults */}
            {psychTags
              .filter((t) => !(PSYCH_TAGS as readonly string[]).includes(t))
              .map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary/15 px-3 py-1 font-mono text-[11px] font-medium text-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => togglePsych(tag)}
                    className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-primary/70 hover:text-primary"
                    aria-label={`Remove ${tag}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomTag();
                }
              }}
              placeholder="Add custom tag (e.g. MissedEntry)"
              maxLength={32}
              className="flex-1"
            />
            <Button type="button" variant="outline" onClick={addCustomTag} className="gap-1">
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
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

        {/* Copy Trading (only on create) */}
        {!isEdit && onAddMulti && accounts.length > 1 && (
          <div className="sm:col-span-2">
            <div className="rounded-lg border border-border/60 bg-background/40 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="cursor-pointer">Copy-Trading?</Label>
                  <p className="text-[11px] text-muted-foreground">Mirror this trade across selected accounts.</p>
                </div>
                <Switch
                  checked={copyMode}
                  onCheckedChange={(v) => {
                    setCopyMode(v);
                    if (v && selectedAccounts.length === 0) {
                      setSelectedAccounts(accounts.map((a) => a.id));
                    }
                  }}
                />
              </div>
              {copyMode && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                      Target Accounts ({selectedAccounts.length}/{accounts.length})
                    </span>
                    <Button type="button" size="sm" variant="outline" onClick={selectAllAccounts} className="h-7 text-xs">
                      Select All
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {accounts.map((a) => {
                      const checked = selectedAccounts.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => toggleAccount(a.id)}
                          className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                            checked
                              ? "border-primary bg-primary/10 text-primary shadow-[0_0_12px_rgba(var(--theme-ui-rgb),calc(0.2*var(--glow)))]"
                              : "border-border/60 bg-background/60 text-foreground/80 hover:border-primary/40"
                          }`}
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <Glyph value={a.icon} className="h-[17px] w-[17px] shrink-0" />
                          <span className="truncate font-semibold uppercase tracking-wide">{a.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <Button type="submit" className="w-full gap-2 font-semibold">
        {isEdit ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        {submitLabel ?? (isEdit ? "Save Changes" : "Log Trade")}
      </Button>
    </form>
  );
}
