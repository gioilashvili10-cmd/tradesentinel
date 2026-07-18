import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    meta: [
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
    <div className="min-h-screen bg-background text-foreground/85">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Link to="/" className="text-primary text-sm hover:underline">← Back to home</Link>
        <h1 className="mt-6 text-4xl font-bold text-foreground">Refund Policy</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: July 17, 2026</p>

        <div className="prose prose-invert mt-10 space-y-6 text-foreground/75 leading-relaxed">
          <p>
            This page is maintained by <strong>Sentinel Ltd.</strong> and describes the refund
            policy for Trade Sentinel subscriptions.
          </p>

          <h2 className="text-xl font-semibold text-foreground">30-day money-back guarantee</h2>
          <p>
            We offer a <strong>30-day money-back guarantee</strong> on Trade Sentinel subscriptions.
            If you're not satisfied with your purchase, you can request a full refund within 30 days
            of your original order date.
          </p>

          <h2 className="text-xl font-semibold text-foreground">Free trial</h2>
          <p>
            New Pro subscriptions include a 7-day free trial. You are not charged during the trial,
            and you can cancel at any time before it ends from your account settings; no refund is
            needed because no payment has been taken.
          </p>

          <h2 className="text-xl font-semibold text-foreground">How to request a refund</h2>
          <p>
            Refunds are processed by our Merchant of Record, <strong>Paddle</strong>. To request a
            refund:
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
              Contact Sentinel Ltd. support from inside the app and we will forward the request to
              Paddle on your behalf.
            </li>
          </ol>
          <p>
            Refunds are issued to your original payment method. Depending on your bank, funds may
            take several business days to appear.
          </p>

          <h2 className="text-xl font-semibold text-foreground">After the 30-day window</h2>
          <p>
            After 30 days, subscriptions are non-refundable for the remainder of the current billing
            period, but you can cancel at any time from your account settings to prevent future
            renewals. You will keep access until the end of the period you have already paid for.
          </p>

          <h2 className="text-xl font-semibold text-foreground">Contact</h2>
          <p>
            Questions about a refund? Contact Sentinel Ltd. through the support form or account
            settings inside the app, or reach Paddle directly at{" "}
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
            123 Business Street, Suite 100
            <br />
            London, EC1A 1BB, United Kingdom
          </address>
        </div>
      </div>
    </div>
  );
}
