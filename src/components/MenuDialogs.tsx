/** The windows the account menu opens: report a bug, send a suggestion, and the affiliate link. */
import { syncedSet } from "@/lib/storage";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FEEDBACK_MAX, sendFeedback, type FeedbackKind } from "@/lib/feedback";
import { toast } from "@/lib/island-toast";
import { usePayProvider } from "@/lib/use-pay-provider";

export const DISCORD_URL = "https://discord.gg/pmMZvKJ7vY";

export type MenuDialog = FeedbackKind | "affiliate" | null;

const COPY = {
  bug: { title: "Report a bug", blurb: "What went wrong, and what were you doing when it did?", hint: "I clicked … and then …", done: "Report sent. Thank you." },
  idea: { title: "Any suggestions?", blurb: "What would make Realm better for you?", hint: "It would help if …", done: "Suggestion sent. Thank you." },
};

function FeedbackForm({ kind, userId, onDone }: { kind: FeedbackKind; userId: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = COPY[kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await sendFeedback(userId, kind, text);
      toast.success(copy.done);
      onDone();
    } catch (err) {
      console.error("feedback failed:", err);
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.blurb}</DialogDescription>
      </DialogHeader>
      <textarea
        autoFocus
        aria-label={copy.title}
        value={text}
        maxLength={FEEDBACK_MAX}
        rows={5}
        placeholder={copy.hint}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-y rounded-xl border border-foreground/15 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-foreground/40"
      />
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          It could not be sent. Please try again, or tell us on <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="underline">Discord</a>.
        </p>
      )}
      <Button type="submit" disabled={!text.trim() || busy} className="justify-self-end">{busy ? "Sending…" : "Send"}</Button>
    </form>
  );
}

const NAME_RE = /^[A-Za-z0-9_.-]{2,40}$/;
const NAME_KEY = "ts:aff-mine";

/** Sales are tracked by the payment provider: a link carrying `?a=<code>` is what the site passes on at checkout. */
function AffiliateLink() {
  const pay = usePayProvider();
  const what = pay.name === "Creem" ? "Creem affiliate code" : "Whop username";
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } });
  const [copied, setCopied] = useState(false);
  const clean = name.trim().replace(/^@/, "");
  const link = NAME_RE.test(clean) ? `https://tradesentinel.co/?a=${clean}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Could not copy. Select the link and copy it by hand.");
    }
  }

  return (
    <div className="grid gap-3">
      <DialogHeader>
        <DialogTitle>Affiliate</DialogTitle>
        <DialogDescription>Enter your {what} to get your link. Sales made through it are tracked to you.</DialogDescription>
      </DialogHeader>
      <Input
        aria-label={what}
        placeholder={`Your ${what}`}
        value={name}
        maxLength={41}
        onChange={(e) => { setName(e.target.value); setCopied(false); try { syncedSet(NAME_KEY, e.target.value); } catch { /* storage blocked */ } }}
      />
      {link && (
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 select-all truncate rounded-lg border border-foreground/15 px-3 py-2 text-xs">{link}</code>
          <Button type="button" size="sm" onClick={copy}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}</Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Commission is paid through {pay.name}, once you have been added as an affiliate there. <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="underline">Ask us on Discord</a> to be added.
      </p>
    </div>
  );
}

export function MenuDialogs({ which, userId, onClose }: { which: MenuDialog; userId: string; onClose: () => void }) {
  return (
    <Dialog open={which !== null} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        {which === "affiliate" && <AffiliateLink />}
        {(which === "bug" || which === "idea") && <FeedbackForm key={which} kind={which} userId={userId} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
