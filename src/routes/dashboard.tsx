import { createFileRoute } from "@tanstack/react-router";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Essence" },
      { name: "description", content: "Institutional trading analytics dashboard." },
    ],
  }),
  component: Index,
});

/** The dashboard is being rebuilt from a clean slate: only the Daily P&L figure stays for now. */
function Index() {
  return (
    <div className="dashboard-shell relative w-full overflow-x-hidden">
      <div className="relative mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
        </section>
      </div>
    </div>
  );
}
