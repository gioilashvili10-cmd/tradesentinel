export function WelcomeHeader({ fullName }: { fullName: string }) {
  return (
    <div className="mb-2">
      <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
        Welcome back,{" "}
        <span
          className="font-extrabold text-primary"
          style={{ textShadow: "0 0 0.875rem rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))" }}
        >
          {fullName}
        </span>
        .
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">Maintain strict discipline today.</p>
    </div>
  );
}
