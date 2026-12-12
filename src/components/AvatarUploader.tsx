import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getSession, type Session } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { isSafeRasterImage, safeRasterExtension } from "@/lib/upload-security.mjs";

const SIGNED_URL_TTL = 60 * 60;
const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

function initials(name?: string, email?: string) {
  const src = (name || email || "T").trim();
  return src
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
}

async function signedUrlFor(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("avatars")
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

interface Props {
  session: Session;
  onChanged?: () => void;
  size?: "sm" | "md";
}

export function AvatarUploader({ session, onChanged, size = "sm" }: Props) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // The stored avatar_url is the storage path (e.g. "<uid>/avatar.png").
  // Resolve it to a fresh signed URL whenever the session changes.
  useEffect(() => {
    let alive = true;
    const stored = session.avatarUrl ?? null;
    if (!stored) {
      setDisplayUrl(null);
      return;
    }
    if (/^https?:\/\//i.test(stored)) {
      setDisplayUrl(stored);
      return;
    }
    signedUrlFor(stored).then((u) => {
      if (alive) setDisplayUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [session.avatarUrl, session.userId]);

  const pixel = size === "md" ? "h-10 w-10" : "h-8 w-8";

  async function handleFile(file: File) {
    if (!(await isSafeRasterImage(file, MAX_AVATAR_BYTES))) {
      toast.error("Choose a valid PNG, JPEG, WebP, or GIF under 4 MB.");
      return;
    }
    setBusy(true);
    try {
      const ext = safeRasterExtension(file);
      if (!ext) throw new Error("Unsupported image type.");
      const path = `${session.userId}/avatar.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (upErr) throw upErr;

      const { error: metaErr } = await supabase.auth.updateUser({
        data: { avatar_url: path },
      });
      if (metaErr) throw metaErr;

      const fresh = await signedUrlFor(path);
      setDisplayUrl(fresh);
      toast.success("Profile photo updated.");
      setOpen(false);
      onChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Upload failed.";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    try {
      const stored = session.avatarUrl ?? "";
      if (stored && !/^https?:\/\//i.test(stored)) {
        await supabase.storage.from("avatars").remove([stored]);
      }
      await supabase.auth.updateUser({ data: { avatar_url: null } });
      setDisplayUrl(null);
      toast.success("Profile photo removed.");
      setOpen(false);
      onChanged?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not remove.";
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Update profile photo"
          className={cn(
            "group relative shrink-0 rounded-full ring-1 ring-border/60 transition-all hover:ring-primary/60 hover:shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]",
            pixel,
          )}
        >
          <Avatar className={cn(pixel)}>
            {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
            <AvatarFallback className="bg-primary/10 text-[10px] font-semibold tracking-wide text-primary">
              {initials(session.fullName, session.email)}
            </AvatarFallback>
          </Avatar>
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-background/70 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
            <Camera className="h-3.5 w-3.5 text-foreground" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-4">
        <div className="mb-3 flex items-center gap-3">
          <Avatar className="h-12 w-12 ring-1 ring-primary/30">
            {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
            <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
              {initials(session.fullName, session.email)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight">{session.fullName}</div>
            <div className="truncate text-[11px] text-muted-foreground">{session.email}</div>
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = "";
          }}
        />

        <div className="grid gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="w-full"
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            {session.avatarUrl ? "Replace photo" : "Upload photo"}
          </Button>
          {session.avatarUrl && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleRemove}
              disabled={busy}
              className="w-full text-destructive hover:text-destructive"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Remove photo
            </Button>
          )}
          <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
            PNG, JPG, WEBP or GIF · up to 4 MB. Square images look best.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function useFreshSession() {
  const [s, setS] = useState<Session | null>(() => getSession());
  useEffect(() => {
    const onEvt = () => setS(getSession());
    window.addEventListener("ts-auth-change", onEvt);
    return () => window.removeEventListener("ts-auth-change", onEvt);
  }, []);
  return s;
}
