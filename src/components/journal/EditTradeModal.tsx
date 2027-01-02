import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AddTradeForm } from "./AddTradeForm";
import { fetchTradeImages } from "@/lib/cloudSync";
import type { Trade } from "@/lib/trades";

interface Props {
  trade: Trade | null;
  onClose: () => void;
  onUpdate: (trade: Trade) => void;
}

/** The form copies the trade once, when it opens, so screenshots still in the cloud are loaded before that. */
function useTradeWithImages(trade: Trade | null): Trade | null {
  const missing = !!trade?.hasImages && !trade.chartImage && !trade.chartImages?.length;
  const [full, setFull] = useState<Trade | null>(null);
  const id = trade?.id;

  useEffect(() => {
    setFull(null);
    if (!trade || !missing) return;
    let alive = true;
    void fetchTradeImages(trade.id)
      .catch(() => ({}))
      .then((imgs) => {
        if (alive) setFull({ ...trade, ...imgs });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, missing]);

  if (!trade || !missing) return trade;
  return full?.id === trade.id ? full : null;
}

export function EditTradeModal({ trade, onClose, onUpdate }: Props) {
  const ready = useTradeWithImages(trade);
  return (
    <Dialog open={!!trade} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(96vw,65rem)] max-w-none overflow-y-auto border-primary/20 bg-background">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Edit Trade</DialogTitle>
        </DialogHeader>
        {trade && !ready && <p className="py-10 text-center text-sm text-muted-foreground">Loading screenshots…</p>}
        {ready && (
          <AddTradeForm
            key={ready.id}
            initial={ready}
            onUpdate={(t) => {
              onUpdate(t);
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
