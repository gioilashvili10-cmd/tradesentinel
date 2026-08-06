import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AddTradeForm } from "./AddTradeForm";
import type { Trade } from "@/lib/trades";

interface Props {
  trade: Trade | null;
  onClose: () => void;
  onUpdate: (trade: Trade) => void;
}

export function EditTradeModal({ trade, onClose, onUpdate }: Props) {
  return (
    <Dialog open={!!trade} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto border-primary/20 bg-background">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">Edit Trade</DialogTitle>
        </DialogHeader>
        {trade && (
          <AddTradeForm
            initial={trade}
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
