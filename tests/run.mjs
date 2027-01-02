// Bundles the TypeScript tests with esbuild (mocks swapped in for Supabase, toasts and IndexedDB) and runs them with node:test.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const out = mkdtempSync(join(tmpdir(), "photo-tests-"));
const fake = (name) => join(here, "fakes", name);

const swaps = {
  name: "swaps",
  setup(b) {
    b.onResolve({ filter: /integrations\/supabase\/client$/ }, () => ({ path: fake("client.ts") }));
    b.onResolve({ filter: /integrations\/supabase\/client\.server$/ }, () => ({ path: fake("client.server.ts") }));
    b.onResolve({ filter: /integrations\/supabase\/auth-middleware$/ }, () => ({ path: fake("auth.ts") }));
    b.onResolve({ filter: /^@tanstack\/react-start$/ }, () => ({ path: fake("react-start.ts") }));
    b.onResolve({ filter: /island-toast$/ }, () => ({ path: fake("toast.ts") }));
    b.onResolve({ filter: /\.\/image-store$/ }, () => ({ path: fake("image-store.ts") }));
    b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: fake("supabase-js.ts") }));
  },
};

const common = { bundle: true, platform: "node", format: "esm", plugins: [swaps], tsconfig: join(root, "tsconfig.json"), logLevel: "warning" };

// two copies of the app's client code = two devices, each with its own browser storage
for (const d of ["a", "b"]) {
  await build({
    ...common,
    entryPoints: [join(here, "device.ts")],
    outfile: join(out, `device-${d}.mjs`),
    banner: { js: `const localStorage = globalThis.__devices.${d}.localStorage; const __DEVICE = "${d}";` },
    // the server functions the browser calls run for real against the fake backend
    define: {},
  });
}
const tests = readdirSync(here).filter((f) => f.endsWith(".test.ts"));
for (const t of tests) {
  await build({ ...common, entryPoints: [join(here, t)], outfile: join(out, t.replace(/\.ts$/, ".mjs")), external: ["./device-a.mjs", "./device-b.mjs"] });
}
const run = spawnSync(process.execPath, ["--test", ...tests.map((t) => join(out, t.replace(/\.ts$/, ".mjs")))], { stdio: "inherit" });
rmSync(out, { recursive: true, force: true });
process.exit(run.status ?? 1);
