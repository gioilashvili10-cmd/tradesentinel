import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { ProductPageFooter } from "@/components/ProductPageFooter";
import { contentHead } from "@/lib/seo";

export const Route = createFileRoute("/automated-trade-syncing")({
  head: () =>
    contentHead({
      path: "/automated-trade-syncing",
      crumb: "Automated trade syncing",
      title: "Automated Trade Syncing: What Realm Does and Doesn’t Do",
      description: "Realm does not import trades from brokers automatically today. You log trades yourself, and your journal then syncs across your devices.",
    }),
  component: Page,
});

function Page() {
  return (
    <LegalPageLayout
      icon="journal"
      title="Automated trade syncing"
      subtitle="Short answer: Realm does not currently sync trades from a broker or trading platform. There is no broker connection or automatic import. You log trades yourself."
      cta={<ProductPageFooter />}
    >
      <h2 className="text-xl font-semibold text-foreground">Two different meanings of “sync”</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>
          <strong>Trade import from a broker or platform:</strong> a journal pulls your fills in automatically. Realm does not do this.
        </li>
        <li>
          <strong>Sync across your devices:</strong> your journal is saved to your account and appears where you sign in. Realm does
          this, including on the free plan.
        </li>
      </ul>
      <h2 className="text-xl font-semibold text-foreground">What makes manual logging quicker</h2>
      <ul className="list-disc space-y-2 pl-6">
        <li>For <Link to="/futures-trading-journal" className="underline">supported futures contracts</Link>, profit and loss is calculated from your prices and contracts.</li>
        <li>One trade can be recorded on several accounts at once.</li>
        <li>Sessions, strategies and psychology tags are picked rather than written out each time.</li>
      </ul>
      <h2 className="text-xl font-semibold text-foreground">Which should you choose?</h2>
      <p>
        If you take many trades a day and need every fill imported without typing, choose a journal that supports your broker. If you
        want to write down the reasoning and emotion behind each decision as you go, manual logging suits that.
      </p>
    </LegalPageLayout>
  );
}
