import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calculator, ShieldAlert, Target } from "lucide-react";

export const Route = createFileRoute("/risk")({
  head: () => ({
    meta: [
      { title: "Risk Desk — Trade Sentinel" },
      { name: "description", content: "Prop firm risk and position size calculator." },
    ],
  }),
  component: RiskDesk,
});

function RiskDesk() {
  const [account, setAccount] = useState(100000);
  const [ddPct, setDdPct] = useState(5);
  const [riskPct, setRiskPct] = useState(0.5);
  const [stopPips, setStopPips] = useState(20);
  const [pipValue, setPipValue] = useState(10); // per standard lot

  const ddCap = useMemo(() => (account * ddPct) / 100, [account, ddPct]);
  const tradeRisk = useMemo(() => (account * riskPct) / 100, [account, riskPct]);
  const lotSize = useMemo(() => {
    if (stopPips <= 0 || pipValue <= 0) return 0;
    return tradeRisk / (stopPips * pipValue);
  }, [tradeRisk, stopPips, pipValue]);
  const remainingAfter = Math.max(0, ddCap - tradeRisk);
  const tradesUntilCap = tradeRisk > 0 ? Math.floor(ddCap / tradeRisk) : 0;
  const safe = tradeRisk <= ddCap;

  return (
    <div className="relative mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Risk Desk</h1>
        <p className="text-xs text-muted-foreground">
          Prop-firm position sizing. Stay inside the drawdown line.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <Card className="h-fit border-border/60 bg-card/80 p-6 backdrop-blur">
          <div className="mb-5 flex items-center gap-2">
            <Calculator className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold">Inputs</h2>
          </div>
          <div className="space-y-4">
            <Field label="Account Size ($)" value={account} setValue={setAccount} step={1000} />
            <Field
              label="Max Daily Drawdown (%)"
              value={ddPct}
              setValue={setDdPct}
              step={0.1}
            />
            <Field
              label="Risk Per Trade (%)"
              value={riskPct}
              setValue={setRiskPct}
              step={0.05}
            />
            <Field
              label="Stop Loss (pips / ticks)"
              value={stopPips}
              setValue={setStopPips}
              step={1}
            />
            <Field
              label="Pip / Tick Value per Lot ($)"
              value={pipValue}
              setValue={setPipValue}
              step={0.5}
            />
          </div>
        </Card>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Output
              icon={<ShieldAlert className="h-4 w-4" />}
              label="Daily Drawdown Cap"
              value={`$${ddCap.toFixed(2)}`}
              sub={`${ddPct}% of $${account.toLocaleString()}`}
              tone="negative"
            />
            <Output
              icon={<Target className="h-4 w-4" />}
              label="Risk Per Trade"
              value={`$${tradeRisk.toFixed(2)}`}
              sub={`${riskPct}% of account`}
              tone="accent"
            />
            <Output
              label="Position Size (Lots)"
              value={lotSize.toFixed(2)}
              sub={`${stopPips} pip stop · $${pipValue}/pip per lot`}
              tone="accent"
              big
            />
            <Output
              label="Trades Until Cap"
              value={String(tradesUntilCap)}
              sub={`Remaining budget $${remainingAfter.toFixed(2)} after one loss`}
            />
          </div>

          <Card
            className={`border p-5 backdrop-blur ${
              safe
                ? "border-primary/40 bg-primary/5"
                : "border-destructive/40 bg-destructive/10"
            }`}
          >
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Status
            </div>
            <div
              className={`mt-1 text-xl font-semibold tracking-tight ${
                safe ? "text-primary" : "text-destructive"
              }`}
            >
              {safe ? "Within risk parameters" : "Risk exceeds daily cap"}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {safe
                ? `A single loss of $${tradeRisk.toFixed(2)} consumes ${(
                    (tradeRisk / ddCap) *
                    100
                  ).toFixed(1)}% of today's drawdown budget.`
                : "Reduce your risk-per-trade or tighten the stop to stay compliant."}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  setValue,
  step,
}: {
  label: string;
  value: number;
  setValue: (n: number) => void;
  step: number;
}) {
  return (
    <div>
      <Label className="text-xs uppercase tracking-wider text-muted-foreground">{label}</Label>
      <Input
        type="number"
        value={value}
        step={step}
        onChange={(e) => setValue(Number(e.target.value) || 0)}
        className="mt-1.5 bg-background/60 tabular-nums"
      />
    </div>
  );
}

function Output({
  label,
  value,
  sub,
  tone = "default",
  icon,
  big,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "accent" | "negative";
  icon?: React.ReactNode;
  big?: boolean;
}) {
  const c =
    tone === "accent"
      ? "text-primary"
      : tone === "negative"
        ? "text-destructive"
        : "text-foreground";
  return (
    <Card className="border-border/60 bg-card/80 p-5 backdrop-blur">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <span>{label}</span>
        {icon}
      </div>
      <div
        className={`mt-2 font-semibold tracking-tight tabular-nums ${c} ${
          big ? "text-4xl" : "text-2xl"
        }`}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}
