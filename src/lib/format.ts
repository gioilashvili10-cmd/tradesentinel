export function fmtMoney(n: number, options?: { signed?: boolean }): string {
  const sign = n > 0 && options?.signed !== false ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(2)}`;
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
