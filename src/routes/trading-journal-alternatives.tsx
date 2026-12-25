import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { ProductPageFooter } from "@/components/ProductPageFooter";
import { FREE_ACCOUNT_LIMIT } from "@/lib/billing";
import { contentHead } from "@/lib/seo";

export const Route = createFileRoute("/trading-journal-alternatives")({
  head: () =>
    contentHead({
      path: "/trading-journal-alternatives",
      crumb: "Trading journal alternatives",
      title: "Trading Journal Alternatives: Spreadsheet, Notebook or App",
      description: "Compare ways to keep a trading journal: spreadsheet, paper notebook, broker reports, automatic-import apps and Realm, with the trade-offs of each.",
    }),
  component: Page,
});

function Page() {
  return (
    <LegalPageLayout
      icon="journal"
      title="Trading journal alternatives"
      subtitle="There is more than one good way to keep a trading journal. Here is what each approach is good at and where it falls short, including when Realm is not the right choice."
      cta={<ProductPageFooter />}
    >
      <h2 className="text-xl font-semibold text-foreground">Spreadsheet</h2>
      <p>Free and fully flexible. You build and maintain the formulas, and screenshots and notes are awkward to keep next to each trade.</p>
      <h2 className="text-xl font-semibold text-foreground">Paper notebook</h2>
      <p>Good for reflecting on emotions and decisions. Totals, win rate and patterns have to be worked out by hand.</p>
      <h2 className="text-xl font-semibold text-foreground">Broker or platform reports</h2>
      <p>Accurate record of fills and fees. They generally do not record why you took a trade or how you felt.</p>
      <h2 className="text-xl font-semibold text-foreground">Journal apps with automatic import</h2>
      <p>Save typing for high-volume traders, provided the app supports your broker or platform. Check that before paying.</p>
      <h2 className="text-xl font-semibold text-foreground">Realm</h2>
      <p>
        A web journal with notes, screenshots, psychology tags, results in R, a profit and loss calendar and{" "}
        <Link to="/futures-trading-journal" className="underline">futures and prop firm support</Link>. The free plan covers unlimited trades and up to{" "}
        {FREE_ACCOUNT_LIMIT} accounts. Realm has no automatic broker import yet (it is in development), so if you need that now, another tool will
        fit better.
      </p>
    </LegalPageLayout>
  );
}
