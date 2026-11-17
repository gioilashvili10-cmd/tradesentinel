/**
 * "Market-moving" headline filter — the FinancialJuice idea: keep what can move index futures, drop the rest.
 *
 * A headline counts when it
 *   1. names a market topic on its own (Fed, CPI, tariffs, oil supply, mega-cap earnings, yields …), or
 *   2. pairs a hard-news event (strike, missile, ceasefire …) with a power that matters to markets (Iran, Russia, China …).
 * Anything that is obviously sport / celebrity / crime / lifestyle is vetoed unless it also carries a core macro term.
 * Single common words ("oil", "gold", "strike", "china", "stocks") never qualify alone — that is what let random stories through.
 */
const rx = (words: string[]) => new RegExp(`(?:^|[^a-z0-9])(?:${words.join("|")})(?![a-z0-9])`, "i");

/** Macro / policy terms that matter by themselves. */
const CORE = rx([
  "fed", "fomc", "federal reserve", "powell", "waller", "bowman", "bessent", "lagarde", "ueda", "goolsbee", "kashkari", "musalem", "hammack", "schmid", "miran", "hassett", "barkin", "bostic",
  "rate (?:cuts?|hikes?|decisions?)", "interest rates?", "inflation", "disinflation", "cpi", "pce", "ppi", "core prices?",
  "nonfarm", "non-farm", "payrolls?", "jobs report", "jobless claims", "unemployment rate", "jolts", "job openings", "adp",
  "gdp", "recession", "stagflation", "retail sales", "ism", "pmi", "consumer (?:confidence|sentiment)", "housing starts", "durable goods", "trade balance",
  "treasur(?:y|ies)", "bond (?:yields?|market|sell-?off)", "10-year", "yield curve",
  "tariffs?", "trade (?:deal|talks|war|truce|tensions)", "sanctions?", "export controls?",
  "opec\\+?", "crude", "brent", "wti", "oil (?:prices?|futures|output|production|supply|exports?|demand|inventories|tankers?)", "gasoline prices?", "natural gas prices?",
  "debt ceiling", "government shutdown", "shutdown", "bank (?:failure|run|collapse)", "credit (?:rating|downgrade)", "sovereign downgrade",
  "ecb", "boj", "boe", "snb", "rba", "bank of (?:japan|england|canada)", "stimulus", "quantitative (?:easing|tightening)", "balance sheet",
]);

/** Market words that count unless the story is clearly something else. */
const SOFT = rx([
  "wall street", "stock market", "stocks", "equities", "s&p(?: 500)?", "nasdaq", "dow jones", "dow", "russell 2000", "futures", "vix", "volatility",
  "bitcoin", "ether(?:eum)?", "crypto", "spot etf", "dollar", "yen", "euro", "sterling", "yuan", "gold prices?", "silver prices?", "copper",
  "selloff", "sell-off", "rally", "plunge[sd]?", "soar[sd]?", "tumble[sd]?", "record high", "circuit breaker", "trading halt",
  "ipo", "merger", "takeover", "buyback", "bankruptcy", "default",
]);

/** Mega-caps / market-wide names: only with something that moves the share price. */
const MEGA = rx(["nvidia", "apple", "microsoft", "tesla", "amazon", "alphabet", "google", "meta", "jpmorgan", "goldman sachs", "berkshire", "openai", "tsmc", "intel", "amd", "broadcom", "oracle", "boeing", "exxon", "chevron"]);
const MEGA_CTX = rx(["earnings", "results", "guidance", "forecast", "shares", "stock", "revenue", "profit", "outlook", "chips?", "ai", "export", "ban", "antitrust", "fine", "deal", "ceo", "layoffs?", "recall", "downgrade[sd]?", "upgrade[sd]?"]);

/** Hard-news events + the powers whose actions move markets. Both are required. */
const EVENT = rx(["war", "wars", "strikes?", "attacks?", "missiles?", "drones?", "troops", "explosions?", "ceasefire", "cease-fire", "invasion", "invades?", "nuclear", "blockade", "coup", "airstrikes?", "hostages?", "escalat\\w*", "retaliat\\w*", "mobili[sz]ation", "talks", "summit", "truce"]);
const ACTOR = rx([
  "iran", "israel", "gaza", "hamas", "hezbollah", "houthis?", "red sea", "hormuz", "suez", "russia", "ukraine", "china", "taiwan", "north korea", "nato", "saudi", "venezuela",
  "pentagon", "kremlin", "putin", "xi", "trump", "white house", "syria", "lebanon", "yemen", "india", "pakistan", "opec",
]);

/** Sport, celebrity, crime, lifestyle, accidents — not market news. */
const DENY = rx([
  "football", "soccer", "nba", "nfl", "nhl", "mlb", "premier league", "champions league", "world cup", "cricket", "tennis", "golf", "rugby", "formula 1", "f1", "olympics?", "medal", "wrestling", "boxing", "ufc",
  "celebrity", "actor", "actress", "singer", "album", "movie", "film", "box office", "tv show", "netflix series", "recipe", "horoscope", "royal", "prince", "princess", "wedding", "fashion", "festival", "concert", "lottery",
  "murder(?:ed)?", "stabb\\w*", "shot dead", "rape", "tourists?", "viral", "zoo", "dog", "cat", "pet", "police", "arrested", "jailed", "sentenced", "trial", "missing", "obituary", "dies", "died", "funeral",
  "plane crash", "car crash", "bus crash", "train crash", "crash(?:ed|es) into", "wildfire", "flood(?:s|ing)?", "earthquake", "hurricane", "storm", "weather",
]);

export function isMarketMoving(title: string): boolean {
  const t = title.replace(/\s+/g, " ").trim();
  if (t.length < 12) return false;
  const core = CORE.test(t);
  if (core) return true;
  if (DENY.test(t)) return false;
  if (SOFT.test(t)) return true;
  if (MEGA.test(t) && MEGA_CTX.test(t)) return true;
  return EVENT.test(t) && ACTOR.test(t);
}

/**
 * Official feeds are not all news either: the Fed's press page is mostly enforcement and applications, and BLS "latest"
 * is every table it publishes. Speeches are always relevant (a Fed speaker moves markets), the rest must match a release.
 */
const FED_PRESS_KEEP = rx(["fomc", "federal open market committee", "monetary policy", "minutes", "discount rate", "interest on reserve", "beige book", "stress test", "projections", "balance sheet", "federal reserve issues", "statement", "chair", "powell", "financial stability"]);
const FED_PRESS_DROP = rx(["enforcement", "consent order", "formal agreement", "penalty", "terminat\\w*", "application", "approval of", "approves", "proposal", "comment period", "community", "consumer compliance", "payments?", "supervision"]);
const BLS_KEEP = rx(["employment situation", "consumer price index", "producer price index", "job openings", "jolts", "import (?:and export )?prices", "employment cost", "productivity", "real earnings", "unemployment", "jobs", "payrolls?", "state employment"]);

export function isOfficialMoving(source: string, title: string): boolean {
  if (source === "Fed speeches") return true;
  if (source === "Federal Reserve") return FED_PRESS_KEEP.test(title) && !(FED_PRESS_DROP.test(title) && !/fomc|monetary policy|minutes|discount rate/i.test(title));
  if (source === "BLS") return BLS_KEEP.test(title);
  return isMarketMoving(title);
}

/** Lower-cased, punctuation-free key so the same story from two outlets collapses into one row. */
export const headlineKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ").trim().slice(0, 70);
