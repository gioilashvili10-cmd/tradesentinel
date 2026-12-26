/** Bug reports and suggestions people sent from the account menu. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bug, Lightbulb, Trash2 } from "lucide-react";
import { adminDeleteFeedback, adminListFeedback, type AdminFeedback } from "@/lib/admin.functions";
import { toast } from "@/lib/island-toast";

export function FeedbackInbox() {
  const list = useServerFn(adminListFeedback);
  const remove = useServerFn(adminDeleteFeedback);
  const client = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ["admin-feedback"], queryFn: () => list() });
  const rows: AdminFeedback[] = data ?? [];

  async function drop(row: AdminFeedback) {
    if (!window.confirm("Delete this message?")) return;
    try {
      await remove({ data: { userId: row.userId, key: row.key } });
      await client.invalidateQueries({ queryKey: ["admin-feedback"] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <section>
      <div className="adm-card">
        <div className="adm-card-head">
          <h2>Bug reports &amp; suggestions</h2>
          <span className="adm-link">{rows.length}</span>
        </div>
        {isLoading ? (
          <p className="py-3 text-sm text-muted-foreground">Loading…</p>
        ) : error ? (
          <p className="py-3 text-sm text-destructive">{(error as Error).message}</p>
        ) : rows.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="max-h-[24rem] divide-y divide-foreground/10 overflow-y-auto">
            {rows.map((row) => (
              <li key={`${row.userId}${row.key}`} className="flex items-start gap-3 py-3">
                {row.kind === "bug" ? <Bug className="mt-0.5 h-4 w-4 flex-none text-destructive" aria-label="Bug" /> : <Lightbulb className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" aria-label="Suggestion" />}
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-sm">{row.text}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[row.who, row.email, new Date(row.at).toLocaleString(), row.page, row.screen].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button type="button" onClick={() => void drop(row)} aria-label="Delete message" className="flex-none rounded-md p-1.5 text-muted-foreground hover:text-destructive">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
