import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { DashboardOverview } from "@/components/dashboard/overview/DashboardOverview";
import type { Trade } from "@/lib/trades";

/**
 * Everything on the dashboard page. The page and the live preview in Appearance both draw this, so the preview cannot
 * fall behind the real layout. `still` draws it already arrived (no entrance, no opening film).
 */
export function DashboardBody({ trades, still }: { trades: Trade[]; still?: boolean }) {
  return (
    <div className="dashboard-shell relative w-full overflow-x-clip">
      <div className="sd-wide relative mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
        </section>

        <section className="sd-stretch mx-auto mb-10 w-full max-w-[77.5rem]">
          <DashboardOverview trades={trades} still={still} />
        </section>
      </div>
    </div>
  );
}
