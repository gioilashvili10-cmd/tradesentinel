import { useCallback } from "react";
import { toast } from "sonner";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { loadTrades } from "@/lib/trades";
import { loadAccounts } from "@/lib/accounts";

/**
 * The free plan: a real, permanent account with no card. The journal works, backtesting is fully free,
 * and only volume (trades / accounts) and the premium share cards are held back for Pro.
 * Nothing is ever deleted or hidden when a limit is reached — only *adding more* asks for an upgrade.
 */
export const FREE_TRADE_LIMIT = 30;
export const FREE_ACCOUNT_LIMIT = 1;

export function usePlanLimits() {
  const sub = useSubscription();
  // While the plan is still loading nobody is blocked (a Pro user must never see a flash of "upgrade").
  const unlimited = sub.loading || sub.isPro;

  const canAddTrades = useCallback(
    (n = 1) => {
      if (unlimited) return true;
      if (loadTrades(false).length + n <= FREE_TRADE_LIMIT) return true;
      toast.info(`The free plan holds ${FREE_TRADE_LIMIT} trades. Upgrade to Pro for unlimited trades. Your data stays safe.`);
      triggerRenewFlow();
      return false;
    },
    [unlimited],
  );

  const canAddAccount = useCallback(() => {
    if (unlimited) return true;
    if (loadAccounts().length < FREE_ACCOUNT_LIMIT) return true;
    toast.info("The free plan includes 1 trading account. Upgrade to Pro for unlimited accounts.");
    triggerRenewFlow();
    return false;
  }, [unlimited]);

  const canShare = useCallback(() => {
    if (unlimited) return true;
    toast.info("Premium share cards are part of Pro.");
    triggerRenewFlow();
    return false;
  }, [unlimited]);

  return { isPro: sub.isPro, loading: sub.loading, canAddTrades, canAddAccount, canShare };
}
