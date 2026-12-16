import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FREE_ACCOUNT_LIMIT, PRICES, CARD_TRIAL_DAYS, money } from "@/lib/billing";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { LightLanding } from "@/components/landing/light/LightLanding";

const FAQ: { q: string; a: string }[] = [
            {
              q: "How much does Essence cost?",
              a: `Essence is free to start. The journal (unlimited trades and up to ${FREE_ACCOUNT_LIMIT} accounts), analytics, calendar, reviews and share cards need no card. Pro adds unlimited accounts, the discipline checklist, the session breakdown and the appearance studio. Pro is ${money(PRICES.monthly)}/month or ${money(PRICES.yearly)}/year, and you can cancel any time. New accounts can try the monthly plan free for ${CARD_TRIAL_DAYS} days (a card is required, and nothing is charged until the trial ends). The final price, including any taxes for your region, is shown in the checkout before you confirm.`,
            },
            {
              q: "Which markets and instruments does it support?",
              a: "You can log trades across futures, forex, stocks, options, and crypto. Every trade supports custom position sizing, R:R tracking, tags, sessions, screenshots, and notes.",
            },
            {
              q: "Can I cancel my subscription anytime?",
              a: "Yes. You can cancel your Pro subscription at any time from Settings → Billing. You keep Pro access until the end of your current billing period, and all your logged trades stay safe in your account.",
            },
            {
              q: "What happens to my data if I cancel or downgrade?",
              a: "Your trades, accounts, screenshots, and settings are always preserved — they're tied to your account, not your subscription. When you resubscribe, everything appears exactly as you left it.",
            },
            {
              q: "Is my trading data private and secure?",
              a: "Yes. Your data is stored on encrypted infrastructure, isolated per user with row-level security, and never shared, resold, or used to train models. Only you can access your trades.",
            },
            {
              q: "How does billing work?",
              a: "Payments are processed securely by our payment partner, Whop. You'll receive a receipt by email, and the final price, including any applicable taxes, is shown before you confirm.",
            },
            {
              q: "Do you offer refunds?",
              a: "Yes — see our Refund Policy linked in the footer. If something goes wrong or the product isn't the right fit, contact support and we'll make it right.",
            },
            {
              q: "Is Essence financial advice?",
              a: "No. Essence is an analytical journaling and educational tool. We don't provide financial advice, investment advice, trading signals, or broker services. All trading decisions are yours.",
            },
];

/** A price that glides from its old value to the new one (a plain rAF tween; no animation library needed). */

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co" },
      { property: "og:image", content: "https://tradesentinel.co/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://tradesentinel.co/og-image.png" },
      { title: "Essence — Trading Journal & Performance Analytics" },
      { name: "description", content: "Essence is a trading journal and performance analytics platform. Log trades, track your psychology, find your edge in real R and review your results to trade with discipline. Free to start." },
      { property: "og:title", content: "Essence — Trading Journal & Performance Analytics" },
      { property: "og:description", content: "A trading journal and performance analytics platform for disciplined traders. Free to start." },
      { property: "og:site_name", content: "Essence" },
      { name: "twitter:title", content: "Essence — Trading Journal & Performance Analytics" },
      { name: "twitter:description", content: "A trading journal and performance analytics platform for disciplined traders. Free to start." },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": "https://tradesentinel.co/#org", name: "Essence", url: "https://tradesentinel.co/", logo: "https://tradesentinel.co/icon-512.png" },
            {
              "@type": "SoftwareApplication",
              name: "Essence",
              url: "https://tradesentinel.co/",
              applicationCategory: "FinanceApplication",
              operatingSystem: "Web",
              description: "A trading journal with performance analytics and discipline tools for traders.",
              offers: [
                { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
                { "@type": "Offer", name: "Pro Monthly", price: String(PRICES.monthly), priceCurrency: "USD" },
                { "@type": "Offer", name: "Pro Yearly", price: String(PRICES.yearly), priceCurrency: "USD" },
              ],
            },
            {
              "@type": "FAQPage",
              mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
          ],
        }),
      },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co" }, { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap" }],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(Boolean(session)));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Returning from "Continue with Google": the OAuth redirect lands here, so forward the signed-in user to the app.
  useEffect(() => {
    let flagged = false;
    try { flagged = sessionStorage.getItem("ts:oauth-return") === "1"; } catch {}
    // also recognise an OAuth callback by its URL, in case the flag was lost
    if (/[#&?](access_token|code)=/.test(window.location.hash + window.location.search)) flagged = true;
    if (!flagged) return;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      let pending: string | null = null;
      try {
        sessionStorage.removeItem("ts:oauth-return");
        pending = sessionStorage.getItem("ts:postAuthCheckout");
      } catch {}
      if (pending === "pro_monthly" || pending === "pro_yearly") {
        navigate({ to: "/checkout/$cycle", params: { cycle: pending === "pro_yearly" ? "yearly" : "monthly" } });
        window.setTimeout(() => { try { sessionStorage.removeItem("ts:postAuthCheckout"); } catch {} }, 1000);
      } else {
        navigate({ to: "/dashboard" });
      }
    };
    void supabase.auth.getSession().then(({ data }) => { if (data.session) go(); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) go();
    });
    // If we're back here with no session, Google sign-in silently failed: send the user to /auth with the reason.
    const t = window.setTimeout(() => {
      if (done) return;
      let why = "provider returned to the site without signing in";
      try {
        const d = sessionStorage.getItem("ts:oauth-direct-err");
        if (d) why = d;
        sessionStorage.removeItem("ts:oauth-return");
        sessionStorage.removeItem("ts:oauth-direct-err");
        sessionStorage.setItem("ts:oauth-failed", why);
      } catch {}
      navigate({ to: "/auth" });
    }, 4000);
    return () => { sub.subscription.unsubscribe(); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pendingPlan, setPendingPlan] = useState<"pro_monthly" | "pro_yearly" | null>(null);

  const startTrial = async (priceId: "pro_monthly" | "pro_yearly") => {
    const session = getSession();
    if (!session) {
      try { sessionStorage.setItem("ts:postAuthCheckout", priceId); } catch {}
      navigate({ to: "/auth" });
      return;
    }
    setPendingPlan(priceId);
    const cycle = priceId === "pro_yearly" ? "yearly" : "monthly";
    navigate({ to: "/checkout/$cycle", params: { cycle } });
  };

  const goStart = () => {
    const session = getSession();
    if (session) navigate({ to: "/dashboard" });
    else navigate({ to: "/auth" });
  };

  return (
    <LightLanding
      signedIn={signedIn}
      faq={FAQ}
      freeAccountLimit={FREE_ACCOUNT_LIMIT}
      pendingPlan={pendingPlan}
      onStart={goStart}
      onLogin={() => navigate({ to: "/auth" })}
      onStartTrial={startTrial}
    />
  );
}
