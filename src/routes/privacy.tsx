import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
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
    <div className="min-h-screen bg-background text-foreground/85">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <Link to="/" className="text-primary text-sm hover:underline">← Back to home</Link>
        <h1 className="mt-6 text-4xl font-bold text-foreground">Privacy Notice</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: July 17, 2026</p>

        <div className="prose prose-invert mt-10 space-y-6 text-foreground/75 leading-relaxed">
          <p>
            This page is maintained by Sentinel Ltd. to explain how personal data is collected and
            used in the Trade Sentinel service ("Service").
          </p>

          <h2 className="text-xl font-semibold text-foreground">1. Who we are</h2>
          <p>
            <strong>Sentinel Ltd.</strong> is the data controller for personal data processed through
            Trade Sentinel. When you use the Service, Sentinel Ltd. determines the purposes and
            means of the processing described below.
          </p>

          <h2 className="text-xl font-semibold text-foreground">2. Data we collect</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li><strong>Account data:</strong> email, password hash, username, avatar image.</li>
            <li><strong>Trading data you enter:</strong> account nicknames, trades, notes, chart screenshots, tags, and journal entries.</li>
            <li><strong>Usage & telemetry:</strong> pages viewed, feature usage, timestamps, device and browser identifiers, approximate IP-based location.</li>
            <li><strong>Support communications:</strong> messages you send us and metadata about those messages.</li>
          </ul>
          <p>
            Payment-card details are collected directly by Paddle, our Merchant of Record, and are
            not stored by Sentinel Ltd.
          </p>

          <h2 className="text-xl font-semibold text-foreground">3. Why we use it</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li>To create and secure your account and authenticate you (contract, legitimate interests).</li>
            <li>To provide the Service — store your trades, render analytics, sync across devices (contract).</li>
            <li>To detect abuse, fraud, and security incidents (legitimate interests, legal obligation).</li>
            <li>To improve and debug the Service using aggregated usage data (legitimate interests).</li>
            <li>To handle customer support requests (contract, legitimate interests).</li>
            <li>To send transactional or product emails you have opted in to (consent, contract).</li>
          </ul>

          <h2 className="text-xl font-semibold text-foreground">4. Who we share data with</h2>
          <ul className="list-disc pl-6 space-y-1">
            <li><strong>Hosting & infrastructure providers</strong> that run the Service on our behalf (application hosting, database, storage, email delivery).</li>
            <li><strong>Paddle</strong>, our Merchant of Record, for sale of the product, subscription management, payments, invoicing, and tax compliance.</li>
            <li><strong>Professional advisers</strong> such as legal, accounting, and auditing where necessary.</li>
            <li><strong>Authorities</strong> when required by applicable law or valid legal process.</li>
          </ul>
          <p>
            We do not sell personal data.
          </p>

          <h2 className="text-xl font-semibold text-foreground">5. International transfers</h2>
          <p>
            Some of our providers may process data outside your country of residence, including
            outside the UK/EEA. Where applicable, we rely on Standard Contractual Clauses or
            equivalent safeguards to protect that data.
          </p>

          <h2 className="text-xl font-semibold text-foreground">6. Retention</h2>
          <p>
            We keep your account and trading data for as long as your account is active. If you
            delete your account we will delete or anonymise your personal data within a reasonable
            period, except where we must keep records to comply with legal, tax, or accounting
            obligations, or to resolve disputes.
          </p>

          <h2 className="text-xl font-semibold text-foreground">7. Your rights</h2>
          <p>
            Depending on where you live, you may have the right to access, correct, delete, or
            export your personal data, to restrict or object to certain processing, and to withdraw
            consent. UK/EEA users additionally have the right to lodge a complaint with their local
            supervisory authority. We will respond to verified requests within the time required by
            applicable law (within one month for GDPR requests).
          </p>

          <h2 className="text-xl font-semibold text-foreground">8. Security</h2>
          <p>
            We use appropriate technical and organisational measures to protect personal data,
            including encryption in transit, access controls, and row-level authorization for
            trading data. No system is perfectly secure, and you also play a role by keeping your
            credentials safe.
          </p>

          <h2 className="text-xl font-semibold text-foreground">9. Cookies</h2>
          <p>
            We use strictly necessary cookies and local storage to keep you signed in and to store
            preferences. We may use limited analytics cookies to understand product usage in
            aggregate. You can control cookies via your browser settings; disabling essential
            cookies will break sign-in.
          </p>

          <h2 className="text-xl font-semibold text-foreground">10. Contact</h2>
          <p>
            To exercise a privacy right or ask a question, contact Sentinel Ltd. through the
            support form or account settings inside the app.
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
