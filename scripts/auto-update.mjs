// Keeps listings on their authors' latest work. A GitHub Action (.github/workflows/auto-update.yml) runs this every
// 4 hours. For each listing pinned to a commit in its author's GitHub repo, it reads the branch the listing follows
// (install.branch, or the repo's default branch) and:
//   no newer commit       nothing to do; a stale "newer version" mark and its issue are cleared
//   newer, checks pass    move the pin and mark the listing "auto-updated on <date>"
//   newer, checks fail    keep the pin, mark "newer version available, not reviewed", open or update a GitHub issue
//   code gone             take the listing off the site (`gone`); it comes back by itself if the code does
// The checks are code, so nothing written for an auto bump says reviewed or tested.
// Skipped: "autoUpdate": false on a listing (Nihar's pause) and repos with the topic t3swap-no-auto-update (the
// author's opt-out). Patches hosted in this repo don't move by themselves.
//   GITHUB_TOKEN=$(gh auth token) node scripts/auto-update.mjs --dry   (prints the plan; changes nothing)
// In the workflow: the plain run writes data/listings.json and the issue changes; --issues makes those changes after
// the push went through.
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkListing } from "../listing-rules.mjs";
import { followThemes } from "./themes.mjs";
import { gh, ownChanges, UPSTREAM } from "./submissions.mjs";

const root = join(import.meta.dirname, "..");
export const SITE = "https://t3swap.vercel.app";
export const SOURCE = "nihar5hah/t3swap";
export const BOT = "github-actions[bot]";
export const OPT_OUT = "t3swap-no-auto-update";
export const HELD = "Auto-update held: ";
const BROKE = "Auto-update broke the site check";
const ACTIONS = join(process.env.RUNNER_TEMP ?? tmpdir(), "auto-update-actions.json");

// --- Pure parts (check.mjs tests these).

// Files an agent reads as instructions. They look like docs, but they steer the agent that applies a listing.
export const isAgentFile = (p) => /(^|\/)(agents|claude|gemini)\.md$|(^|\/)copilot-instructions\.md$|(^|\/)\.cursorrules$|(^|\/)\.(agents|claude|cursor|codex)\//i.test(p);
// Docs, CI and media never run as part of the app, so they may change freely. Judged by name and type, not folder:
// a .ts file under docs/ can still be imported. SVG and MDX can carry script: not here.
export const isDocs = (p) =>
  !isAgentFile(p) &&
  (/\.(md|rst|png|jpe?g|gif|webp|ico|mp4|mov|webm|woff2?|ttf|otf)$/i.test(p) ||
    /(^|\/)(readme|changelog|license|licence|contributing|authors|notice)(\.(md|txt|rst))?$/i.test(p) ||
    /(^|\/)\.(gitignore|gitattributes|editorconfig)$/.test(p) ||
    /^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(p));
const isPatch = (p) => /\.(patch|diff)$/i.test(p);
const isDeps = (p) => /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/.test(p);
// Build config runs in Node while building, with the builder's full access to the computer.
const isBuildConfig = (p) => /(^|\/)[\w.-]*\.config\.[cm]?[jt]s$|^apps\/web\/vite\//.test(p);

// Network and system code: fetch, sockets and streams, beacons, Node's network, file and process APIs (code that
// runs while building can use them), download tools, or a URL to a host other than this computer, an XML namespace
// or an example domain (with no user@ in front). A URL split in two ("https://" + host) counts.
// ponytail: a word list over added lines, not a sandbox. It catches plain network code; an author set on hiding a
// call ("fe" + "tch") can get past it, which is why every prompt still tells the agent to read the diff first.
// Upgrade: build each update and load it with the network blocked.
const NETWORK_CODE =
  /(?:^|[^\w$])fetch\b|\buse\w*Fetch\b|\b(?:WebSocket|EventSource|XMLHttpRequest|RTCPeerConnection|sendBeacon|axios|curl|wget|netcat|ncat|child_process|execSync|spawnSync|writeFileSync|appendFileSync|homedir)\b|\bnode:\w|\brequire\s*\(|\bprocess\.(?!env\b)\w|\bfs\.\w|\bfrom\s+["'`](?:https?|http2|net|tls|dgram|fs|os)["'`]/;
const EXEMPT = String.raw`(?![^/\s"'\x60]{0,256}@)(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|www\.w3\.org|(?:[\w-]+\.){0,8}example\.(?:com|org|net))(?:[:/"'\x60\s)\\]|$)`;
const URL_HOST = new RegExp(String.raw`\b(?:https?|wss?|ftp):(?:\\?/){0,3}(?!${EXEMPT})[\w[%]|\b(?:https?|wss?):(?:\\?/){2}(?:["'\x60]\s*\+|\$\{)|["'\x60(]//[\w%-]+\.[\w.%-]`, "i");
export const isNetwork = (line) => NETWORK_CODE.test(line) || URL_HOST.test(line);
// Only a URL can be excused by a comment, never a call: a JS line that starts with `*` can be a multiplication.
// A whole line of comment holds no live URL; code after a closing */ or --> still counts; a `*` line with `=` or `(`
// may be code; in CSS it is a selector; `#` starts a comment only in shell-like files.
const isComment = (line, path) =>
  /^\/\//.test(line) ||
  (/^(\/\*|<!--)/.test(line) && !/(\*\/|-->)\s*\S/.test(line)) ||
  (/^\*(\s|\/|$)/.test(line) && !/[=(]|\*\/\s*\S/.test(line) && !/\.(css|scss|sass|less)$/i.test(path)) ||
  (/\.(sh|bash|zsh|py|rb|ya?ml|toml)$|(^|\/)[^./]+$/.test(path) && /^#/.test(line));
const flagged = (line, path) => NETWORK_CODE.test(line) || (!isComment(line, path) && URL_HOST.test(line));
// For issue text: one line in a code span, so a file name can't add a mention, a link or a heading.
const tick = (s) => `\`${String(s).replace(/[\r\n]+/g, " ").replaceAll("`", "'")}\``;
export const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// `a` without the lines `b` also has, counting repeats.
export const minus = (a, b) => {
  const left = new Map();
  for (const x of b) left.set(x, (left.get(x) ?? 0) + 1);
  return a.filter((x) => {
    const n = left.get(x) ?? 0;
    left.set(x, n - 1);
    return n < 1;
  });
};
// The lines a file's diff adds, trimmed: from GitHub's patch, or from fillLines when GitHub left the patch out.
export const added = (f) =>
  (f.patch !== undefined ? f.patch.split("\n").filter((l) => l.startsWith("+")).map((l) => l.slice(1)) : (f.lines ?? [])).map((l) => l.trim()).filter(Boolean);

// A patch kept in a repo (an installer applies it to T3 Code), split by the file each part changes: the lines that
// part adds, or its data lines when it is a binary patch.
// Hunks are read by their line counts, as git apply reads them, so a line inside a hunk is never taken for a header.
export function patchParts(text) {
  const parts = [];
  let part = null;
  let [oldLeft, newLeft] = [0, 0];
  for (const line of text.split("\n")) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith("+")) {
        newLeft--;
        part.lines.push(line.slice(1).trim());
      } else if (line.startsWith("-")) oldLeft--;
      else if (!line.startsWith("\\")) [oldLeft, newLeft] = [oldLeft - 1, newLeft - 1];
      continue;
    }
    const git = /^diff --git a\/\S+ b\/(\S+)/.exec(line);
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    // Whatever stands between "---" and "+++": git skips it and still patches the file "+++" names.
    const plain = line.startsWith("+++ ") && line.slice(4).split("\t")[0].replace(/^b\//, "");
    if (git || (plain && plain !== "/dev/null" && plain !== part?.path)) parts.push((part = { path: git?.[1] ?? plain, lines: [], binary: false }));
    else if (hunk && part) [oldLeft, newLeft] = [Number(hunk[1] ?? 1), Number(hunk[2] ?? 1)];
    else if (part && line === "GIT binary patch") part.binary = true;
    else if (part?.binary && /^[A-Za-z0-9]/.test(line)) part.lines.push(line);
  }
  return parts;
}

// Why an update can't go live by itself; [] when it can.
//   history: the repo shares T3 Code's history. `files` is the author's whole change on top of T3 Code at the new
//   commit and `before` the same at the pinned one. Files and lines already there passed a hand check, so a rebase
//   that carries them forward passes. Without history, `files` is the diff since the pin, and only docs or a patch
//   file (judged by what the patch itself changes) may change: anything else is code the install runs.
//   steps: the listing's install steps. A doc they name (a README the agent follows) counts as instructions.
export function judge(files, { before = [], history, steps = "" }) {
  if (files.length >= 300) return ["It changes 300 or more files, too many to check automatically."];
  const reasons = [];
  const say = (r) => reasons.includes(r) || reasons.push(r);
  const named = (p) => {
    const stem = p.split("/").pop().split(".")[0];
    return stem.length > 2 && new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(steps);
  };
  const doc = (p) => isDocs(p) && !named(p);
  const known = new Set(before.map((f) => f.filename));
  // Docs aren't scanned, so their lines don't count as checked: a line can't pass through a README into the code.
  const fresh = new Set(minus(files.filter((f) => !doc(f.filename)).flatMap(added), before.filter((f) => !doc(f.filename)).flatMap(added)));
  for (const f of files) {
    const path = f.filename;
    if (doc(path)) continue;
    if (!history && isPatch(path) && f.status === "modified") {
      judgePatch(f, say);
      continue;
    }
    if (isDocs(path)) {
      say(`It changes ${tick(path)}, which the install steps tell the agent to follow.`);
      continue;
    }
    if (isAgentFile(path) && (!known.has(path) || added(f).some((l) => fresh.has(l)))) {
      say(`It changes ${tick(path)}, a file of instructions for coding agents.`);
      continue;
    }
    if (!(history && (path.startsWith("apps/web/") || known.has(path)))) {
      say(history ? `It changes ${tick(path)}, outside apps/web, which the last hand check didn't cover.` : `It changes ${tick(path)}, code the install runs, which needs a hand check.`);
      continue;
    }
    if (f.patch === undefined && !f.lines && f.status !== "removed") {
      say(`The diff of ${tick(path)} is too large or binary to read.`);
      continue;
    }
    const mine = added(f).filter((l) => fresh.has(l));
    if (mine.length && isDeps(path)) say(`It changes dependencies in ${tick(path)}.`);
    if (mine.length && isBuildConfig(path)) say(`It changes ${tick(path)}, build config that runs on the computer while building.`);
    const net = mine.find((l) => flagged(l, path));
    if (net) say(`It adds network or system code in ${tick(path)}: ${tick(net.slice(0, 120))}`);
  }
  return reasons;
}

// What a modified patch file newly makes T3 Code do, compared part by part with the patch at the pinned commit.
function judgePatch(f, say) {
  if (!f.parts) return say(`The patch ${tick(f.filename)} could not be read.`);
  const { now, then } = f.parts;
  const key = (p) => p.lines.map((l) => `${p.path}\n${l}`);
  const had = new Set(then.map((p) => p.path));
  const parts = new Map(now.map((p) => [p.path, p]));
  for (const p of now) if (!had.has(p.path) && ((!p.path.startsWith("apps/web/") && !isDocs(p.path)) || isAgentFile(p.path))) say(`The patch ${tick(f.filename)} now also changes ${tick(p.path)}, outside apps/web or an agent instruction file.`);
  for (const k of minus(now.flatMap(key), then.flatMap(key))) {
    const [path, line] = [k.slice(0, k.indexOf("\n")), k.slice(k.indexOf("\n") + 1)];
    if (isDocs(path)) continue;
    if (parts.get(path)?.binary) say(`The patch ${tick(f.filename)} changes binary data in ${tick(path)}, which can't be read.`);
    else if (isAgentFile(path)) say(`The patch ${tick(f.filename)} changes ${tick(path)}, a file of instructions for coding agents.`);
    else if (isDeps(path)) say(`The patch ${tick(f.filename)} changes dependencies in ${tick(path)}.`);
    else if (isBuildConfig(path)) say(`The patch ${tick(f.filename)} changes ${tick(path)}, build config that runs on the computer while building.`);
    else if (flagged(line, path)) say(`The patch ${tick(f.filename)} adds network or system code in ${tick(path)}.`);
  }
}

// The prompt cherry-picks a branch's commits and skips merges, but the check reads the final code. A merge is safe
// only when it adds nothing: its code equals the merged branch's, and that branch already holds the main line (a
// pull request merged with a merge commit). Any other merge can drop a change a cherry-picked commit still brings in.
export function unsafeMerge(commits) {
  const by = new Map(commits.map((c) => [c.sha, c]));
  const reaches = (from, target) => {
    const seen = new Set();
    for (const stack = [from]; stack.length; ) {
      const sha = stack.pop();
      if (sha === target) return true;
      if (seen.has(sha)) continue;
      seen.add(sha);
      for (const p of by.get(sha)?.parents ?? []) stack.push(p.sha);
    }
    return false;
  };
  const empty = (c) => c.parents.length === 2 && by.get(c.parents[1].sha)?.commit.tree.sha === c.commit.tree.sha && reaches(c.parents[1].sha, c.parents[0].sha);
  return commits.find((c) => c.parents.length > 1 && !empty(c));
}

// Hand-written steps and notes: swap the old SHAs for the new ones, and stop calling the pin reviewed.
export const restate = (text, swaps) =>
  swaps.reduce((t, [from, to]) => t.replaceAll(from, to), text).replaceAll("T3 Swap reviewed", "T3 Swap pinned").replaceAll("reviewed commit", "pinned commit");

// File paths for text visitors read: only plain names, at most six, then a count of the rest.
export const listPaths = (paths) => {
  const shown = paths.filter((p) => /^[\w.\/-]+$/.test(p)).slice(0, 6);
  const rest = paths.length - shown.length;
  return `${shown.join(", ")}${rest ? `${shown.length ? " and " : ""}${rest} more` : ""}`;
};

// The listing after an automatic update. `to` is the new pin and what the check found.
export function bump(l, { head, base, oldBase, baseVersion, lastUpdated, files, commits, scope, today }) {
  const out = structuredClone(l);
  const swaps = [[l.install.commit, head], [l.install.commit.slice(0, 10), head.slice(0, 10)]];
  if (oldBase && base && oldBase !== base) swaps.push([oldBase, base], [oldBase.slice(0, 10), base.slice(0, 10)]);
  out.install.commit = head;
  if (l.install.type === "branch") Object.assign(out.install, { range: `${base}..${head}`, commits });
  if (l.install.steps) out.install.steps = l.install.steps.map((s) => restate(s, swaps));
  if (l.notes) out.notes = l.notes.map((n) => restate(n, swaps));
  Object.assign(out, { baseVersion, lastUpdated, files });
  out.reviewedCommit = l.reviewedCommit ?? l.install.commit;
  out.autoUpdated = today;
  out.staleText = true; // title, summary and features still describe the earlier commit
  delete out.newer;
  delete out.testedOn;
  delete out.tests;
  out.verified = `Auto-updated on ${today} by T3 Swap's scheduled check, not reviewed by a person: pinned to commit ${head.slice(0, 10)}. ${scope} A pattern scan found no new network calls and no dependency changes. The last hand check was at commit ${out.reviewedCommit.slice(0, 10)}, an earlier version. Not built or run by T3 Swap.`;
  return out;
}

// One file of a repo at one commit, as bytes; null when it isn't there.
export async function raw(owner, name, sha, path) {
  const res = await fetch(`https://raw.githubusercontent.com/${owner}/${name}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`raw file ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
// T3 Code's versions, by the commit each was made from.
export const releaseTags = async () => new Map(((await gh(`repos/${UPSTREAM}/tags?per_page=100`)) ?? []).map((t) => [t.commit.sha, t.name.replace(/^v/, "")]));

// GitHub leaves the patch out of big compares, and a patch file kept in a repo has to be read whole. For those, read
// both versions of the file. A file that is missing or binary stays unread, and judge() holds the update; any other
// error stops this listing for this run.
export async function fillLines(cmp, owner, name, to) {
  const text = async (sha, path) => {
    const bytes = await raw(owner, name, sha, path);
    return !bytes || bytes.includes(0) ? null : String(bytes);
  };
  const want = cmp.files.filter((f) => f.status !== "removed" && !isDocs(f.filename) && (f.patch === undefined || isPatch(f.filename)));
  // ponytail: two downloads per file, 8 at a time, at most 200 files. Bigger ones are held as unreadable.
  for (let i = 0; i < Math.min(want.length, 200); i += 8) {
    await Promise.all(want.slice(i, i + 8).map(async (f) => {
      const [now, then] = await Promise.all([text(to, f.filename), f.status === "added" ? "" : text(cmp.merge_base_commit.sha, f.previous_filename ?? f.filename)]);
      if (now === null || then === null) return;
      if (isPatch(f.filename)) f.parts = { now: patchParts(now), then: patchParts(then) };
      else Object.assign(f, { lines: minus(now.split("\n"), then.split("\n")) });
    }));
  }
}

// What bump() writes about moving a listing to `head`. `now` and `then` are the author's whole change (ownChanges) at the
// new and the pinned commit, false without T3 Code's history; `since` is what is new since the pin, after fillLines.
export function moveFacts(l, { owner, head, date, now, then, since, tags }) {
  const history = !!(now && then);
  const changed = history ? now.files : since.files;
  const base = history ? now.merge_base_commit : null;
  const oldBase = history ? then.merge_base_commit.sha : null;
  const picked = history ? now.commits.filter((c) => c.parents.length === 1).length || now.ahead_by : 0;
  const outside = changed.map((f) => f.filename).filter((p) => !p.startsWith("apps/web/"));
  const scope = history
    ? `${count(picked, "commit")} by ${owner} on top of T3 Code (from ${base.sha.slice(0, 10)}); ${outside.length ? `outside apps/web it changes ${listPaths(outside)}.` : "all changes are in apps/web."}`
    : `The ${count(since.ahead_by, "new commit")} since ${l.install.commit.slice(0, 10)} ${since.ahead_by === 1 ? "changes" : "change"} ${listPaths(changed.map((f) => f.filename))}.`;
  const partsDelta = since.files.filter((f) => f.parts).reduce((n, f) => n + new Set(f.parts.now.map((p) => p.path)).size - new Set(f.parts.then.map((p) => p.path)).size, 0);
  const files =
    l.install.type === "branch" ? now.files.length
    : typeof l.files !== "number" ? l.files
    : history ? l.files + now.files.length - then.files.length
    : l.files + partsDelta;
  const baseVersion = history && base.sha !== oldBase ? (tags.get(base.sha) ?? `upstream main (${base.commit.committer.date.slice(0, 10)})`) : l.baseVersion;
  return { head, base: base?.sha, oldBase, baseVersion, lastUpdated: date.slice(0, 10), files, commits: picked, scope };
}

// GitHub answers 422, not 404, for a commit it doesn't have.
const hasCommit = (owner, name, sha) =>
  gh(`repos/${owner}/${name}/commits/${sha}`).then(Boolean, (e) => {
    if (e.message.endsWith(": 422")) return false;
    throw e;
  });

// --- One listing, against GitHub. Returns { same } | { waiting } | { skip } | { gone } | { hold, head } | { bump, head }.
async function inspect(l, { tags, today }) {
  const [, owner, name] = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(l.install.repo);
  const repo = await gh(`repos/${owner}/${name}`);
  if (!repo) return { gone: true };
  if (l.autoUpdate === false) return (await hasCommit(owner, name, l.install.commit)) ? { skip: "paused" } : { gone: true };
  if (repo.topics?.includes(OPT_OUT)) return { skip: `skipped, the author opted out with the topic ${OPT_OUT}` };
  const branchName = l.install.branch ?? repo.default_branch;
  const branch = await gh(`repos/${owner}/${name}/branches/${encodeURIComponent(branchName)}`);
  // The steps fetch the pinned commit, not the branch, so a deleted branch only means there is nothing to follow.
  if (!branch) return (await hasCommit(owner, name, l.install.commit)) ? { skip: "its branch is gone, the pinned commit still installs" } : { gone: true };
  const head = branch.commit.sha;
  const old = l.install.commit;
  if (head === old) return { same: true };
  if (l.install.type === "theme") {
    const r = await followThemes(l, { owner, name, head, date: branch.commit.commit.committer.date, today });
    if (r.bump) checkListing(r.bump, root); // a broken rule stops this listing for this run
    return { ...r, head };
  }
  if (l.newer?.commit === head) return { waiting: true };
  const since = await gh(`repos/${owner}/${name}/compare/${old}...${head}`);
  if (!since) return { hold: [`GitHub can't compare the pinned commit with ${tick(branchName)} any more.`], head };
  if (since.status === "behind") return { same: true };
  // A repo listing's steps build the repo as it is, so its history may only grow. A branch listing names its own
  // range of commits, so a branch rebased onto a newer T3 Code is fine.
  if (l.install.type === "repo" && since.status !== "ahead") {
    return { hold: [`${tick(branchName)} no longer contains the pinned commit: it was rewritten, or the listing follows another branch.`], head };
  }
  const [now, then] = await Promise.all([ownChanges(repo, owner, name, head), ownChanges(repo, owner, name, old)]);
  const history = !!(now && then);
  if (l.install.type === "branch" && !history) return { hold: ["It no longer shares history with T3 Code, so the check can't tell what the author changed."], head };
  if (history) await Promise.all([fillLines(now, owner, name, head), fillLines(then, owner, name, old)]);
  else await fillLines(since, owner, name, head);
  const steps = (l.install.steps ?? []).join("\n");
  const reasons = judge(history ? now.files : since.files, { before: history ? then.files : [], history, steps });
  if ((history ? now : since).ahead_by > 250) reasons.unshift("It has more than 250 commits, too many to check automatically.");
  const merge = l.install.type === "branch" && unsafeMerge(now.commits);
  if (merge) reasons.push(`It has a merge commit that changes code (${merge.sha.slice(0, 10)}), so the commits the prompt picks may not match the code checked.`);
  // A hash in the steps pins a file's exact bytes. It stays right only while nothing but docs changes.
  if (/\b[0-9a-f]{64}\b/.test(steps) && since.files.some((f) => !isDocs(f.filename))) reasons.push("Its steps check a file hash, which only a person can update.");
  if (reasons.length) return { hold: reasons, head };

  const next = bump(l, { ...moveFacts(l, { owner, head, date: branch.commit.commit.committer.date, now, then, since, tags }), today });
  try {
    checkListing(next, root);
  } catch (e) {
    return { hold: [`The updated listing would break a site rule (${e.message}).`], head };
  }
  return { bump: next, head };
}

const heldBody = (l, r) =>
  [
    `The scheduled check found a newer commit for [${l.title}](${SITE}/f/${l.slug}/) and kept the pinned one. The listing page shows "Newer version available, not reviewed".`,
    "",
    `- Pinned: ${l.install.repo}/commit/${l.install.commit}`,
    `- Newer: ${l.install.repo}/commit/${r.head}`,
    `- What changed: ${l.install.repo}/compare/${l.install.commit}...${r.head}`,
    "",
    "Why:",
    ...r.hold.map((x) => `- ${x}`),
    "",
    'An AI agent looks at it next, usually within a couple of hours: it moves the pin if the new code is fine, or says here why not. Nothing to do for the author. To stop checking a listing, set `"autoUpdate": false` on it in `data/listings.json`.',
  ].join("\n");

// Every listing at once: the next listings.json, a log line each, and the issue changes to make. `issues` are the
// open issues this workflow opened.
export async function plan(listings, { today, issues = [] }) {
  const tags = await releaseTags();
  const next = structuredClone(listings);
  const log = [];
  const actions = [];
  // Eight listings at a time: quick, and gentle on GitHub's limits.
  const results = [];
  for (let i = 0; i < listings.length; i += 8) {
    results.push(...(await Promise.all(listings.slice(i, i + 8).map((l) => (l.install.repo && l.install.commit ? inspect(l, { tags, today }).catch((e) => ({ failed: e.message })) : null)))));
  }
  for (const [i, l] of listings.entries()) {
    const r = results[i];
    if (!r) continue;
    if (r.failed) {
      log.push(`${l.slug}: skipped this run (${r.failed})`);
      continue;
    }
    const issue = issues.find((x) => x.title === HELD + l.slug);
    if (r.bump) {
      next[i] = r.bump;
      log.push(`${l.slug}: auto-updated to ${r.head.slice(0, 10)}`);
      if (issue) actions.push({ close: issue.number, body: `Auto-updated to ${l.install.repo}/commit/${r.head}, which passed the automatic check.` });
    } else if (r.hold) {
      next[i] = { ...l, newer: { commit: r.head, on: today } };
      log.push(`${l.slug}: held at ${r.head.slice(0, 10)}. ${r.hold.join(" ")}`);
      // One issue per listing. A later newer commit rewrites it: a comment each time would email every watcher.
      if (issue) actions.push({ update: issue.number, body: heldBody(l, r) });
      else actions.push({ create: HELD + l.slug, body: heldBody(l, r) });
    } else if (r.gone || r.skip) {
      if (r.gone && !l.gone) next[i] = { ...l, gone: today };
      log.push(`${l.slug}: ${r.gone ? "taken off the site, its code is gone from GitHub" : r.skip}`);
      if (issue) actions.push({ close: issue.number, body: r.gone ? "The code is gone from GitHub, so the listing is off the site. It comes back by itself if the code does." : `Nothing to do: ${r.skip}.` });
    } else if (r.same && (l.newer || issue)) {
      delete next[i].newer;
      log.push(`${l.slug}: back on the pinned commit`);
      if (issue) actions.push({ close: issue.number, body: "The pin matches the branch again: repinned by hand, or the author went back to the pinned commit." });
    } else {
      log.push(`${l.slug}: ${r.waiting ? "still held for the same newer commit" : "up to date"}`);
    }
    if (l.gone && !r.gone) {
      delete next[i].gone;
      log.push(`${l.slug}: back on the shelf`);
    }
  }
  for (const x of issues) {
    if (x.title.startsWith(HELD) && !listings.some((l) => HELD + l.slug === x.title)) actions.push({ close: x.number, body: "This listing is no longer on the site." });
  }
  return { listings: next, log, actions };
}

const say = (a) => (a.create ? `open "${a.create}"` : a.update ? `update #${a.update}` : `close #${a.close}`);
// The issue changes a plan() asked for.
export async function doActions(actions) {
  for (const a of actions) {
    if (a.create) await newIssue(a.create, a.body);
    if (a.update) await gh(`repos/${SOURCE}/issues/${a.update}`, { method: "PATCH", body: { body: a.body } });
    if (a.close) await gh(`repos/${SOURCE}/issues/${a.close}/comments`, { method: "POST", body: { body: a.body } });
    if (a.close) await gh(`repos/${SOURCE}/issues/${a.close}`, { method: "PATCH", body: { state: "closed", state_reason: "completed" } });
    console.log(`did ${say(a)}`);
  }
}
const newIssue = (title, body) => gh(`repos/${SOURCE}/issues`, { method: "POST", body: { title, body } });
const openIssues = async () => ((await gh(`repos/${SOURCE}/issues?state=open&per_page=100`)) ?? []).filter((x) => !x.pull_request && x.user?.login === BOT);

if (process.argv[1] === new URL(import.meta.url).pathname) {
  // After the push: make the issue changes the run planned.
  if (process.argv.includes("--issues")) {
    await doActions(JSON.parse(readFileSync(ACTIONS, "utf8")));
    process.exit(0);
  }
  const dry = process.argv.includes("--dry");
  const file = join(root, "data/listings.json");
  const original = readFileSync(file, "utf8");
  const open = dry ? [] : await openIssues();
  const before = JSON.parse(original);
  const { listings, log, actions } = await plan(before, { today: new Date().toISOString().slice(0, 10), issues: open });
  console.log(log.join("\n"));
  const text = `${JSON.stringify(listings, null, 2)}\n`;
  if (dry) {
    for (const [i, l] of listings.entries()) {
      for (const k of new Set([...Object.keys(l), ...Object.keys(before[i])])) {
        const [a, b] = [JSON.stringify(before[i][k]), JSON.stringify(l[k])];
        if (a !== b) console.log(`\n${l.slug}.${k}:\n  - ${a}\n  + ${b}`);
      }
    }
    for (const a of actions) console.log(`\nwould ${say(a)}:\n${a.body}`);
    process.exit(0);
  }
  if (text !== original) {
    writeFileSync(file, text);
    // The site check must still pass with the new pins. If it doesn't, put the old file back and say why.
    const checked = spawnSync("node", [join(root, "check.mjs")], { encoding: "utf8" });
    if (checked.status !== 0) {
      writeFileSync(file, original);
      const out = `${checked.stdout}${checked.stderr}`.trim().split("\n").slice(-30).join("\n");
      if (!open.some((x) => x.title === BROKE)) await newIssue(BROKE, `The new pins failed \`node check.mjs\`, so nothing was changed.\n\n\`\`\`\n${out}\n\`\`\`\n\nPlan:\n${log.map((x) => `- ${x}`).join("\n")}`);
      console.error(out);
      process.exit(1);
    }
  }
  writeFileSync(ACTIONS, JSON.stringify(actions));
  const changed = log.filter((x) => / auto-updated | held | back on | taken off /.test(x));
  if (process.env.RUNNER_TEMP) writeFileSync(join(process.env.RUNNER_TEMP, "auto-update-message.txt"), `Auto-update listings\n\n${changed.map((x) => `- ${x}`).join("\n")}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${log.map((x) => `- ${x}`).join("\n")}\n`);
}
