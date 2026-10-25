export function TraderRank({ name = "Giorgi Ilashvili", total }: { name?: string; total: number }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/20 to-primary/5 font-mono text-sm font-semibold text-primary">
        {name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold tracking-tight text-foreground">{name}</div>
        <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{total} trades logged</div>
      </div>
    </div>
  );
}
