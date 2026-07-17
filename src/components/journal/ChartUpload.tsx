import { useEffect, useRef, useState } from "react";
import { fileToCompressedBase64 } from "@/lib/trades";
import { ClipboardPaste, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";

interface Props {
  value?: string;
  onChange: (data: string | undefined) => void;
}

export function ChartUpload({ value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLLabelElement>(null);
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Only image files are supported");
      return;
    }
    setLoading(true);
    try {
      const data = await fileToCompressedBase64(file);
      onChange(data);
      toast.success("Screenshot attached");
    } catch {
      toast.error("Could not read image");
    } finally {
      setLoading(false);
    }
  }

  // Global paste listener — Ctrl/Cmd+V anywhere on the form pastes here.
  useEffect(() => {
    if (value) return;
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            handleFile(f);
            return;
          }
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  if (value) {
    return (
      <div className="relative overflow-hidden rounded-lg border border-border/60 bg-muted/30">
        <img src={value} alt="Trade chart preview" className="max-h-48 w-full object-contain" />
        <button
          type="button"
          onClick={() => onChange(undefined)}
          className="absolute right-2 top-2 rounded-md border border-border/60 bg-background/80 p-1 text-muted-foreground backdrop-blur transition-colors hover:text-destructive"
          aria-label="Remove image"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <label
      ref={zoneRef}
      tabIndex={0}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f) handleFile(f);
      }}
      onPaste={(e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
          if (item.type.startsWith("image/")) {
            const f = item.getAsFile();
            if (f) {
              e.preventDefault();
              handleFile(f);
              return;
            }
          }
        }
      }}
      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center outline-none transition-colors focus:border-primary/60 focus:bg-primary/5 ${
        drag
          ? "border-primary/60 bg-primary/5"
          : "border-border/70 bg-muted/20 hover:border-primary/40 hover:bg-muted/30"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = "";
        }}
      />
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      ) : (
        <ImagePlus className="h-5 w-5 text-primary" />
      )}
      <div className="text-xs font-medium text-foreground">
        {loading ? "Processing image…" : "Upload chart screenshot"}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <ClipboardPaste className="h-3 w-3" />
        Paste (Ctrl/Cmd+V), drag &amp; drop, or click
      </div>
    </label>
  );
}
