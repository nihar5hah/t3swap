// Does each listing's change still apply to the current stable T3 Code? The GitHub Action
// (.github/workflows/auto-update.yml) runs this in a job of its own once the new pins are out, and commits
// data/compat.json; the build turns it
// into "applies cleanly to 0.1.17" or "3 files conflict on 0.1.17" on cards, listing pages, prompts and llms.txt.
//
// It tries what the install prompt does (cherry-pick, git apply) inside a temporary bare git repo: files are merged
// in git's object store, nothing is checked out and no author code runs. A clean result means the change applies,
// not that it builds or works. Listings with their own installer, or that build a whole checkout, get no result.
// Each result carries a key of the exact install data, so it disappears by itself when the pin moves, and only new
// pins or a new T3 Code release are tried again.
//   GITHUB_TOKEN=$(gh auth token) node scripts/compat.mjs [--all]   (--all tries every listing again)
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkListing } from "../listing-rules.mjs";
import { gh, loadAccepted, UPSTREAM } from "./submissions.mjs";

const root = join(import.meta.dirname, "..");
const FILE = join(root, "data/compat.json");
const patchFile = (l) => join(root, "data/patches", l.install.patch);

// Changes whenever anything the install uses changes: commit, range, steps or the hosted patch.
export const installKey = (l) =>
  createHash("sha256").update(JSON.stringify(l.install)).update(l.install.type === "patch" ? readFileSync(patchFile(l)) : "").digest("hex").slice(0, 12);

// What the install prompt does to a T3 Code checkout, or null when a script can't try it.
export function change(l) {
  const i = l.install;
  if (i.type === "theme") return null;
  if (i.type === "branch") return { pick: i.range.split("..") };
  if (i.type === "patch") return { patches: [patchFile(l)] };
  const steps = i.steps.join("\n");
  if (!/git apply --3way/.test(steps)) return null;
  const d = /git diff --binary( --diff-filter=d)? ([0-9a-f]{40}) ([0-9a-f]{40}) -- ((?:[\w.-]+\/?)+(?: (?:[\w.-]+\/?)+)*) >/.exec(steps);
  if (d) return { diff: { filter: d[1]?.trim(), base: d[2], head: d[3], paths: d[4].split(" ") } };
  const urls = [...steps.matchAll(/https:\/\/raw\.githubusercontent\.com\/[\w.\/-]+\.patch/g)].map((m) => m[0]);
  return urls.length ? { patches: urls } : null;
}

// One git command: { code, out, err }. A git that was killed or ran out of time has no exit code; that must never look
// like an answer, so its code is a word. `signal` ends all work on one listing at once.
export const run = (dir, args, { env = {}, input, signal } = {}) =>
  new Promise((done) => {
    // No prompts, no hooks, no user config, no background clean-up: only plain git on a throwaway repo.
    const fixed = ["core.hooksPath=/dev/null", "protocol.allow=never", "protocol.https.allow=always", "maintenance.auto=false", "gc.auto=0"].flatMap((c) => ["-c", c]);
    const options = { maxBuffer: 1 << 28, timeout: 180_000, killSignal: "SIGKILL", signal, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", ...env } };
    const child = execFile("git", ["-C", dir, ...fixed, ...args], options, (error, stdout, stderr) =>
      done({ code: error ? (error.code ?? "killed") : 0, out: String(stdout).trim(), err: String(stderr).trim() }));
    child.stdin.on("error", () => {}); // git may stop reading early
    child.stdin.end(input);
  });
const problem = (args, r) => new Error(`git ${args[0]}: ${typeof r.code === "number" ? r.err.split("\n").pop() : r.code}`);
const must = async (dir, args, options) => {
  const r = await run(dir, args, options);
  if (r.code !== 0) throw problem(args, r);
  return r.out;
};

// Merge the change between `base` and `head` into `tree`: the new tree and how many files conflict.
async function merge(dir, tree, base, head, signal) {
  const args = ["merge-tree", "--write-tree", "--name-only", "--no-messages", `--merge-base=${base}`, tree, head];
  const r = await run(dir, args, { signal });
  if (r.code !== 0 && r.code !== 1) throw problem(args, r);
  const [result, ...files] = r.out.split("\n");
  // Some conflicts, such as a folder moved to two places, name no file: still a conflict.
  return { tree: result, files: r.code ? Math.max(1, new Set(files.filter(Boolean)).size) : 0 };
}

// How many files conflict when the prompt cherry-picks base..head onto `target`; 0 only when every commit applies.
// Null when the commits can't be told apart from T3 Code's own.
export async function pick(dir, target, base, head, signal) {
  const range = `${base}..${head}`;
  // ponytail: T3 Code comes without history here, so a branch that merged a newer T3 Code drags old T3 Code commits
  // into the range. Such a listing gets no label. Upgrade: list the commits in a second clone that has the history.
  if (await must(dir, ["rev-list", "--max-parents=0", range], { signal })) return null;
  const start = await must(dir, ["rev-parse", `${target}^{tree}`]);
  let tree = start;
  for (const commit of (await must(dir, ["rev-list", "--reverse", "--no-merges", range], { signal })).split("\n").filter(Boolean)) {
    const step = await merge(dir, tree, `${commit}^`, commit, signal);
    // The first conflict settles it. The change as a whole says how many files are in the way.
    if (step.files) return (await merge(dir, start, base, head, signal)).files || step.files;
    tree = step.tree;
  }
  return 0;
}

// The same for patch files, applied in order. Null when git won't try a merge: it lacks the version the patch was made
// on, or the patch changes a file T3 Code no longer has.
export async function apply(dir, target, files, signal) {
  const options = { signal, env: { GIT_INDEX_FILE: join(mkdtempSync(join(dir, "index-")), "index") } };
  await must(dir, ["read-tree", target], options);
  for (const file of files) {
    const args = ["apply", "--cached", "--3way", file];
    const r = await run(dir, args, options);
    if (r.code === 0) continue;
    if (r.code !== 1) throw problem(args, r);
    return new Set((await must(dir, ["diff", "--name-only", "--diff-filter=U", "--cached"], options)).split("\n").filter(Boolean)).size || null;
  }
  return 0;
}

// The files a change touches, from its trees or its patch text. Needs no file contents.
const touched = async (dir, base, head) => (await must(dir, ["diff", "--name-only", "--no-renames", base, head])).split("\n").filter(Boolean);
const patched = (text) => [...new Set([...text.matchAll(/^(?:--- a|\+\+\+ b)\/(\S+)/gm)].map((m) => m[1]))];

const inFours = async (items, work) => {
  for (let i = 0; i < items.length; i += 4) await Promise.all(items.slice(i, i + 4).map(work));
};

// Every listing with a change to try, against T3 Code `version`: Map of slug to a file count, or null for "can't tell".
async function tryAll(listings, version) {
  const dir = mkdtempSync(join(tmpdir(), "t3swap-compat-"));
  const results = new Map();
  try {
    const upstream = `https://github.com/${UPSTREAM}.git`;
    // T3 Code is big and a listing touches little of it. So fetch file lists only (blob:none) and no history, then the
    // contents of just the files the changes touch, all at once. Git fetches anything else it turns out to need.
    await must(dir, ["init", "-q", "--bare", "."]);
    // Every author's repo is a partial remote too: git then doesn't insist on files it lacks, and large media stays out.
    const remotes = [["origin", upstream, "blob:none"], ...listings.filter(({ c }) => !c.patches).map(({ l }) => [l.slug, `${l.install.repo}.git`, "blob:limit=200k"])];
    writeFileSync(join(dir, "config"), ["[core]\n\trepositoryFormatVersion = 1\n\tbare = true\n[extensions]\n\tpartialClone = origin", ...remotes.map(([name, url, filter]) => `[remote "${name}"]\n\turl = ${url}\n\tpromisor = true\n\tpartialCloneFilter = ${filter}`)].join("\n"));
    // Fetches without history all write git's one "shallow" file, so those wait for each other.
    let line = Promise.resolve();
    const shallow = (args) => (line = line.then(() => run(dir, ["fetch", "-q", "--depth=1", "--no-tags", ...args])));
    const snapshot = (refs) => shallow(["--filter=blob:none", "origin", ...refs]);
    const bases = new Set(listings.flatMap(({ c }) => (c.pick ? [c.pick[0]] : c.diff ? [c.diff.base] : [])));
    const first = await snapshot([`refs/tags/v${version}:refs/target`, ...[...bases].map((sha) => `${sha}:refs/base/${sha}`)]);
    if (first.code !== 0) throw new Error(`could not fetch T3 Code: ${first.err}`);

    const need = new Set();
    const want = async (tree, paths) => {
      if (!paths.length) return;
      for (const line of (await must(dir, ["ls-tree", "-r", tree, "--", ...paths])).split("\n")) if (line) need.add(line.split(/\s/)[2]);
    };
    const madeOn = new Map();
    const made = (tag) => madeOn.get(tag) ?? madeOn.set(tag, snapshot([`refs/tags/v${tag}:refs/made-on/${tag}`]).then((r) => {
      // No such release is a fact; anything else is a hiccup, and the listing is tried again next time.
      if (r.code !== 0 && !/couldn't find remote ref/.test(r.err)) throw problem(["fetch"], r);
      return r.code === 0;
    })).get(tag);
    const ready = [];
    await inFours(listings, async ({ l, c }) => {
      try {
        const [base, head] = c.pick ?? [c.diff?.base, c.diff?.head];
        const files = [];
        if (head) {
          // A cherry-pick needs every commit; a plain diff only the author's final state.
          const from = ["--filter=blob:limit=200k", l.slug, `${head}:refs/head/${l.slug}`];
          const got = await (c.diff ? shallow(from) : run(dir, ["fetch", "-q", "--no-tags", ...from]));
          if (got.code !== 0) throw new Error(`fetch: ${got.err.split("\n").pop()}`);
          const paths = await touched(dir, base, head);
          await want("refs/target", paths);
          await want(base, paths);
        }
        for (const [n, p] of (c.patches ?? []).entries()) {
          const local = p.startsWith("https://") ? join(dir, `${l.slug}-${n}.patch`) : p;
          if (local !== p) {
            const res = await fetch(p);
            if (!res.ok) throw new Error(`patch download: ${res.status}`);
            writeFileSync(local, await res.text());
          }
          files.push(local);
          const paths = patched(readFileSync(local, "utf8"));
          await want("refs/target", paths);
          // The version the patch was made on has the files a three-way merge starts from.
          const tag = /\d+\.\d+\.\d+(?:-nightly\.\d+\.\d+)?/.exec(l.baseVersion)?.[0];
          if (tag && tag !== version && (await made(tag))) await want(`refs/made-on/${tag}`, paths);
        }
        ready.push({ l, c, files });
      } catch (e) {
        console.log(`${l.slug}: not tried (${e.message})`);
      }
    });
    // With nothing on stdin git would fetch all of T3 Code.
    if (need.size) await must(dir, ["-c", "fetch.negotiationAlgorithm=noop", "fetch", "-q", "origin", "--no-tags", "--no-write-fetch-head", "--filter=blob:none", "--stdin"], { input: `${[...need].join("\n")}\n` });

    await inFours(ready, async ({ l, c, files }) => {
      const signal = AbortSignal.timeout(120_000); // one listing can't use up everyone's time
      try {
        if (c.pick) return results.set(l.slug, await pick(dir, "refs/target", ...c.pick, signal));
        if (c.diff) {
          files.push(join(dir, `${l.slug}.diff`));
          await must(dir, ["diff", "--binary", `--output=${files[0]}`, ...(c.diff.filter ? [c.diff.filter] : []), c.diff.base, c.diff.head, "--", ...c.diff.paths], { signal });
        }
        results.set(l.slug, await apply(dir, "refs/target", files, signal));
      } catch (e) {
        console.log(`${l.slug}: not tried (${e.message})`);
      }
    });
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
  return results;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const before = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { listings: {} };
  const version = (await gh(`repos/${UPSTREAM}/releases/latest`)).tag_name.replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`unexpected T3 Code version ${version}`);
  const listings = [...JSON.parse(readFileSync(join(root, "data/listings.json"), "utf8")).filter((l) => !l.gone), ...(await loadAccepted())];
  const kept = {};
  const todo = [];
  for (const l of listings) {
    try {
      checkListing(l, root); // the data goes into git commands, so only listings that pass the site's rules
    } catch (e) {
      console.log(`${l.slug}: not tried (${e.message})`);
      continue;
    }
    const c = change(l);
    if (!c) continue;
    const old = before.listings[l.slug];
    if (!process.argv.includes("--all") && before.version === version && old?.key === installKey(l)) kept[l.slug] = old;
    else todo.push({ l, c });
  }
  const results = todo.length ? await tryAll(todo, version) : new Map();
  for (const { l } of todo) if (results.has(l.slug)) kept[l.slug] = { key: installKey(l), files: results.get(l.slug), on: new Date().toISOString().slice(0, 10) };
  const sorted = Object.fromEntries(Object.entries(kept).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(FILE, `${JSON.stringify({ version, listings: sorted }, null, 2)}\n`);
  for (const [slug, files] of results) console.log(`${slug}: ${files === null ? "can't tell" : files ? `${files} files conflict` : "applies cleanly"} on ${version}`);
  console.log(`${results.size} tried, ${Object.keys(kept).length} known, T3 Code ${version}`);
}
