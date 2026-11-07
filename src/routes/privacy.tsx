import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/LegalPageLayout";
import { LEGAL_UPDATED, SUPPORT_EMAIL } from "@/lib/legal";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://tradesentinel.co/privacy" }],
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/privacy" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Privacy Notice — Trade Sentinel" },
      { name: "description", content: "How Sentinel Ltd. collects and processes personal data in Trade Sentinel." },
      { property: "og:title", content: "Privacy Notice — Trade Sentinel" },
      { property: "og:description", content: "How Sentinel Ltd. collects and processes personal data in Trade Sentinel." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPageLayout
      title="Privacy Notice"
      subtitle="How we collect, use, and protect your personal data while you use Trade Sentinel."
      icon="privacy"
      lastUpdated={LEGAL_UPDATED}
    >
      <p>
        This page is maintained by <strong>Sentinel Ltd.</strong> to explain how personal data is
        collected and used in the Trade Sentinel service ("Service").
      </p>

      <h2 className="text-xl font-semibold text-foreground">1. Who we are</h2>
      <p>
        <strong>Sentinel Ltd.</strong> is the data controller for personal data processed through
        Trade Sentinel. When you use the Service, Sentinel Ltd. determines the purposes and means of
        the processing described below.
      </p>
      <address className="not-italic text-sm text-muted-foreground">
        <strong className="text-foreground/75">Sentinel Ltd.</strong>
        <br />
        Aghmasheneblis 44
        <br />
        Kobuleti, Georgia
      </address>

      <h2 className="text-xl font-semibold text-foreground">2. Data we collect</h2>
      <ul className="list-disc pl-6 space-y-1">
        <li>
          <strong>Account data:</strong> email address, password hash, username, and avatar image.
        </li>
        <li>
          <strong>Trading data you enter:</strong> account nicknames, trade details, notes, chart
          screenshots, tags, and journal entries.
        </li>
        <li>
          <strong>Usage & telemetry:</strong> pages viewed, feature usage, timestamps, device and
          browser identifiers, and approximate IP-based location.
        </li>
        <li>
          <strong>Support communications:</strong> messages you send us and metadata about those
          messages.
        </li>
      </ul>
      <p>
        Payment-card details are collected directly by Paddle, our Merchant of Record, and are not
        stored by Sentinel Ltd.
      </p>

      <h2 className="text-xl font-semibold text-foreground">3. Why we use it</h2>
      <ul className="list-disc pl-6 space-y-1">
        <li>
          To create and secure your account and authenticate you (contract performance, legitimate
          interests).
        </li>
        <li>
          To provide the Service — store your trades, render analytics, and sync across devices
          (contract performance).
        </li>
        <li>
          To detect abuse, fraud, and security incidents (legitimate interests, legal obligation).
        </li>
        <li>To improve and debug the Service using aggregated usage data (legitimate interests).</li>
        <li>To handle customer support requests (contract performance, legitimate interests).</li>
        <li>
          To send transactional or product emails you have opted in to (consent, contract
          performance).
        </li>
      </ul>

      <h2 className="text-xl font-semibold text-foreground">4. Who we share data with</h2>
      <ul className="list-disc pl-6 space-y-1">
        <li>
          <strong>Hosting & infrastructure providers</strong> that run the Service on our behalf
          (application hosting, database, storage, and email delivery).
        </li>
        <li>
          <strong>Paddle</strong>, our Merchant of Record, for sale of the product, subscription
          management, payments, invoicing, and tax compliance.
        </li>
        <li>
          <strong>Professional advisers</strong> such as legal, accounting, and auditing providers
          where necessary.
        </li>
        <li>
          <strong>Authorities</strong> when required by applicable law or valid legal process.
        </li>
      </ul>
      <p>We do not sell personal data.</p>

      <h2 className="text-xl font-semibold text-foreground">5. International transfers</h2>
      <p>
        Some of our providers may process data outside your country of residence, including outside
        Georgia and the UK/EEA. Where applicable, we rely on Standard Contractual Clauses or
        equivalent safeguards to protect that data.
      </p>

      <h2 className="text-xl font-semibold text-foreground">6. Data retention</h2>
      <p>
        We keep your account and trading data for as long as your account is active. If you delete
        your account we will delete or anonymise your personal data within a reasonable period, except
        where we must keep records to comply with legal, tax, or accounting obligations, or to
        resolve disputes.
      </p>

      <h2 className="text-xl font-semibold text-foreground">7. Your rights</h2>
      <p>
        Under the Law of Georgia on Personal Data Protection and, where it applies to you, the GDPR /
        UK GDPR, you may have the right to access, correct, delete, or export your personal data, to
        restrict or object to certain processing, and to withdraw consent at any time. You can lodge
        a complaint with the Personal Data Protection Service of Georgia or, if you live in the
        UK/EEA, with your local supervisory authority. We will respond to verified requests within the
        time required by applicable law (within one month for GDPR requests).
      </p>

      <h2 className="text-xl font-semibold text-foreground">8. Security</h2>
      <p>
        We use appropriate technical and organisational measures to protect personal data, including
        encryption in transit, access controls, and row-level authorization for trading data. No
        system is perfectly secure, and you also play a role by keeping your credentials safe.
      </p>

      <h2 className="text-xl font-semibold text-foreground">9. Cookies and local storage</h2>
      <p>
        We use strictly necessary cookies and browser storage to keep you signed in and to remember
        your preferences (for example chart settings and layouts). We do not use advertising cookies
        or cross-site tracking. Our pages load web fonts from Google Fonts, which means your browser
        sends your IP address to Google when a page opens. You can control cookies and storage via
        your browser settings; disabling the essential ones will break sign-in.
      </p>

      <h2 className="text-xl font-semibold text-foreground">10. Contact</h2>
      <p>
        To exercise a privacy right or ask a question, write to Sentinel Ltd. at the address in
        section 1.
        {SUPPORT_EMAIL ? (
          <>
            {" "}You can also email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-primary hover:underline">{SUPPORT_EMAIL}</a>.
          </>
        ) : null}
      </p>
    </LegalPageLayout>
  );
}
