import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://tradesentinel.co/refunds" }],
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/refunds" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Refund Policy — Trade Sentinel" },
      { name: "description", content: "Refund policy for Trade Sentinel subscriptions by Sentinel Ltd." },
      { property: "og:title", content: "Refund Policy — Trade Sentinel" },
      { property: "og:description", content: "Refund policy for Trade Sentinel subscriptions by Sentinel Ltd." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: RefundsPage,
});

function RefundsPage() {
  return (
    <LegalPageLayout
      title="Refund Policy"
      subtitle="Our trial, cancellation, and refund terms for Trade Sentinel subscriptions."
      icon="refunds"
      lastUpdated={LEGAL_UPDATED}
    >
      <p>
        This page is maintained by <strong>Sentinel Ltd.</strong> and describes the refund policy for
        Trade Sentinel subscriptions.
      </p>

      <h2 className="text-xl font-semibold text-foreground">7-day free trial</h2>
      <p>
        Every new account includes <strong>7 days of full Pro access</strong> with no payment method
        required, and nothing is ever charged during it. When it ends you can stay on the free plan or
        subscribe to Pro. A Pro subscription is billed from the day you choose it, and you can cancel at
        any time from your account settings.
      </p>

      <h2 className="text-xl font-semibold text-foreground">30-day money-back guarantee</h2>
      <p>
        We offer a <strong>30-day money-back guarantee</strong> on Trade Sentinel subscriptions. If
        you are not satisfied with your purchase, you can request a full refund within 30 days of your
        original order date.
      </p>

      <h2 className="text-xl font-semibold text-foreground">How to request a refund</h2>
      <p>
        Refunds are processed by our Merchant of Record, <strong>Paddle</strong>. To request a refund:
      </p>
      <ol className="list-decimal pl-6 space-y-1">
        <li>
          Visit{" "}
          <a
            href="https://paddle.net"
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            paddle.net
          </a>{" "}
          and look up your order using the email address you used at checkout, or
        </li>
        <li>
          Write to Sentinel Ltd. at the address below{SUPPORT_EMAIL ? <> or email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a></> : null}
          {" "}and we will forward the request to Paddle on your behalf.
        </li>
      </ol>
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

      <h2 className="text-xl font-semibold text-foreground">After the 30-day refund window</h2>
      <p>
        After 30 days, subscriptions are non-refundable for the remainder of the current billing
        period, but you can still cancel at any time to prevent future renewals. You will keep access
        until the end of the period you have already paid for.
      </p>

      <h2 className="text-xl font-semibold text-foreground">Your statutory rights</h2>
      <p>
        This policy does not affect any rights you have by law as a consumer, such as a right to
        cancel or to a remedy where the Service is not as described. Paddle's{" "}
        <a href="https://www.paddle.com/legal/checkout-buyer-terms" target="_blank" rel="noreferrer" className="text-primary hover:underline">Buyer Terms</a>{" "}
        also apply to your purchase.
      </p>

      <h2 className="text-xl font-semibold text-foreground">Contact</h2>
      <p>
        Questions about a refund? Write to Sentinel Ltd. at the address below
        {SUPPORT_EMAIL ? <>, email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>,</> : null}
        {" "}or reach Paddle directly at{" "}
        <a
          href="https://paddle.net"
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          paddle.net
        </a>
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
