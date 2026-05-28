import { useRef, useState } from "react";
import { fileToCompressedBase64 } from "@/lib/trades";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";

interface Props {
  value?: string;
  onChange: (data: string | undefined) => void;
}

export function ChartUpload({ value, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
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
    } catch {
      toast.error("Could not read image");
    } finally {
      setLoading(false);
    }
  }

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
      className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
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
      <div className="text-[11px] text-muted-foreground">
        Drag &amp; drop or click — auto compressed
      </div>
    </label>
  );
}
