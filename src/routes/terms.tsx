import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

export const Route = createFileRoute("/terms")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://tradesentinel.co/terms" }],
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/terms" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Terms of Service — Trade Sentinel" },
      { name: "description", content: "Terms of Service for Trade Sentinel by Sentinel Ltd." },
      { property: "og:title", content: "Terms of Service — Trade Sentinel" },
      { property: "og:description", content: "Terms of Service for Trade Sentinel by Sentinel Ltd." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPageLayout
      title="Terms of Service"
      subtitle="The rules and responsibilities that govern your use of Trade Sentinel."
      icon="terms"
      lastUpdated={LEGAL_UPDATED}
    >
      <p>
        This page is maintained by <strong>Sentinel Ltd.</strong> to describe the terms that govern
        your use of the Trade Sentinel service ("Service"). By creating an account or continuing to
        use the Service you agree to these Terms. If you do not agree, do not use the Service.
      </p>

      <h2 className="text-xl font-semibold text-foreground">1. Who we are</h2>
      <p>
        The Service is provided by <strong>Sentinel Ltd.</strong> ("Sentinel Ltd.", "we", "us"). When
        you use Trade Sentinel you are contracting with Sentinel Ltd.
      </p>
      <address className="not-italic text-sm text-muted-foreground">
        <strong className="text-foreground/75">Sentinel Ltd.</strong>
        <br />
        Aghmasheneblis 44
        <br />
        Kobuleti, Georgia
      </address>

      <h2 className="text-xl font-semibold text-foreground">2. The Service</h2>
      <p>
        Trade Sentinel is a trading journal and analytics tool that lets individual traders log
        trades, review performance, and visualize their results. The Service is provided for personal
        analysis and educational purposes only.
      </p>

      <h3 className="text-base font-semibold text-foreground">Market data, replays and simulated results</h3>
      <p>
        The replay / backtesting tools run on historical market data supplied by third parties and
        simulate order execution. That data may be delayed, incomplete or inaccurate, and simulated
        results are hypothetical: they do not reflect slippage, liquidity, fees or the psychological
        pressure of live trading, and they are not a prediction or promise of future results. The
        data is provided only for your personal use inside the Service and may not be copied,
        redistributed or resold.
      </p>

      <div
        className="rounded-xl border border-primary/30 bg-primary/10 p-5"
        style={{ boxShadow: "0 0 25px rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))" }}
      >
        <p className="font-bold text-primary">
          Trading Risk Disclaimer: Trade Sentinel is an analytical tool and software service. We do not
          provide financial advice, investment advice, trading signals, or brokerage services. Trading
          financial markets involves substantial risk, and users are solely responsible for their own
          trading decisions and outcomes.
        </p>
      </div>

      <h2 className="text-xl font-semibold text-foreground">3. Eligibility & accounts</h2>
      <p>
        You must be at least 18 years old and of legal age in your jurisdiction to use the Service. You are responsible for
        keeping your credentials confidential and for all activity that happens under your account,
        and you agree to provide accurate information and keep it up to date.
      </p>

      <h2 className="text-xl font-semibold text-foreground">4. Acceptable use</h2>
      <p>You agree not to misuse the Service. In particular, you must not:</p>
      <ul className="list-disc pl-6 space-y-1">
        <li>use the Service for unlawful, fraudulent, or abusive purposes;</li>
        <li>infringe intellectual-property or privacy rights of others;</li>
        <li>upload malware or attempt to probe, scan, or breach the security of the Service;</li>
        <li>scrape, crawl, or extract data at scale, or resell or redistribute the Service;</li>
        <li>use the Service to generate, distribute, or facilitate illegal financial content.</li>
      </ul>

      <h2 className="text-xl font-semibold text-foreground">5. Intellectual property</h2>
      <p>
        Sentinel Ltd. retains all rights, title, and interest in the Service, including its software,
        design, and branding. We grant you a limited, non-exclusive, non-transferable right to use the
        Service in accordance with your selected plan. Trade data you enter remains yours; you grant
        us a limited license to host and process it solely to provide the Service.
      </p>

      <h2 className="text-xl font-semibold text-foreground">6. Payments & subscriptions</h2>
      <p>
        Our order process is conducted by our online reseller <strong>Paddle.com</strong>.{" "}
        <strong>
          Paddle.com is the Merchant of Record for all our orders. They handle payments, taxes, and
          returns.
        </strong>{" "}
        Paddle provides all customer service inquiries and handles returns. Payment, billing, tax,
        cancellation, and refund mechanics are governed by Paddle's{" "}
        <a
          href="https://www.paddle.com/legal/checkout-buyer-terms"
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          Buyer Terms
        </a>
        . Subscriptions renew automatically at the end of each billing period until cancelled. You can
        cancel at any time via the billing portal in your account settings; cancellation takes effect
        at the end of the current period.
      </p>

      <h2 className="text-xl font-semibold text-foreground">7. Refunds</h2>
      <p>
        See our{" "}
        <Link to="/refunds" className="text-primary hover:underline">
          Refund Policy
        </Link>{" "}
        for details on how and when refunds are processed.
      </p>

      <h2 className="text-xl font-semibold text-foreground">8. Service availability & warranties</h2>
      <p>
        The Service is provided "as is". We do not guarantee that it will be uninterrupted,
        error-free, or that any specific results will be achieved. To the fullest extent permitted by
        law we disclaim all implied warranties, including merchantability and fitness for a particular
        purpose.
      </p>

      <h2 className="text-xl font-semibold text-foreground">9. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, Sentinel Ltd.'s aggregate liability arising from
        your use of the Service is capped at the fees you paid us in the twelve (12) months preceding
        the claim. We are not liable for indirect, consequential, or special damages, including loss
        of profits, trading losses, data, or goodwill. Nothing in these Terms excludes liability for
        fraud, death, or personal injury where required by law, or limits any statutory rights you have
        as a consumer.
      </p>

      <h2 className="text-xl font-semibold text-foreground">10. Suspension & termination</h2>
      <p>
        We may suspend or terminate your access to the Service if you materially breach these Terms,
        fail to pay applicable fees, create a security or fraud risk, or repeatedly violate our
        policies. You may cancel your subscription at any time. On termination we will keep your
        logged trades available for a reasonable export window before deletion.
      </p>

      <h2 className="text-xl font-semibold text-foreground">11. Changes to the Service and these Terms</h2>
      <p>
        We may update the Service and these Terms from time to time. Material changes will be
        communicated in-product or by email. Continued use of the Service after changes take effect
        constitutes acceptance of the updated Terms.
      </p>

      <h2 className="text-xl font-semibold text-foreground">12. Governing law</h2>
      <p>
        These Terms are governed by the laws of Georgia, without regard to conflict-of-laws
        principles. Disputes will be resolved in the competent courts of Georgia. If you are a
        consumer, this does not take away the protection of the mandatory consumer-protection rules
        of the country where you live, and you may also bring a claim in the courts of your country
        of residence where those rules allow it.
      </p>

      <h2 className="text-xl font-semibold text-foreground">13. Contact</h2>
      <p>
        Questions about these Terms? Write to Sentinel Ltd. at the address in section 1.
        {SUPPORT_EMAIL ? (
          <>
            {" "}You can also email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>.
          </>
        ) : null}{" "}
        Questions about payments, invoices or refunds can also go directly to Paddle at{" "}
        <a href="https://paddle.net" target="_blank" rel="noreferrer" className="text-primary hover:underline">paddle.net</a>.
      </p>
    </LegalPageLayout>
  );
}
