import { useEffect, useRef, useState } from "react";
import { fileToCompressedBase64 } from "@/lib/trades";
import { ClipboardPaste, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { isSafeRasterImage } from "@/lib/upload-security.mjs";

const MAX_CHART_IMAGE_BYTES = 12 * 1024 * 1024;

interface Props {
  value: string[];
  onChange: (data: string[]) => void;
}

export function ChartUpload({ value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLLabelElement>(null);
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);
  // Keep latest value in a ref so the global paste listener always appends
  // to the most recent array (avoids stale closure that would overwrite).
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  async function handleFiles(files: File[]) {
    const images: File[] = [];
    for (const file of files) {
      if (await isSafeRasterImage(file, MAX_CHART_IMAGE_BYTES)) images.push(file);
    }
    if (images.length === 0) {
      toast.error("Use valid PNG, JPEG, WebP, or GIF files under 12 MB.");
      return;
    }
    setLoading(true);
    try {
      const encoded: string[] = [];
      for (const file of images) encoded.push(await fileToCompressedBase64(file));
      onChange([...(valueRef.current ?? []), ...encoded]);
      toast.success(
        encoded.length === 1 ? "Screenshot attached" : `${encoded.length} screenshots attached`,
      );
    } catch {
      toast.error("Could not read image");
    } finally {
      setLoading(false);
    }
  }

  // Global paste listener — Ctrl/Cmd+V anywhere on the form pastes here.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        handleFiles(files);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function removeAt(i: number) {
    const next = value.slice();
    next.splice(i, 1);
    onChange(next);
  }

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {value.map((src, i) => (
            <div
              key={i}
              className="group relative aspect-video overflow-hidden rounded-lg border border-border/60 bg-black/40"
            >
              <img src={src} alt={`Chart ${i + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => removeAt(i)}
                className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border/60 bg-background/80 text-muted-foreground opacity-0 backdrop-blur transition-all hover:text-destructive group-hover:opacity-100"
                aria-label={`Remove image ${i + 1}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white/90">
                #{i + 1}
              </span>
            </div>
          ))}
        </div>
      )}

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
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length > 0) handleFiles(files);
        }}
        onPaste={(e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          const files: File[] = [];
          for (const item of items) {
            if (item.type.startsWith("image/")) {
              const f = item.getAsFile();
              if (f) files.push(f);
            }
          }
          if (files.length > 0) {
            e.preventDefault();
            handleFiles(files);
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
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) handleFiles(files);
            e.target.value = "";
          }}
        />
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : (
          <ImagePlus className="h-5 w-5 text-primary" />
        )}
        <div className="text-xs font-medium text-foreground">
          {loading
            ? "Processing image…"
            : value.length > 0
              ? "Add another chart"
              : "Upload chart screenshot(s)"}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ClipboardPaste className="h-3 w-3" />
          Paste (Ctrl/Cmd+V) multiple times, drag &amp; drop, or click
        </div>
      </label>
    </div>
  );
}
