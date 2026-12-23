// Finds copies. A fork that only changes the web UI goes live without anyone reading it, so the form (api/submit.mjs)
// compares its new lines with every listing's: a close match goes to the queue, where an AI reads both. The commit, branch,
// author and T3 Code version don't matter, only the lines.
// data/prints.json holds a print of each listing: hashes of the lines it adds, or an even sample of them when there are
// many. The GitHub Action (.github/workflows/auto-update.yml) refreshes it once the pins are out.
//   GITHUB_TOKEN=$(gh auth token) node scripts/prints.mjs
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { added, fillLines, patchParts, raw } from "./auto-update.mjs";
import { gh, loadAccepted, ownChanges } from "./submissions.mjs";

const root = join(import.meta.dirname, "..");
const FILE = join(root, "data/prints.json");
const MAX = 400; // hashes per listing
const CODE = /\.(tsx?|jsx?|mjs|css)$/;

// Lines to a print. `scale`: only hashes below 2^32 / scale are kept, so two prints can be compared at the coarser scale.
// Short lines ("});", "return null;") are in everyone's code and say nothing.
export function printOf(lines) {
  const all = [...new Set(lines.map((l) => l.trim().replace(/\s+/g, " ")).filter((l) => l.length >= 16 && /[a-z]{3}/i.test(l)).map((l) => createHash("sha256").update(l).digest().readUInt32BE()))].sort((a, b) => a - b);
  let scale = 1;
  while (all.filter((h) => h < 2 ** 32 / scale).length > MAX) scale *= 2;
  return { scale, lines: all.filter((h) => h < 2 ** 32 / scale) };
}

// Is `mine` a copy of `theirs`? True when most of either is in the other: a part taken out, or a copy with things added.
// Under 8 lines to compare, there is no telling.
export function alike(mine, theirs) {
  const top = 2 ** 32 / Math.max(mine.scale, theirs.scale);
  const [a, b] = [mine, theirs].map((p) => p.lines.filter((h) => h < top));
  const other = new Set(b);
  const both = a.filter((h) => other.has(h)).length;
  const share = (n) => (n < 8 ? 0 : both / n);
  return Math.max(share(a.length), share(b.length));
}
export const COPY = 0.5;

// The listing most like these files' changes, leaving out `self`: its slug, or null.
export function twinOf(print, prints, self) {
  const [best] = Object.entries(prints).filter(([slug]) => slug !== self).map(([slug, p]) => [slug, alike(print, p)]).sort((a, b) => b[1] - a[1]);
  return best?.[1] >= COPY ? best[0] : null;
}

export const linesOf = (files) => files.filter((f) => CODE.test(f.filename)).flatMap(added);
export const patchLines = (text) => patchParts(text).filter((p) => CODE.test(p.path)).flatMap((p) => p.lines);

// A listing's print, from the code it pins.
export async function listingPrint(l) {
  if (l.install.type === "patch") return printOf(patchLines(readFileSync(join(root, "data/patches", l.install.patch), "utf8")));
  const [owner, name] = l.install.repo.split("/").slice(-2);
  const { commit } = l.install;
  const repo = await gh(`repos/${owner}/${name}`);
  if (!repo) return null;
  const cmp = await ownChanges(repo, owner, name, commit);
  if (cmp) {
    await fillLines(cmp, owner, name, commit);
    return printOf(linesOf(cmp.files));
  }
  // Not T3 Code: patches, and source files its installer copies in. ponytail: 80 files under 300 KB, patches first.
  const files = ((await gh(`repos/${owner}/${name}/git/trees/${commit}?recursive=1`))?.tree ?? []).filter((x) => x.type === "blob" && x.size < 3e5 && (CODE.test(x.path) || x.path.endsWith(".patch")));
  files.sort((a, b) => Number(b.path.endsWith(".patch")) - Number(a.path.endsWith(".patch")));
  const lines = [];
  for (let i = 0; i < Math.min(files.length, 80); i += 8) {
    for (const [path, bytes] of await Promise.all(files.slice(i, Math.min(i + 8, 80)).map(async (f) => [f.path, await raw(owner, name, commit, f.path)]))) {
      if (bytes) lines.push(...(path.endsWith(".patch") ? patchLines(String(bytes)) : String(bytes).split("\n")));
    }
  }
  return printOf(lines);
}

// Prints for all of `listings`: the stored ones that are for the commit pinned now, and new ones for at most `max` others.
export async function printsFor(listings, stored, max = Infinity) {
  const out = {};
  const todo = [];
  for (const l of listings.filter((x) => x.install.type !== "theme")) {
    const at = l.install.commit ?? null;
    if (stored[l.slug]?.at === at && (at || max !== Infinity)) out[l.slug] = stored[l.slug];
    else todo.push(l);
  }
  todo.splice(max);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (l) => {
      const print = await listingPrint(l).catch((e) => console.log(`${l.slug}: no print (${e.message})`));
      if (print) out[l.slug] = { at: l.install.commit ?? null, ...print };
      else if (stored[l.slug]) out[l.slug] = stored[l.slug];
    }));
  }
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const listings = [...JSON.parse(readFileSync(join(root, "data/listings.json"), "utf8")), ...(await loadAccepted())];
  const prints = await printsFor(listings, existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {});
  const rows = Object.entries(prints).sort(([a], [b]) => a.localeCompare(b)).map(([slug, p]) => `  ${JSON.stringify(slug)}: ${JSON.stringify(p)}`);
  writeFileSync(FILE, `{\n${rows.join(",\n")}\n}\n`);
  console.log(`${rows.length} of ${listings.length} listings have a print`);
}
