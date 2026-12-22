import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

interface Props {
  image?: string;
  ticker?: string;
  onClose: () => void;
}

export function ChartModal({ image, ticker, onClose }: Props) {
  return (
    <Dialog open={!!image} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl border-border/60 bg-card/95 p-0 backdrop-blur">
        <DialogTitle className="sr-only">
          Chart screenshot{ticker ? ` for ${ticker}` : ""}
        </DialogTitle>
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
          <div>
            <div className="text-[0.6875rem] font-medium uppercase tracking-widest text-muted-foreground">
              Chart Screenshot
            </div>
            {ticker && (
              <div className="text-sm font-semibold tracking-tight">{ticker}</div>
            )}
          </div>
        </div>
        {image && (
          <div className="max-h-[80vh] overflow-auto bg-background/50 p-4">
            <img
              src={image}
              alt={`Chart for ${ticker ?? "trade"}`}
              className="mx-auto h-auto max-h-[75vh] w-auto max-w-full rounded-md border border-border/40 object-contain shadow-2xl"
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
