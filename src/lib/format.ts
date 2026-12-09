export function fmtMoney(n: number, options?: { signed?: boolean }): string {
  const r = Math.round(n * 100) / 100; // float residue (5e-17) must not print as "+$0.00" / "-$0.00"
  const sign = r > 0 && options?.signed !== false ? "+" : r < 0 ? "-" : "";
  return `${sign}$${Math.abs(r).toFixed(2)}`;
}

export function formatCurrency(n: number, options?: { prefix?: string }): string {
  const prefix = options?.prefix ?? "$";
  const sign = n >= 0 ? "" : "-";
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}${prefix}${abs}`;
}

export function formatCompact(n: number): string {
  return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
}
