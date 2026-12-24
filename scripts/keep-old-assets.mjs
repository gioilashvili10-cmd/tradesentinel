// Run after the build, before deploying. A deploy replaces every code file, so a tab that was already open asked for files
// that no longer existed ("connection lost, try refreshing"). This keeps the files of recent versions next to the new ones.
// The history folder is carried from one deploy to the next by the CI cache.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = ".output/public/assets";
const HISTORY = ".asset-history";
const KEEP_DAYS = 14; // counted from the last version that used the file

if (!existsSync(OUT)) throw new Error(`${OUT} is missing: run the build first`);
mkdirSync(HISTORY, { recursive: true });

const manifestPath = join(HISTORY, "_seen.json");
let seen = {};
try { seen = JSON.parse(readFileSync(manifestPath, "utf8")); } catch { /* first run */ }

const now = Date.now();
const current = new Set(readdirSync(OUT));
let restored = 0;
for (const name of readdirSync(HISTORY)) {
  if (name === "_seen.json" || current.has(name)) continue;
  if (now - (seen[name] ?? 0) > KEEP_DAYS * 86_400_000) {
    rmSync(join(HISTORY, name), { force: true });
    delete seen[name];
    continue;
  }
  copyFileSync(join(HISTORY, name), join(OUT, name)); // names carry a content hash, so old and new never collide
  restored++;
}
for (const name of current) {
  copyFileSync(join(OUT, name), join(HISTORY, name));
  seen[name] = now;
}
writeFileSync(manifestPath, JSON.stringify(seen));
console.log(`assets: ${current.size} from this build, ${restored} kept from earlier versions`);
