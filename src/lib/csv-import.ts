import type { Direction, Session, Trade, TradeStatus } from "@/lib/trades";

export interface ParsedRowIssue {
  row: number;
  reason: string;
}

export interface CsvParseResult {
  trades: Trade[];
  skipped: ParsedRowIssue[];
  headers: string[];
}

/** Split a CSV line honouring quoted fields. */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === ";" || c === "\t") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function pick(headers: string[], candidates: string[]): number {
  const normed = headers.map(norm);
  for (const c of candidates) {
    const idx = normed.indexOf(norm(c));
    if (idx !== -1) return idx;
  }
  for (const c of candidates) {
    const key = norm(c);
    const idx = normed.findIndex((h) => h.includes(key));
    if (idx !== -1) return idx;
  }
  return -1;
}

function toNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[()$€£\s]/g, "").replace(/,/g, "");
  if (!cleaned) return undefined;
  const neg = /^\(.*\)$/.test(raw.trim()) || cleaned.startsWith("-");
  const n = Number(cleaned.replace(/^-/, ""));
  if (!Number.isFinite(n)) return undefined;
  return neg ? -n : n;
}

function toISO(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  if (!s) return undefined;
  // Normalize "2024.05.12 14:30:00" (MT5) and "05/12/2024 14:30"
  const candidates = [s, s.replace(/\./g, "-").replace(" ", "T"), s.replace(" ", "T")];
  for (const c of candidates) {
    const d = new Date(c);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return undefined;
}

function sessionFromISO(iso: string | undefined): Session | undefined {
  if (!iso) return undefined;
  const h = new Date(iso).getUTCHours();
  if (h >= 0 && h < 7) return "Asian";
  if (h >= 7 && h < 12) return "London";
  if (h >= 12 && h < 14) return "Overlap";
  if (h >= 14 && h < 21) return "New York";
  return "Asian";
}

/**
 * Parse a broker CSV export (Tradovate, MT5, NinjaTrader, TradingView, …) into
 * Trade records. Column names are fuzzy-matched, so most exports work as-is.
 */
export function parseTradesCsv(text: string, accountId?: string): CsvParseResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { trades: [], skipped: [{ row: 0, reason: "File has no data rows" }], headers: [] };

  const headers = splitLine(lines[0]);
  const iSymbol = pick(headers, ["symbol", "ticker", "instrument", "contract", "market", "product"]);
  const iSide = pick(headers, ["side", "direction", "type", "buysell", "action", "b/s", "position"]);
  const iQty = pick(headers, ["qty", "quantity", "volume", "size", "contracts", "lots", "filledqty"]);
  const iEntry = pick(headers, ["entryprice", "buyprice", "openprice", "priceopen", "avgentry", "entry"]);
  const iExit = pick(headers, ["exitprice", "sellprice", "closeprice", "priceclose", "avgexit", "exit"]);
  const iPnl = pick(headers, ["pnl", "netpnl", "profit", "realizedpnl", "grosspnl", "p/l", "profitloss", "netprofit"]);
  const iRisk = pick(headers, ["risk", "risked", "riskamount", "maxloss"]);
  const iOpen = pick(headers, ["boughttimestamp", "opentime", "entrytime", "opened", "timeopen", "datetime", "date", "time"]);
  const iClose = pick(headers, ["soldtimestamp", "closetime", "exittime", "closed", "timeclose"]);
  const iNotes = pick(headers, ["notes", "comment", "comments", "tags"]);

  const trades: Trade[] = [];
  const skipped: ParsedRowIssue[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cells = splitLine(lines[r]);
    const ticker = (iSymbol >= 0 ? cells[iSymbol] : "")?.toUpperCase();
    if (!ticker) { skipped.push({ row: r + 1, reason: "Missing symbol" }); continue; }

    const pnl = iPnl >= 0 ? toNumber(cells[iPnl]) : undefined;
    const entryPrice = iEntry >= 0 ? toNumber(cells[iEntry]) : undefined;
    const exitPrice = iExit >= 0 ? toNumber(cells[iExit]) : undefined;
    const qty = iQty >= 0 ? Math.abs(toNumber(cells[iQty]) ?? 0) || undefined : undefined;

    const sideRaw = (iSide >= 0 ? cells[iSide] : "").toLowerCase();
    let direction: Direction = /sell|short|-/.test(sideRaw) ? "Short" : "Long";
    if (!sideRaw && entryPrice != null && exitPrice != null && pnl != null) {
      const longPnl = (exitPrice - entryPrice) * (pnl < 0 ? 1 : 1);
      direction = Math.sign(longPnl) === Math.sign(pnl) ? "Long" : "Short";
    }

    let net = pnl;
    if (net == null && entryPrice != null && exitPrice != null) {
      const diff = direction === "Long" ? exitPrice - entryPrice : entryPrice - exitPrice;
      net = diff * (qty ?? 1);
    }
    if (net == null) { skipped.push({ row: r + 1, reason: "No P&L or price data" }); continue; }

    const status: TradeStatus = net > 0 ? "Win" : net < 0 ? "Loss" : "Break-Even";
    const risked = (iRisk >= 0 ? toNumber(cells[iRisk]) : undefined) ?? Math.abs(net);
    const entryTime = iOpen >= 0 ? toISO(cells[iOpen]) : undefined;
    const exitTime = iClose >= 0 ? toISO(cells[iClose]) : undefined;
    const datetime = entryTime ?? exitTime ?? new Date().toISOString();

    trades.push({
      id: crypto.randomUUID(),
      datetime,
      ticker,
      direction,
      status,
      risked: Math.abs(risked) || Math.abs(net),
      returned: net > 0 ? net : 0,
      entryPrice,
      exitPrice,
      quantity: qty,
      entryTime,
      exitTime,
      session: sessionFromISO(datetime),
      notes: iNotes >= 0 && cells[iNotes] ? cells[iNotes] : undefined,
      accountId,
      ...(net < 0 ? { risked: Math.abs(risked) || Math.abs(net), returned: 0 } : {}),
    });

    // Losses are represented as risked > 0 / returned 0; break-even returns the risk back.
    const last = trades[trades.length - 1];
    if (status === "Break-Even") last.returned = last.risked;
    if (status === "Loss") { last.risked = Math.abs(net); last.returned = 0; }
    if (status === "Win") { last.risked = Math.abs(risked) === Math.abs(net) ? Math.abs(net) : Math.abs(risked); last.returned = Math.abs(risked) === Math.abs(net) ? Math.abs(net) * 2 : Math.abs(risked) + net; }
  }

  return { trades, skipped, headers };
}
