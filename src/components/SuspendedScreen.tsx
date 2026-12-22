import { AlertTriangle, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth";

interface Props {
  email?: string;
  reason?: string | null;
}

export function SuspendedScreen({ email, reason }: Props) {
  return (
    <div
      className="fixed inset-0 z-[9999] flex justify-center overflow-y-auto overflow-x-hidden bg-background px-6 py-3"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="suspended-title"
    >
      {/* Ambient red/amber radial glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[70vmax] w-[70vmax] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(239,68,68,0.16),rgba(245,158,11,0.06)_35%,transparent_70%)] blur-2xl" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent,rgba(0,0,0,0.6))]" />
      </div>

      <div className="relative z-10 my-auto flex h-fit w-full max-w-lg flex-col items-center text-center">
        {/* Warning triangle with pulsing glow */}
        <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
          <span
            aria-hidden
            className="absolute inset-0 animate-ping rounded-full bg-amber-500/20"
            style={{ animationDuration: "2.4s" }}
          />
          <span
            aria-hidden
            className="absolute inset-2 rounded-full bg-gradient-to-br from-amber-500/30 to-red-600/20 blur-md"
          />
          <span
            aria-hidden
            className="absolute inset-4 rounded-full border border-amber-500/40 bg-[#141013]"
          />
          <AlertTriangle
            className="relative h-14 w-14 text-amber-400 drop-shadow-[0_0_1.125rem_rgba(245,158,11,0.7)]"
            strokeWidth={2}
          />
        </div>

        <div className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.35em] text-amber-500/80">
          Access Denied
        </div>
        <h1
          id="suspended-title"
          className="text-3xl font-bold uppercase tracking-wider text-white sm:text-4xl"
          style={{ letterSpacing: "0.12em" }}
        >
          Account Suspended
        </h1>

        <p className="mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">
          Your Realm account has been permanently suspended by an
          administrator for policy violations.
        </p>

        {reason && (
          <div className="mt-5 w-full max-w-md rounded-lg border border-amber-500/20 bg-amber-500/[0.04] px-4 py-3 text-left">
            <div className="mb-1 text-[0.625rem] font-semibold uppercase tracking-widest text-amber-500/80">
              Reason
            </div>
            <div className="text-xs leading-relaxed text-muted-foreground">{reason}</div>
          </div>
        )}

        {email && (
          <div className="mt-6 text-[0.6875rem] uppercase tracking-widest text-muted-foreground">
            Account: <span className="text-muted-foreground">{email}</span>
          </div>
        )}

        <Button
          onClick={() => void logout()}
          variant="outline"
          className="mt-8 h-10 gap-2 border-border/60 bg-transparent text-muted-foreground hover:border-amber-500/50 hover:bg-amber-500/5 hover:text-amber-400"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>

        <p className="mt-6 text-[0.625rem] uppercase tracking-widest text-muted-foreground">
          Realm · Policy Enforcement
        </p>
      </div>
    </div>
  );
}
