import { useMemo } from "react";

const DAY = 86_400_000;

export interface InsightUser {
  id: string; email: string; fullName: string | null; createdAt: string; lastSignInAt: string | null;
  emailConfirmed: boolean; isPaid: boolean; isLifetime: boolean; hasGrantedPro: boolean; provider: string;
}

const within = (iso: string | null, days: number, now: number) => !!iso && now - new Date(iso).getTime() <= days * DAY;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
/** The same meaning as the "Paying" key number: a live subscription, not a gift and not lifetime. */
const paying = (u: InsightUser) => u.isPaid && !u.isLifetime && !u.hasGrantedPro;

/** Where people drop off: every step is counted against everyone who signed up. */
export function Funnel({ users }: { users: InsightUser[] }) {
  const now = Date.now();
  const steps = [
    { label: "Signed up", n: users.length },
    { label: "Verified their email", n: users.filter((u) => u.emailConfirmed).length },
    { label: "Signed in during the last 30 days", n: users.filter((u) => u.emailConfirmed && within(u.lastSignInAt, 30, now)).length },
    { label: "Paying", n: users.filter(paying).length },
  ];
  return (
    <section className="adm-card">
      <div className="admx-head"><h2>Conversion funnel</h2><span>of all {users.length} users</span></div>
      <ol className="admx-funnel">
        {steps.map((s, i) => (
          <li key={s.label}>
            <div className="admx-funnel-line"><span>{s.label}</span><b>{s.n}</b><em>{pct(s.n, users.length)}%</em></div>
            <div className="admx-meter"><i style={{ width: `${pct(s.n, users.length)}%` }} data-step={i} /></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One row per sign-up week (Monday start): how many verified, came back and pay. */
export function Cohorts({ users }: { users: InsightUser[] }) {
  const rows = useMemo(() => {
    const now = Date.now();
    const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: 8 }, (_, i) => {
      const start = new Date(monday); start.setDate(start.getDate() - 7 * i);
      const end = new Date(start); end.setDate(end.getDate() + 7);
      const group = users.filter((u) => { const t = new Date(u.createdAt).getTime(); return t >= start.getTime() && t < end.getTime(); });
      return {
        label: start.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        n: group.length,
        verified: pct(group.filter((u) => u.emailConfirmed).length, group.length),
        seen7: pct(group.filter((u) => within(u.lastSignInAt, 7, now)).length, group.length),
        seen30: pct(group.filter((u) => within(u.lastSignInAt, 30, now)).length, group.length),
        paid: pct(group.filter(paying).length, group.length),
      };
    });
  }, [users]);
  const cell = (v: number, n: number) => (
    <td><span className="admx-heat" style={{ ["--v" as string]: n ? v / 100 : 0 }} data-strong={v >= 55 && n > 0 ? "" : undefined}>{n ? `${v}%` : "—"}</span></td>
  );
  return (
    <section className="adm-card">
      <div className="admx-head"><h2>Weekly sign-up cohorts</h2><span>last 8 weeks</span></div>
      <div className="admx-scroll">
        <table className="admx-cohorts">
          <thead><tr><th>Week of</th><th>Sign-ups</th><th>Verified</th><th>Seen in 7d</th><th>Seen in 30d</th><th>Paying</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}><th scope="row">{r.label}</th><td><b>{r.n}</b></td>{cell(r.verified, r.n)}{cell(r.seen7, r.n)}{cell(r.seen30, r.n)}{cell(r.paid, r.n)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="admx-note">“Seen” uses each person’s last sign-in, so a user who stays signed in for weeks can count as away.</p>
    </section>
  );
}

export function SignInMethods({ users }: { users: InsightUser[] }) {
  const methods = useMemo(() => {
    const m = new Map<string, { n: number; paid: number }>();
    for (const u of users) {
      const k = u.provider === "google" ? "Google" : u.provider === "email" ? "Email" : u.provider;
      const v = m.get(k) ?? { n: 0, paid: 0 }; v.n++; if (paying(u)) v.paid++; m.set(k, v);
    }
    return [...m].sort((a, b) => b[1].n - a[1].n);
  }, [users]);
  return (
    <section className="adm-card">
      <div className="admx-head"><h2>How people sign in</h2><span>and how many of them pay</span></div>
      <ul className="admx-funnel">
        {methods.map(([name, v]) => (
          <li key={name}>
            <div className="admx-funnel-line"><span>{name}</span><b>{v.n}</b><em>{pct(v.paid, v.n)}% pay</em></div>
            <div className="admx-meter"><i style={{ width: `${pct(v.n, users.length)}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ago = (iso: string, now: number) => {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** The newest sign-ups and sign-ins in one list; click a row to open the person. */
export function LatestActivity({ users, onUser }: { users: InsightUser[]; onUser: (id: string) => void }) {
  const events = useMemo(() => {
    const out: { key: string; id: string; who: string; what: "joined" | "signed in"; at: string }[] = [];
    for (const u of users) {
      const who = u.fullName || u.email;
      out.push({ key: `${u.id}j`, id: u.id, who, what: "joined", at: u.createdAt });
      if (u.lastSignInAt && new Date(u.lastSignInAt).getTime() - new Date(u.createdAt).getTime() > 3_600_000) out.push({ key: `${u.id}s`, id: u.id, who, what: "signed in", at: u.lastSignInAt });
    }
    return out.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 8);
  }, [users]);
  const now = Date.now();
  return (
    <section className="adm-card">
      <div className="admx-head"><h2>Latest activity</h2><span>sign-ups and sign-ins</span></div>
      {events.length === 0 ? <p className="admx-note">No activity yet.</p> : (
        <ul className="admx-feed">
          {events.map((e) => (
            <li key={e.key}>
              <button type="button" onClick={() => onUser(e.id)}>
                <i data-kind={e.what === "joined" ? "new" : "in"} />
                <span><b>{e.who}</b> {e.what}</span>
                <time dateTime={e.at}>{ago(e.at, now)}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
