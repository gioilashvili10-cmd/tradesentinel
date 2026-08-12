export function formatCurrency(n: number, options?: { prefix?: string }): string {
  const prefix = options?.prefix ?? "$";
  const sign = n >= 0 ? "" : "-";
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}${prefix}${abs}`;
}

export function formatCompact(n: number): string {
  return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
}
