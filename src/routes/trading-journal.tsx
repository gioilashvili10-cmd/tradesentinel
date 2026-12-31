import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { ProductPageFooter } from "@/components/ProductPageFooter";
import { FREE_ACCOUNT_LIMIT, PRICES, money } from "@/lib/billing";
import { contentHead, DEFINITION } from "@/lib/seo";

export const Route = createFileRoute("/trading-journal")({
  head: () =>
    contentHead({
      path: "/trading-journal",
      crumb: "Trading journal",
      title: "Trading Journal for Futures, Forex, Stocks & Crypto — Realm",
      description: "Realm is a web trading journal: log entry, exit, risk and result, add screenshots and psychology tags, and review performance in R. Free plan available.",
    }),
  component: Page,
});

function Page() {
  return (
    <LegalPageLayout icon="journal" title="Realm trading journal" subtitle={DEFINITION} cta={<ProductPageFooter />}>
      <h2 className="text-xl font-semibold text-foreground">What a trading journal is for</h2>
      <p>
        A trading journal is a record of every trade you take and why you took it. Reviewing it shows which setups, sessions and
        habits help or hurt your results, which memory alone tends to get wrong.
      </p>
      <h2 className="text-xl font-semibold text-foreground">What you record in Realm</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>Date and time, ticker, direction, account and trading session.</li>
        <li>Entry and exit time and price, and position size or number of contracts.</li>
        <li>Amount risked and amount returned, so each result can be read in R.</li>
        <li>Strategy, timeframe and setup notes.</li>
        <li>Chart screenshots or a chart link.</li>
        <li>Psychology tags and your primary emotion.</li>
      </ul>
      <h2 className="text-xl font-semibold text-foreground">What you get back</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>Profit and loss, win rate and average R.</li>
        <li>A calendar of your monthly profit and loss.</li>
        <li>Trade reviews.</li>
        <li>With Realm+: a discipline checklist with streaks, and a breakdown by trading session.</li>
      </ul>
      <h2 className="text-xl font-semibold text-foreground">Price</h2>
      <p>
        The free plan has unlimited trades, up to {FREE_ACCOUNT_LIMIT} accounts, analytics, calendar, trade reviews, share cards and
        cloud sync, with no card required. Realm+ adds unlimited accounts, the discipline checklist, the session breakdown and the
        appearance studio for {money(PRICES.monthly)} per month or {money(PRICES.yearly)} per year.
      </p>
      <h2 className="text-xl font-semibold text-foreground">How trades get in</h2>
      <p>
        Today you add trades yourself. Automatic syncing from brokers is in development and not available yet; see{" "}
        <Link to="/automated-trade-syncing" className="underline">automated trade syncing</Link>.
      </p>
    </LegalPageLayout>
  );
}
