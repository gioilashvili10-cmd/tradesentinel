import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, Crown, LogOut, Settings, ShieldCheck, Sparkles } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { logout, type Session } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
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
  const { isPro, tier, isWelcomeTrial, welcomeDaysLeft } = useSubscription();
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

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

  const planLabel = isPro ? (tier === "lifetime_pro" ? "Lifetime" : "Pro") : isWelcomeTrial ? `Trial · ${welcomeDaysLeft ?? 0}d` : "Free";

  const item =
    "group/item gap-3 rounded-lg px-2 py-[7px] text-[13px] font-medium text-foreground/85 transition-colors focus:bg-white/[.06] focus:text-foreground";
  const chip =
    "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[.03] text-muted-foreground transition-colors group-focus/item:border-white/20 group-focus/item:text-foreground";

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Open account menu" className="isl-user group">
            <span className="isl-x isl-x-user">
              <span className="isl-x-in flex flex-col items-end gap-[3px] pr-1.5">
                <span className="isl-name name-shimmer max-w-[150px] truncate">{session.fullName}</span>
                <span className="isl-sub !mt-0 max-w-[170px] truncate">{session.email}</span>
              </span>
            </span>
            <div className="relative">
              <Avatar className="h-7 w-7 ring-1 ring-border/60 transition-all group-hover:ring-primary/50">
                {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
                <AvatarFallback className="bg-primary/10 text-[10px] font-semibold tracking-wide text-primary">
                  {initials(session.fullName, session.email)}
                </AvatarFallback>
              </Avatar>
            </div>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          sideOffset={10}
          className={cn(
            "relative w-[288px] origin-top overflow-hidden rounded-2xl border border-white/[.09] bg-[rgba(14,14,17,.88)] p-1.5 backdrop-blur-2xl",
            "shadow-[0_28px_70px_-18px_rgba(0,0,0,.85),inset_0_1px_0_rgba(255,255,255,.06)]",
            "data-[state=open]:animate-in data-[state=closed]:animate-out",
            "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
            "data-[state=open]:slide-in-from-top-2 data-[state=closed]:slide-out-to-top-2",
            "data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95",
          )}
        >
          <div aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb), 0.55), transparent)" }} />

          {/* identity */}
          <div className="flex items-center gap-3 px-2 pb-3 pt-2.5">
            <Avatar className="h-11 w-11 ring-1 ring-white/15">
              {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
              <AvatarFallback className="bg-primary/10 text-sm font-semibold text-primary">
                {initials(session.fullName, session.email)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="name-shimmer truncate text-[14px] font-semibold tracking-tight">{session.fullName}</span>
                <span
                  className="shrink-0 rounded-full border px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.14em]"
                  style={{ borderColor: "rgba(var(--theme-ui-rgb), 0.38)", background: "rgba(var(--theme-ui-rgb), 0.1)", color: "var(--theme-ui-accent)" }}
                >
                  {planLabel}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{session.email}</div>
            </div>
          </div>

          <DropdownMenuSeparator className="mx-1 my-1 bg-white/[.07]" />

          <DropdownMenuItem
            className={item}
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              navigate({ to: "/settings", search: { tab: "profile" } });
            }}
          >
            <span className={chip}><Settings className="h-3.5 w-3.5" /></span>
            <span className="flex-1">Settings</span>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-focus/item:translate-x-0.5" />
          </DropdownMenuItem>

          <DropdownMenuItem
            className={item}
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              if (isPro) {
                toast.success(tier === "lifetime_pro" ? "Lifetime Pro — enjoy!" : "You're on Pro.");
              } else {
                triggerRenewFlow();
              }
            }}
          >
            <span className={chip}>{isPro ? <Crown className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}</span>
            <span className="flex-1">{isPro ? "Manage Pro" : isWelcomeTrial ? "Upgrade to Pro" : "Upgrade to Pro"}</span>
            {isPro ? (
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">Active</span>
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-focus/item:translate-x-0.5" />
            )}
          </DropdownMenuItem>

          {isAdmin && (
            <DropdownMenuItem
              className={item}
              onSelect={(e) => {
                e.preventDefault();
                setOpen(false);
                navigate({ to: "/admin" });
              }}
            >
              <span className={chip}><ShieldCheck className="h-3.5 w-3.5" /></span>
              <span className="flex-1">Admin Panel</span>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 transition-transform group-focus/item:translate-x-0.5" />
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator className="mx-1 my-1 bg-white/[.07]" />

          <DropdownMenuItem
            className={cn(item, "focus:bg-[#5865F2]/10")}
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              window.open("https://discord.gg/pmMZvKJ7vY", "_blank", "noopener,noreferrer");
            }}
          >
            <span className={cn(chip, "border-[#5865F2]/25 bg-[#5865F2]/10 text-[#8b93ff] group-focus/item:border-[#5865F2]/50 group-focus/item:text-[#aab0ff]")}>
              <DiscordIcon className="h-3.5 w-3.5" />
            </span>
            <span className="flex-1">Join our Discord</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground/60" />
          </DropdownMenuItem>

          <DropdownMenuSeparator className="mx-1 my-1 bg-white/[.07]" />

          <DropdownMenuItem
            className={cn(item, "text-foreground/70 focus:bg-destructive/10 focus:text-destructive")}
            onSelect={(e) => {
              e.preventDefault();
              setOpen(false);
              void logout();
            }}
          >
            <span className={cn(chip, "group-focus/item:border-destructive/40 group-focus/item:text-destructive")}><LogOut className="h-3.5 w-3.5" /></span>
            <span className="flex-1">Sign out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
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
