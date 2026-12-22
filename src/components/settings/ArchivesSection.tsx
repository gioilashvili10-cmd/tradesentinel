import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { Glyph } from "@/components/Glyph";
import { FirmMark } from "@/components/FirmMark";
import {
  type Account,
  type AccountType,
  accountEquity,
  deleteAccount,
  loadAccounts,
  onAccountsChange,
  restoreAccount,
} from "@/lib/accounts";
import { loadTrades } from "@/lib/trades";

const TYPE_DOT: Record<AccountType, string> = {
  Live: "bg-primary",
  Funded: "bg-primary",
  Evaluation: "bg-amber-300",
  Demo: "bg-muted-foreground/60",
};

type Row = { account: Account; pnl: number; trades: number };

function read(): { rows: Row[]; total: number } {
  const all = loadAccounts();
  const archived = all.filter((a) => a.archived);
  const stats = new Map<string, { pnl: number; n: number }>();
  for (const t of loadTrades()) {
    if (!t.accountId) continue;
    const s = stats.get(t.accountId) ?? { pnl: 0, n: 0 };
    s.pnl += t.returned;
    s.n += 1;
    stats.set(t.accountId, s);
  }
  return {
    rows: archived.map((account) => ({ account, pnl: stats.get(account.id)?.pnl ?? 0, trades: stats.get(account.id)?.n ?? 0 })),
    total: all.length,
  };
}

export function ArchivesSection() {
  const [{ rows, total }, setData] = useState<{ rows: Row[]; total: number }>({ rows: [], total: 0 });

  useEffect(() => {
    const sync = () => setData(read());
    sync();
    const off = onAccountsChange(sync);
    window.addEventListener("ts-trades-change", sync);
    return () => {
      off();
      window.removeEventListener("ts-trades-change", sync);
    };
  }, []);

  function remove(a: Account) {
    if (total <= 1) {
      toast.error("You must keep at least one account.");
      return;
    }
    if (!confirm(`Delete "${a.name}" for good? Its trades stay in your Realm.`)) return;
    deleteAccount(a.id);
    toast.success("Account deleted");
  }

  return (
    <section>
      <div className="flex items-end justify-between gap-4 border-b border-border/50 pb-4">
        <div>
          <div className="text-[0.625rem] font-medium uppercase tracking-[0.24em] text-muted-foreground">Archives</div>
          <h2 className="mt-2 text-[1.625rem] font-normal leading-none tracking-[-0.02em]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>
            Out of the way, never lost
          </h2>
        </div>
        <span className="text-[0.6875rem] text-muted-foreground">{rows.length} archived</span>
      </div>
      <p className="mt-4 max-w-xl text-[0.8125rem] leading-relaxed text-muted-foreground">
        Archived accounts leave the account switcher and the trade form, so finished evaluations stop cluttering your day. Their trades stay in the Realm and in Overall Performance.
      </p>

      {rows.length === 0 ? (
        <div className="mt-8 grid place-items-center rounded-2xl border border-dashed border-border/70 px-6 py-14 text-center">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-border/70 text-muted-foreground">
            <Archive className="h-[1.125rem] w-[1.125rem]" />
          </span>
          <div className="mt-4 text-sm font-semibold text-foreground">Nothing archived yet</div>
          <div className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
            Hover an account in the switcher and press the archive icon to move it here.
          </div>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60">
          {rows.map(({ account: a, pnl, trades }) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-foreground/[0.02] px-4 py-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[0.6875rem]">
                {a.firm ? (
                  <FirmMark id={a.firm} size={40} />
                ) : (
                  <span className="grid h-10 w-10 place-items-center rounded-[0.6875rem] border border-border/70 bg-foreground/[0.04]">
                    <Glyph value={a.icon} className="h-5 w-5 shrink-0" />
                  </span>
                )}
              </span>
              <div className="min-w-0 flex-1 basis-40">
                <div className="truncate text-sm font-semibold tracking-tight text-foreground">{a.name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.6875rem] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.12em]">
                    <i className={`h-1.5 w-1.5 rounded-full ${TYPE_DOT[a.type]}`} />
                    {a.type}
                  </span>
                  <span>
                    {trades} trade{trades === 1 ? "" : "s"}
                  </span>
                  <span className="ap-mono text-foreground">
                    ${accountEquity(a, pnl).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    restoreAccount(a.id);
                    toast.success(`"${a.name}" restored`);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => remove(a)}
                  aria-label={`Delete ${a.name}`}
                  title="Delete"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors ap-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
