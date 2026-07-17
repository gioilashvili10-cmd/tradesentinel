import { useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import type { Trade } from "@/lib/trades";
import { ShareableTradeCard, type TradeShareOptions } from "./ShareableTradeCard";
import { Copy, Download, Loader2, Share2 } from "lucide-react";
import { getSession } from "@/lib/auth";

interface Props {
  trade: Trade | null;
  open: boolean;
  onClose: () => void;
}

export function TradeShareDialog({ trade, open, onClose }: Props) {
  const [options, setOptions] = useState<TradeShareOptions>({
    showPrices: true,
    showSize: true,
    showUsername: true,
    showLogo: true,
  });
  const [busy, setBusy] = useState(false);
  const shareRef = useRef<HTMLDivElement>(null);

  if (!trade) return null;

  const sess = getSession();
  const username = sess?.fullName || "Trader";
  const handle = username.toLowerCase().replace(/\s+/g, "");
  const displayName = username.toUpperCase();

  // Optional trade extras — read defensively; fields may not be on Trade schema.
  const t = trade as Trade & { entryPrice?: number; exitPrice?: number; size?: number | string; contracts?: number; quantity?: number };
  const entryPrice = t.entryPrice;
  const exitPrice = t.exitPrice;
  const size = t.size ?? t.contracts ?? t.quantity;

  const capture = async () => {
    if (!shareRef.current) return null;
    return toPng(shareRef.current, { pixelRatio: 2, cacheBust: true, backgroundColor: "#050708" });
  };

  const handleCopy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const dataUrl = await capture();
      if (!dataUrl) throw new Error("no image");
      const blob = await (await fetch(dataUrl)).blob();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it into Discord, X, or anywhere." });
      } catch {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `trade-${trade.ticker}-${Date.now()}.png`;
        a.click();
        toast.success("Downloaded share card");
      }
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const dataUrl = await capture();
      if (!dataUrl) throw new Error("no image");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `trade-${trade.ticker}-${Date.now()}.png`;
      a.click();
      toast.success("Downloaded share card");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-6xl overflow-y-auto border-border/60 bg-[#0B0B0F] p-0">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" />
            Share Trade Card
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 p-6 lg:grid-cols-[1fr_320px]">
          {/* Preview */}
          <div className="glass-card overflow-hidden rounded-2xl p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
              Preview
            </div>
            <div className="flex justify-center">
              <div
                style={{
                  width: "100%",
                  maxWidth: 540,
                  aspectRatio: "1080 / 1350",
                  overflow: "hidden",
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div
                  style={{
                    transform: "scale(0.5)",
                    transformOrigin: "top left",
                    width: 1080,
                    height: 1350,
                  }}
                >
                  <ShareableTradeCard
                    ref={shareRef}
                    trade={trade}
                    entryPrice={entryPrice}
                    exitPrice={exitPrice}
                    size={size}
                    displayName={displayName}
                    handle={handle}
                    options={options}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Settings */}
          <div className="space-y-5">
            <div className="glass-card rounded-2xl p-5">
              <div className="mb-4 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Share Card Settings
              </div>
              <div className="space-y-4">
                <ToggleRow
                  label="Show Entry & Exit Prices"
                  hint="Reveal execution levels on the card"
                  checked={options.showPrices}
                  onChange={(v) => setOptions((o) => ({ ...o, showPrices: v }))}
                />
                <ToggleRow
                  label="Show Trade Size / Contracts"
                  hint="Reveal position size"
                  checked={options.showSize}
                  onChange={(v) => setOptions((o) => ({ ...o, showSize: v }))}
                />
                <ToggleRow
                  label="Show Username"
                  hint={`Show ${displayName} @${handle}`}
                  checked={options.showUsername}
                  onChange={(v) => setOptions((o) => ({ ...o, showUsername: v }))}
                />
                <ToggleRow
                  label="Show Trade Sentinel Logo"
                  hint="Branded watermark at the top"
                  checked={options.showLogo}
                  onChange={(v) => setOptions((o) => ({ ...o, showLogo: v }))}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                onClick={handleCopy}
                disabled={busy}
                className="auth-cta w-full justify-center gap-2"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Copy Image
              </Button>
              <Button
                onClick={handleDownload}
                disabled={busy}
                variant="outline"
                className="w-full justify-center gap-2 border-border/60"
              >
                <Download className="h-4 w-4" />
                Download PNG
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/5 bg-black/30 px-3 py-2.5 transition hover:border-primary/30">
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground/90">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
