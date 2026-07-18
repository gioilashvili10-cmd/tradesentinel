import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Loader2, Mail, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { z } from "zod";
import { grantProAccess } from "@/lib/admin-access.functions";

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email").max(255);

type Duration = "1m" | "6m" | "1y" | "lifetime";
const DURATION_LABEL: Record<Duration, string> = {
  "1m": "1 Month",
  "6m": "6 Months",
  "1y": "1 Year",
  lifetime: "Lifetime",
};

export function ManageUserAccess() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [duration, setDuration] = useState<Duration>("lifetime");

  const whitelistQ = useQuery({
    queryKey: ["whitelist-allowed-pro"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whitelist_allowed_pro")
        .select("id,email,redeemed_at,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const grantMut = useMutation({
    mutationFn: async (rawEmail: string) => {
      const parsed = emailSchema.safeParse(rawEmail);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid email");
      return await grantProAccess({ data: { email: parsed.data, duration } });
    },
    onSuccess: (res) => {
      const label = DURATION_LABEL[res.duration as Duration];
      if (res.status === "granted") {
        toast.success(`${label} Pro granted to ${res.email}`);
      } else {
        toast.success(`${res.email} whitelisted — activates on signup`);
      }
      setEmail("");
      qc.invalidateQueries({ queryKey: ["whitelist-allowed-pro"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: Error) => toast.error(e.message || "Failed to grant access"),
  });

  const removeMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("whitelist_allowed_pro").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Removed from whitelist");
      qc.invalidateQueries({ queryKey: ["whitelist-allowed-pro"] });
    },
    onError: (e: Error) => toast.error(e.message || "Failed to remove"),
  });

  return (
    <Card className="glass-card border-emerald-500/20 p-6">
      <div className="mb-4 flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/10 text-emerald-300">
          <Crown className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Manage User Access</h2>
          <p className="text-xs text-muted-foreground">
            Grant Pro access for a fixed duration or lifetime. Lifetime also whitelists new emails.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) grantMut.mutate(email);
        }}
        className="flex flex-col gap-2 sm:flex-row"
      >
        <div className="relative flex-1">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="email"
            placeholder="user@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={255}
            className="pl-9"
            required
          />
        </div>
        <Select value={duration} onValueChange={(v) => setDuration(v as Duration)}>
          <SelectTrigger className="w-full sm:w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="1m">1 Month</SelectItem>
            <SelectItem value="6m">6 Months</SelectItem>
            <SelectItem value="1y">1 Year</SelectItem>
            <SelectItem value="lifetime">Lifetime</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="submit"
          disabled={grantMut.isPending}
          className="bg-emerald-500 text-black hover:bg-emerald-400"
        >
          {grantMut.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            `Grant ${DURATION_LABEL[duration]} Pro`
          )}
        </Button>
      </form>

      <div className="mt-6">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Whitelist ({whitelistQ.data?.length ?? 0})
        </div>
        <div className="max-h-56 overflow-auto rounded-lg border border-white/5">
          {whitelistQ.isLoading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : !whitelistQ.data?.length ? (
            <div className="p-4 text-sm text-muted-foreground">No pending whitelist entries.</div>
          ) : (
            <ul className="divide-y divide-white/5">
              {whitelistQ.data.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm">{row.email}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Added {new Date(row.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {row.redeemed_at ? (
                      <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                        Redeemed
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-amber-500/30 text-amber-200">
                        Pending
                      </Badge>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => removeMut.mutate(row.id)}
                      className="h-8 w-8 text-muted-foreground hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
