import { Link } from "@tanstack/react-router";

const PAGES = [
  { to: "/trading-journal", label: "Trading journal" },
  { to: "/futures-trading-journal", label: "Futures trading journal" },
  { to: "/automated-trade-syncing", label: "Automated trade syncing" },
  { to: "/trading-journal-alternatives", label: "Trading journal alternatives" },
] as const;

/** Call to action and links between the product pages, shown under each of them. */
export function ProductPageFooter() {
  return (
    <div>
      <p className="font-semibold text-foreground">Start with Realm</p>
      <p className="mt-1">
        The free plan needs no card. <Link to="/auth" className="underline">Create an account</Link> or{" "}
        <Link to="/" className="underline">see the homepage</Link>.
      </p>
      <nav aria-label="More about Realm" className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
        {PAGES.map((p) => (
          <Link key={p.to} to={p.to} className="underline" activeProps={{ "aria-current": "page" }}>
            {p.label}
          </Link>
        ))}
      </nav>
      <p className="mt-4 text-xs">
        Realm is a journaling and analytics tool made by Sentinel Ltd. It does not give financial advice or trading signals, and it
        does not place trades. Trading involves a high risk of loss.
      </p>
    </div>
  );
}
