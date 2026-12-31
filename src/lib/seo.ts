/**
 * One place for the facts search engines and AI assistants read about Realm.
 * Rule: every statement here must be something the product really does today.
 */
import { FREE_ACCOUNT_LIMIT, PRICES } from "@/lib/billing";

export const SITE = "https://tradesentinel.co";
export const BRAND = "Realm";
export const OG_IMAGE = `${SITE}/og-image.png`;

export const DEFINITION =
  "Realm is a web-based trading journal and performance analytics app for futures, forex, stocks, options and crypto traders. You log each trade yourself, and Realm shows your results in money and in R, on a calendar, and alongside your notes, screenshots and psychology tags.";

const ORG_ID = `${SITE}/#org`;
const APP_ID = `${SITE}/#app`;

export const organizationLd = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: BRAND,
  legalName: "Sentinel Ltd.",
  url: `${SITE}/`,
  logo: `${SITE}/icon-512.png`,
  address: { "@type": "PostalAddress", streetAddress: "Aghmasheneblis 44", addressLocality: "Kobuleti", addressCountry: "GE" },
};

export const softwareLd = {
  "@type": "SoftwareApplication",
  "@id": APP_ID,
  name: BRAND,
  url: `${SITE}/`,
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  description: DEFINITION,
  publisher: { "@id": ORG_ID },
  featureList: [
    "Manual trade logging with entry, exit, size, risk and result",
    "Automatic profit and loss for supported futures contracts",
    "Results in R and win rate",
    "Monthly profit and loss calendar",
    "Chart screenshots, notes, strategy and psychology tags",
    "Trade reviews",
    "Multiple trading accounts, including prop firm evaluation rules",
    "Sync of your journal across devices",
  ],
  offers: [
    { "@type": "Offer", name: `Free (up to ${FREE_ACCOUNT_LIMIT} accounts)`, price: "0", priceCurrency: "USD" },
    { "@type": "Offer", name: "Realm+ Monthly", price: String(PRICES.monthly), priceCurrency: "USD" },
    { "@type": "Offer", name: "Realm+ Yearly", price: String(PRICES.yearly), priceCurrency: "USD" },
  ],
};

export const jsonLd = (...graph: object[]) => ({
  type: "application/ld+json",
  children: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }),
});

/** Head tags for a public content page: title, description, canonical, social cards and structured data. */
export function contentHead({ path, title, description, crumb }: { path: string; title: string; description: string; crumb: string }) {
  const url = `${SITE}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: BRAND },
      { property: "og:url", content: url },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: OG_IMAGE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [
      jsonLd(organizationLd, softwareLd, { "@type": "WebPage", "@id": `${url}#page`, url, name: title, description, about: { "@id": APP_ID } }, {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: BRAND, item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: crumb, item: url },
        ],
      }),
    ],
  };
}
