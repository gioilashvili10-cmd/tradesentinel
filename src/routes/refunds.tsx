import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";
import { usePayProvider } from "@/lib/use-pay-provider";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://tradesentinel.co/refunds" }],
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/refunds" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Refund Policy — Realm" },
      { name: "description", content: "Refund policy for Realm subscriptions by Sentinel Ltd." },
      { property: "og:title", content: "Refund Policy — Realm" },
      { property: "og:description", content: "Refund policy for Realm subscriptions by Sentinel Ltd." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: RefundsPage,
});

function RefundsPage() {
  const pay = usePayProvider();
  return (
    <LegalPageLayout
      title="Refund Policy"
      subtitle="Our trial, cancellation, and refund terms for Realm subscriptions."
      icon="refunds"
      lastUpdated={LEGAL_UPDATED}
    >
      <p>
        This page is maintained by <strong>Sentinel Ltd.</strong> and describes the refund policy for
        Realm subscriptions.
      </p>

      <h2 className="text-xl font-semibold text-foreground">7-day free trial</h2>
      <p>
        New accounts can try the monthly Pro plan free for <strong>7 days</strong>. A payment method is
        required to start the trial, nothing is charged during it, and you can cancel before it ends to
        pay nothing. When the trial ends the first monthly payment is taken. You can cancel at any time
        from your account settings.
      </p>

      <h2 className="text-xl font-semibold text-foreground">14-day money-back guarantee</h2>
      <p>
        We offer a <strong>14-day money-back guarantee</strong> on Realm subscriptions. If
        you are not satisfied with your purchase, you can request a full refund within 14 days of your
        original order date.
      </p>

      <h2 className="text-xl font-semibold text-foreground">How to request a refund</h2>
      <p>
        Refunds are issued through our payment partner, <strong>{pay.name}</strong>. To request a refund, write to
        Sentinel Ltd. at the address below{SUPPORT_EMAIL ? <> or email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a></> : null}
        {" "}from the email address you used at checkout, and we will arrange the refund.
      </p>
      <p>
        Refunds are issued to your original payment method. Depending on your bank, funds may take
        several business days to appear.
      </p>

      <h2 className="text-xl font-semibold text-foreground">Subscription cancellation</h2>
      <p>
        You can cancel your subscription at any time from your account settings. Cancellation takes
        effect at the end of your current billing period, and you will keep access until that date.
        After cancellation, future renewals will not be charged.
      </p>

      <h2 className="text-xl font-semibold text-foreground">After the 14-day refund window</h2>
      <p>
        After 14 days, subscriptions are non-refundable for the remainder of the current billing
        period, but you can still cancel at any time to prevent future renewals. You will keep access
        until the end of the period you have already paid for.
      </p>

      <h2 className="text-xl font-semibold text-foreground">Your statutory rights</h2>
      <p>
        This policy does not affect any rights you have by law as a consumer, such as a right to
        cancel or to a remedy where the Service is not as described.
      </p>

      <h2 className="text-xl font-semibold text-foreground">Contact</h2>
      <p>
        Questions about a refund? Write to Sentinel Ltd. at the address below
        {SUPPORT_EMAIL ? <>, email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>,</> : null}
        .
      </p>
      <address className="not-italic text-sm text-muted-foreground">
        <strong className="text-foreground/75">Sentinel Ltd.</strong>
        <br />
        Aghmasheneblis 44
        <br />
        Kobuleti, Georgia
      </address>
    </LegalPageLayout>
  );
}
