import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronDown,
  Crown,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { logout, type Session } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useSubscription } from "@/hooks/useSubscription";
import { PricingModal } from "@/components/PricingModal";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const SIGNED_URL_TTL = 60 * 60 * 24 * 365;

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

function DiscordIcon({ className }: { className?: string }) {
  // Official Discord "Clyde" mark — accurate proportions, single path.
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d="M19.303 5.337A17.312 17.312 0 0 0 15.043 4a.078.078 0 0 0-.082.038c-.183.325-.386.75-.528 1.084a16.02 16.02 0 0 0-4.862 0 11.15 11.15 0 0 0-.535-1.084.081.081 0 0 0-.082-.038A17.263 17.263 0 0 0 4.693 5.34a.073.073 0 0 0-.034.029C1.99 9.35 1.258 13.245 1.62 17.093a.084.084 0 0 0 .032.056 17.42 17.42 0 0 0 5.24 2.652.081.081 0 0 0 .088-.029c.404-.552.764-1.134 1.073-1.745a.08.08 0 0 0-.044-.111 11.502 11.502 0 0 1-1.638-.78.08.08 0 0 1-.008-.133c.11-.083.22-.169.325-.256a.078.078 0 0 1 .082-.011c3.436 1.57 7.156 1.57 10.552 0a.078.078 0 0 1 .083.01c.106.088.215.174.325.257a.08.08 0 0 1-.007.133c-.522.305-1.066.564-1.639.78a.08.08 0 0 0-.043.112c.316.611.677 1.193 1.073 1.745a.08.08 0 0 0 .088.03 17.363 17.363 0 0 0 5.25-2.653.083.083 0 0 0 .033-.055c.432-4.44-.72-8.301-3.052-11.727a.062.062 0 0 0-.033-.03ZM8.52 14.75c-1.017 0-1.855-.934-1.855-2.082 0-1.148.822-2.082 1.855-2.082 1.042 0 1.87.942 1.855 2.082 0 1.148-.822 2.082-1.855 2.082Zm6.968 0c-1.017 0-1.855-.934-1.855-2.082 0-1.148.822-2.082 1.855-2.082 1.042 0 1.87.942 1.855 2.082 0 1.148-.813 2.082-1.855 2.082Z" />
    </svg>
  );
}

interface Props {
  session: Session;
}

export function UserMenu({ session }: Props) {
  const navigate = useNavigate();
  const { isAdmin } = useIsAdmin();
  const { isPro, tier } = useSubscription();
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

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
    void signedUrlFor(stored).then((u) => {
      if (alive) setDisplayUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [session.avatarUrl, session.userId]);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Image must be under 4 MB.");
      return;
    }
    setBusy(true);
    try {
      const ext =
        (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${session.userId}/avatar.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (upErr) throw upErr;

      const { error: metaErr } = await supabase.auth.updateUser({ data: { avatar_url: path } });
      if (metaErr) throw metaErr;

      const fresh = await signedUrlFor(path);
      setDisplayUrl(fresh);
      toast.success("Profile photo updated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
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
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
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

      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Open account menu"
            className={cn(
              "group flex items-center gap-2 rounded-full border border-transparent bg-transparent px-1.5 py-1 text-left transition-all",
              "hover:border-primary/30 hover:bg-primary/[0.04] hover:shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.14*var(--glow)))]",
              "data-[state=open]:border-primary/40 data-[state=open]:bg-primary/[0.06]",
            )}
          >
            <div className="relative">
              <Avatar className="h-8 w-8 ring-1 ring-border/60 transition-all group-hover:ring-primary/50">
                {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
                <AvatarFallback className="bg-primary/10 text-[10px] font-semibold tracking-wide text-primary">
                  {initials(session.fullName, session.email)}
                </AvatarFallback>
              </Avatar>
              {busy && (
                <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                </span>
              )}
            </div>
            <div className="hidden min-w-0 flex-col items-start leading-tight sm:flex">
              <span className="max-w-[140px] truncate text-xs font-semibold text-foreground">
                {session.fullName}
              </span>
              <span className="max-w-[140px] truncate text-[10px] text-muted-foreground">
                {session.email}
              </span>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 sm:block" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className={cn(
            "w-64 origin-top overflow-hidden border-border/70 bg-[#0f0f11] p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.55)]",
            // Vertical entrance animation
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
            "data-[state=open]:slide-in-from-top-2 data-[state=closed]:slide-out-to-top-2",
            "data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95",
          )}
        >
          <div className="flex items-center gap-3 rounded-md px-2 py-2">
            <Avatar className="h-10 w-10 ring-1 ring-primary/30">
              {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
              <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                {initials(session.fullName, session.email)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight text-foreground">
                {session.fullName}
              </div>
              <div className="truncate text-[11px] text-muted-foreground">{session.email}</div>
            </div>
          </div>

          <DropdownMenuSeparator className="bg-muted/70" />

          <DropdownMenuLabel className="px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Profile Photo
          </DropdownMenuLabel>
          <DropdownMenuItem
            className="gap-2 focus:bg-primary/10 focus:text-primary"
            onSelect={(e) => {
              e.preventDefault();
              fileRef.current?.click();
            }}
          >
            {session.avatarUrl ? (
              <Upload className="h-4 w-4" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            <span>{session.avatarUrl ? "Replace photo" : "Upload photo"}</span>
          </DropdownMenuItem>
          {session.avatarUrl && (
            <DropdownMenuItem
              className="gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
              onSelect={(e) => {
                e.preventDefault();
                void handleRemove();
              }}
            >
              <Trash2 className="h-4 w-4" />
              <span>Remove photo</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator className="bg-muted/70" />

          <DropdownMenuLabel className="px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Account
          </DropdownMenuLabel>
          <DropdownMenuItem
            className="gap-2 focus:bg-primary/10 focus:text-primary"
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              navigate({ to: "/settings", search: { tab: "profile" } });
            }}
          >
            <Settings className="h-4 w-4" />
            <span>Settings</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            className={cn(
              "gap-2",
              isPro
                ? "focus:bg-primary/10 focus:text-primary"
                : "focus:bg-primary/10 focus:text-primary",
            )}
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              if (isPro) {
                toast.success(
                  tier === "lifetime_pro" ? "Lifetime Pro — enjoy!" : "You're on Pro.",
                );
              } else {
                setPricingOpen(true);
              }
            }}
          >
            {isPro ? <Crown className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
            <span>{isPro ? "Manage Pro" : "Upgrade to Pro"}</span>
          </DropdownMenuItem>
          {isAdmin && (
            <DropdownMenuItem
              className="gap-2 focus:bg-primary/10 focus:text-primary"
              onSelect={(e) => {
                e.preventDefault();
                setOpen(false);
                navigate({ to: "/admin" });
              }}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Admin Panel</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator className="bg-muted/70" />

          <DropdownMenuItem
            className="gap-2 focus:bg-[#5865F2]/10 focus:text-[#8b93ff]"
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              window.open("https://discord.gg/pmMZvKJ7vY", "_blank", "noopener,noreferrer");
            }}
          >
            <DiscordIcon className="h-4 w-4 text-[#8b93ff]" />
            <span>Join our Discord</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator className="bg-muted/70" />

          <DropdownMenuItem
            className="gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              void logout();
            }}
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PricingModal open={pricingOpen} onOpenChange={setPricingOpen} />
    </>
  );
}

// Legacy alias used by places that need a small logout-only button.
export function InlineLogoutButton() {
  return (
    <Button
      size="icon"
      variant="ghost"
      onClick={() => void logout()}
      aria-label="Logout"
      className="h-8 w-8 text-muted-foreground hover:text-destructive"
    >
      <LogOut className="h-4 w-4" />
    </Button>
  );
}
