/** Format a dollar amount, dropping ".00" on whole numbers and adding thousands separators. */
export function fmtMoney(n: number, opts: { signed?: boolean } = {}): string {
  const { signed = true } = opts;
  const sign = n > 0 ? (signed ? "+" : "") : n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const isWhole = Math.abs(abs - Math.round(abs)) < 0.005;
  const body = isWhole
    ? Math.round(abs).toLocaleString()
    : abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}$${body}`;
}
