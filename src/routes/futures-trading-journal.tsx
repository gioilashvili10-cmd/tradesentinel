import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { ProductPageFooter } from "@/components/ProductPageFooter";
import { contentHead } from "@/lib/seo";

export const Route = createFileRoute("/futures-trading-journal")({
  head: () =>
    contentHead({
      path: "/futures-trading-journal",
      crumb: "Futures trading journal",
      title: "Futures Trading Journal with Prop Firm Account Rules — Realm",
      description: "Journal NQ, MNQ, ES, MES, GC, CL and more. Realm calculates futures P&L from entry, exit and contracts, and tracks prop firm evaluation rules.",
    }),
  component: Page,
});

function Page() {
  return (
    <LegalPageLayout
      icon="journal"
      title="Futures trading journal"
      subtitle="Realm is a trading journal you can use for futures. It works out profit and loss from your prices and contract count for the contracts listed below, and lets you keep each prop firm account and its rules separate."
      cta={<ProductPageFooter />}
    >
      <h2 className="text-xl font-semibold text-foreground">Automatic profit and loss for these contracts</h2>
      <p>Enter direction, entry price, exit price and number of contracts, and Realm calculates points and dollar profit or loss for:</p>
      <ul className="list-disc space-y-2 pl-6">
        <li>Equity index: NQ, MNQ, ES, MES, YM, MYM, RTY, M2K.</li>
        <li>Metals: GC, MGC, SI.</li>
        <li>Energy: CL, MCL.</li>
      </ul>
      <p>
        Contract-month tickers such as MNQZ6 are recognised too. For other instruments you type the amounts yourself. The figure is
        based on your prices and contract size; check it against your broker statement, which also includes commissions and fees.
      </p>
      <h2 className="text-xl font-semibold text-foreground">Prop firm accounts</h2>
      <p>
        When you create an account you can pick a prop firm and account size, and Realm fills in rules such as profit target, maximum
        loss and daily loss limit. Presets include Topstep, Apex Trader Funding, Tradeify, My Funded Futures, Take Profit Trader,
        Lucid Trading and Alpha Futures. Firms change their rules, so confirm them with your firm. Realm is not affiliated with or
        endorsed by any of these firms.
      </p>
      <h2 className="text-xl font-semibold text-foreground">For futures reviews</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>Tag each trade with a session: Asian, London, New York or New York PM.</li>
        <li>Attach chart screenshots, strategy and psychology tags.</li>
        <li>Record the same trade on several accounts with the Copy-Trading option. It records trades; it does not place or copy orders.</li>
      </ul>
      <p>
        Realm does not connect to Tradovate, Rithmic, TopstepX or other platforms yet. Automated syncing is in development; for now trades are{" "}
        <Link to="/automated-trade-syncing" className="underline">logged by you</Link>.
      </p>
    </LegalPageLayout>
  );
}
