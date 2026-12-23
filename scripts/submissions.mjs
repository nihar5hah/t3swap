// The submission checker. The site's /api/submit function (api/submit.mjs) runs it on what someone pastes:
//   - a GitHub link to T3 Code with their changes (a fork, or a copy that kept T3 Code's history), and/or
//   - a demo post or video.
// Each one gets one outcome:
//   accepted / updated  web-only changes: published automatically, nobody reviews it by hand
//   review              there is code, but a closer look is needed: scripts/queue.mjs (server or desktop changes, no shared history, too big)
//   spotted             a demo with no code: a suggestion for the Spotted section
//   rejected            nothing to do (broken link, too old, account too new, already listed): the reasons go back
//
// Accepted listings are saved to the "submissions" release of nihar5hah/t3swap-submissions: <slug>.json plus a
// cover image. The site build downloads them. Every attempt, whatever its outcome, is also saved to the "inbox"
// release there. Nothing is committed to the site repo.
//   T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/submissions.mjs inbox          (counts and the review queue)
//   T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/submissions.mjs done <entry>   (take one off the queue)
//   T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/submissions.mjs remove <slug>  (take a listing down)
import { dirname, posix } from "node:path";
import { addedOn, checkListing, checkSubmittedText, FEATURE, isPlainProse, SUMMARY, TITLE } from "../listing-rules.mjs";
import { imageSize } from "../look.mjs";
import { isCopy, makers, themeParts, themesIn } from "./themes.mjs";

export const DATA_REPO = "nihar5hah/t3swap-submissions";
const TAG = "submissions";
const INBOX = "inbox";
export const UPSTREAM = "pingdotgg/t3code";
// Custom frontends shipped in 0.1.16-nightly.20261208.5927. Older work was made for patched builds, not this.
export const CUSTOM_FRONTEND_SHIPPED = "2026-12-08";
export const MAX_PER_OWNER = 5;
export const MAX_THEMES = 10;
const TAKEN_DOWN = "This was taken down. To bring it back, open an issue on GitHub.";
const MAX_IMAGE = 8e6;
// Where a demo link may point: places people post demos. Anything else could be a phishing page.
const DEMO_HOSTS = ["x.com", "twitter.com", "youtube.com", "www.youtube.com", "youtu.be", "loom.com", "www.loom.com", "reddit.com", "www.reddit.com", "github.com"];

const token = () => process.env.T3SWAP_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
export async function gh(path, { method = "GET", body, raw, accept, auth = token() } = {}) {
  const res = await fetch(path.startsWith("https://") ? path : `https://api.github.com/${path}`, {
    method,
    headers: {
      ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      accept: accept ?? "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(raw ? { "content-type": raw } : body ? { "content-type": "application/json" } : {}),
    },
    body: raw ? body : body && JSON.stringify(body),
  });
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new Error(`GitHub ${method} ${path.split("?")[0]}: ${res.status}`);
  return res.status === 204 ? null : accept ? res.text() : res.json(); // `accept` asks for a diff or a file: text
}

// --- Pure parts (check.mjs tests these).

// People paste "github.com/you/t3code", links copied from a tab with ?tab=readme, or a www. address.
const https = (link) => {
  const text = String(link ?? "").trim();
  return !text || /^\w+:/.test(text) ? text.replace(/^http:/i, "https:") : `https://${text}`;
};
const BRANCH = /^[\w.\/-]{1,200}$/;
// A repo link (its default branch), a branch link, a pull request or a theme's .json file, and/or a demo link. Nothing else: the link builds
// API paths. With no GitHub link, owner is null and only the demo counts.
export function parseLinks({ github, demo }) {
  let gitText = https(github).split(/[?#]/)[0].replace(/^https:\/\/www\.github\.com\//i, "https://github.com/");
  let demoText = https(demo);
  // A demo post pasted in the first box.
  if (!demoText && URL.canParse(gitText) && new URL(gitText).hostname !== "github.com" && DEMO_HOSTS.includes(new URL(gitText).hostname)) [gitText, demoText] = ["", https(github)];
  if (!gitText && !demoText) throw new Error("Paste a GitHub link to your code, a link to your demo post, or both.");
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100})(?:\/(?:tree|commits)\/([\w.\/-]{1,200})|\/pull\/(\d{1,9})(?:\/\w+)?|\/blob\/([\w.-]{1,100})\/([\w.%\/-]{1,300}\.json))?\/?$/.exec(gitText.replace(/\.git$/, ""));
  if (gitText && !m) throw new Error("Paste a GitHub link to your repo, like https://github.com/you/t3code or https://github.com/you/t3code/tree/your-branch.");
  let demoUrl = null;
  if (demoText) {
    try { demoUrl = new URL(demoText); } catch {}
    if (!demoUrl || demoUrl.protocol !== "https:" || !DEMO_HOSTS.includes(demoUrl.hostname)) {
      throw new Error("The demo link must be an https link to X, YouTube, Loom, Reddit or GitHub.");
    }
  }
  return { owner: m?.[1] ?? null, name: m?.[2] ?? null, branch: m?.[5] ?? m?.[3]?.replace(/\/$/, "") ?? null, pull: m?.[4] ?? null, file: m?.[6] ? decodeURIComponent(m[6]) : null, demo: demoUrl?.href ?? null };
}

export const slugify = (title) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "listing";

// The title's slug, with a number when it is taken.
export function freeSlug(title, taken) {
  const base = slugify(title);
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// "feat/model-picker-redesign" → "Model picker redesign". Generic branch names say nothing.
export function humanize(branch) {
  const words = branch.split("/").pop().replace(/[-_]+/g, " ").trim();
  if (/^(main|master|dev|develop|trunk|prod|production|release|staging|custom|frontend|custom frontend|ui|web|changes|patch|wip|test)$/i.test(words)) return null;
  // A branch an agent named ("codex/099c1bcde0") has a code, not words.
  return words.length < 4 || /\b(?=[a-f]*\d)[0-9a-f]{6,}\b/i.test(words) ? null : words[0].toUpperCase() + words.slice(1);
}

// "feat(web): redesign the model picker" → "Redesign the model picker." Commits about CI, builds, docs, tests,
// releases or dependencies say nothing to a visitor, so they are left out (null).
export function commitText(message) {
  const subject = message.split("\n")[0].trim();
  const m = /^(\w+)(?:\(([^)]*)\))?!?:\s*(.+)$/.exec(subject);
  if (/^merge\b|^revert\b/i.test(subject)) return null;
  if (m && (!/^(feat|fix|perf|refactor|style|ui)$/i.test(m[1]) || /^(ci|build|release|deps?|docs?|test|tests|chore)$/i.test(m[2] ?? ""))) return null;
  const text = (m ? m[3] : subject).trim();
  return text.length < 4 ? null : `${text[0].toUpperCase()}${text.slice(1)}`.replace(/\.?$/, ".");
}

// Markdown to plain text, for titles and summaries taken from a README.
const plain = (md) =>
  md.replace(/<!--[\s\S]*?-->/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "").replace(/[*_~`#>]+/g, "").replace(/\s+/g, " ").trim();

// The README's first heading and first real paragraph.
export function readmeText(md) {
  const blocks = md.replace(/```[\s\S]*?```/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const heading = blocks.map((b) => /^#\s+(.+)$/m.exec(b)?.[1] ?? /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(b)?.[1]).find(Boolean);
  const paragraph = blocks.find((b) => !/^(#|!\[|<|\||[-*+] |\d+\. |\[!\[)/.test(b) && plain(b).length >= 20);
  return { heading: heading && plain(heading), paragraph: paragraph && plain(paragraph) };
}

// Cut to `max` without leaving half an emoji at the end.
const cutAt = (text, max) => text.slice(0, max).replace(/[\ud800-\udbff]$/, "");
// Shorten to `max` at a sentence end when there is one.
export const fit = (text, max) => {
  if (!text || text.length <= max) return text;
  const cut = cutAt(text, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max / 3 ? cut.slice(0, end + 1) : `${cutAt(cut, max - 1).replace(/\s+\S*$/, "")}…`;
};
// The candidates that are plain prose of the right length. Summaries may be shortened; titles must fit as they are.
export const allPlain = (candidates, [min, max], shorten = true) =>
  [...new Set(candidates.map((c) => (shorten ? fit(c?.trim(), max) : c?.trim())))].filter((c) => isPlainProse(c, min, max));
export const firstPlain = (...args) => allPlain(...args)[0] ?? null;

// Image candidates from a README, in order, without badges or SVGs (an SVG can carry script).
export function readmeImages(markdown) {
  const found = [];
  for (const m of markdown.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const src = m[2] ?? m[3];
    const alt = m[1] ?? /\balt\s*=\s*["']([^"']*)["']/i.exec(m[0])?.[1] ?? "";
    if (/shields\.io|badgen\.net|badge|\/actions\/workflows\/|\.svg(\?|#|$)/i.test(src)) continue;
    found.push({ src, alt: alt.trim() });
  }
  return found;
}

// Where an image in a README really lives, pinned to the reviewed commit when it is in the repo.
// Only GitHub hosts: anything else could change, track visitors or be huge.
export function imageUrl(src, { owner, name, sha, readmePath }) {
  let url;
  try { url = new URL(src, `https://raw.githubusercontent.com/${owner}/${name}/${sha}/${posix.join(dirname(readmePath), "/")}`); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const blob = /^\/([\w.-]+)\/([\w.-]+)\/(?:blob|raw)\/[^/]+\/(.+)$/.exec(url.pathname);
  if (url.hostname === "github.com" && blob && blob[1].toLowerCase() === owner.toLowerCase() && blob[2].toLowerCase() === name.toLowerCase()) {
    return `https://raw.githubusercontent.com/${owner}/${name}/${sha}/${blob[3]}`;
  }
  if (url.hostname === "github.com" && url.pathname.startsWith("/user-attachments/assets/")) return url.href;
  if (["raw.githubusercontent.com", "user-images.githubusercontent.com"].includes(url.hostname)) return url.href;
  return null;
}

// Magic bytes, so a file named .png is really one.
// Only one whose size can be read: a cut-off file would break the page it is on.
export const imageType = (b) =>
  b.length > 12 && b.length <= MAX_IMAGE && imageSize(b)?.every((n) => n > 0) &&
  (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? "png"
    : b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpg"
    : b.subarray(0, 4).toString() === "GIF8" ? "gif"
    : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "webp"
    : null);

async function download(url) {
  const res = await fetch(url, { redirect: "follow" }).catch(() => null);
  if (!res?.ok || Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  const type = imageType(bytes);
  return type ? { bytes, type } : null;
}

// Where a copied repo (not a GitHub fork) meets T3 Code: walk its commits from the newest, a page at a time, and
// return the first one T3 Code also has. listPage(n) gives page n of commit SHAs; inUpstream(shas) gives the Set of
// those T3 Code has.
// ponytail: newest-first by date, up to 300 commits. Backdated commits or a branch more than 300 commits ahead of
// T3 Code won't be placed right; those go to review. Upgrade: a real merge-base with a shallow clone.
export async function sharedBase(listPage, inUpstream, maxPages = 3) {
  for (let page = 1; page <= maxPages; page++) {
    const shas = await listPage(page);
    const known = await inUpstream(shas);
    const hit = shas.find((sha) => known.has(sha));
    if (hit) return hit;
    if (shas.length < 100) return null;
  }
  return null;
}

// Which of these commits T3 Code has: one GraphQL call for up to 100 SHAs. Only asked about repos outside T3 Code's
// fork network: inside it, GitHub shares commits between forks, so the answer would be wrong.
async function inUpstream(shas) {
  if (!shas.length) return new Set();
  const [owner, name] = UPSTREAM.split("/");
  const query = `{ repository(owner: "${owner}", name: "${name}") { ${shas.map((sha, i) => `c${i}: object(oid: "${sha}") { oid }`).join(" ")} } }`;
  const r = await gh("graphql", { method: "POST", body: { query } });
  return new Set(shas.filter((_, i) => r?.data?.repository?.[`c${i}`]));
}

// The author's own changes on top of T3 Code at commit `sha`, as a GitHub compare. A fork is compared with T3 Code
// directly; a copy from the commit where its history meets T3 Code's. False when a copy shares no history.
export async function ownChanges(repo, owner, name, sha) {
  if ((repo.source ?? repo.parent)?.full_name === UPSTREAM) return gh(`repos/${UPSTREAM}/compare/main...${owner}:${name}:${sha}`);
  const listPage = async (page) => ((await gh(`repos/${owner}/${name}/commits?sha=${sha}&per_page=100&page=${page}`)) ?? []).map((c) => c.sha);
  const base = await sharedBase(listPage, inUpstream);
  // GitHub also finds commits that live only in other forks of T3 Code, so the base must be on T3 Code's main.
  const onMain = base && ["behind", "identical"].includes((await gh(`repos/${UPSTREAM}/compare/main...${base}`))?.status);
  return onMain ? gh(`repos/${owner}/${name}/compare/${base}...${sha}`) : false;
}

// --- Check a submission. Returns one of:
//   { listing, image, updated, titles, summaries, changes }  publish it; titles and summaries are the texts its author can
//                                 choose from, changes is GitHub's compare, for the search for copies (scripts/prints.mjs)
//   { review, github, commit }    reasons it needs a closer look
//   { spotted }                   a demo link with no code
//   { reasons, url?, branches? }  rejected; `url` when it is on the wall already, `branches` when another one has work

// Other branches of a fork with recent work by its owner, for someone who pasted the repo and not the branch. A fork can
// carry hundreds of T3 Code's own branches, so this reads what the owner pushed, newest first. `listed`: commits on the wall.
async function otherBranches(owner, name, listed) {
  const pushes = (await gh(`repos/${owner}/${name}/activity?actor=${owner}&per_page=100`).catch(() => null)) ?? [];
  const heads = new Map(); // branch -> its newest commit
  for (const p of pushes) if (p.ref?.startsWith("refs/heads/") && p.timestamp >= CUSTOM_FRONTEND_SHIPPED && !heads.has(p.ref.slice(11))) heads.set(p.ref.slice(11), p.after);
  const mine = [...heads].filter(([branch, sha]) => BRANCH.test(branch) && !/^0+$/.test(sha) && !listed.has(sha)).slice(0, 4);
  const ahead = await Promise.all(mine.map(async ([branch, sha]) => ({ branch, commits: (await gh(`repos/${UPSTREAM}/compare/main...${owner}:${name}:${sha}?per_page=1`).catch(() => null))?.ahead_by ?? 0 })));
  return ahead.filter((b) => b.commits > 0);
}

// A theme listing. The rules in scripts/themes.mjs are T3 Code's own, and a theme can't run code, so one that passes goes
// live. `all`: the themes found; `file`: the one the link names. `changed`: the files a fork changed, since it also carries T3 Code's README.
async function themeListing({ input, own, repo, owner, name, branch, branchName, sha, demo, all, file, changed }) {
  const today = new Date().toISOString().slice(0, 10);
  const accepted = await loadAccepted();
  const home = `https://github.com/${owner}/${name}`;
  const same = accepted.find((l) => l.install.type === "theme" && l.install.repo.toLowerCase() === home.toLowerCase() && (l.install.branch ?? repo.default_branch) === branchName);
  // A link to one file lists that one, next to what the listing has already: anyone can send a link, so it never takes any away.
  const themes = file ? all.filter((t) => t.path === file || same?.install.themes.some((x) => x.path === t.path)) : all;
  if (themes.length < all.length) changed ??= [];
  const twin = [...own, ...accepted].find((l) => l !== same && l.install.themes?.some((t) => themes.some((x) => isCopy(x, t))));
  if (twin?.hidden || twin?.gone) return { reasons: [TAKEN_DOWN] };
  if (twin) return { reasons: [`This theme is already on the wall as "${twin.title}" by ${twin.author}.`], url: `/f/${twin.slug}/` };
  if (!same && [...accepted, ...own.filter((l) => l.auto)].filter((l) => l.install.type === "theme" && l.author.toLowerCase() === owner.toLowerCase()).length >= MAX_THEMES) return { reasons: [`${owner} already has ${MAX_THEMES} theme listings, the most one account can add. More themes can go in one repo: they share a listing.`] };
  const readme = await gh(`repos/${owner}/${name}/readme?ref=${sha}`);
  const readmeMd = readme && (!changed || changed.includes(readme.path)) ? Buffer.from(readme.content, "base64").toString("utf8") : "";
  const { heading, paragraph } = readmeText(readmeMd);
  const one = themes.length === 1 ? themes[0].name : null;
  const modes = [...new Set(themes.flatMap((t) => Object.keys(t.modes)))].sort();
  const titles = allPlain([one, heading, /^t3-?code$/i.test(name) ? null : humanize(name), one && `${one} theme`, `${owner}'s T3 Code themes`], TITLE, false);
  const summaries = allPlain([changed ? null : repo.description, paragraph, `${themes.length === 1 ? "A theme" : `${themes.length} themes`} for T3 Code by @${owner}, ${modes.join(" and ")}${themes.some((t) => t.animated) ? ", with motion" : ""}.`], SUMMARY);
  const pick = (all, ...wanted) => wanted.find((t) => all.includes(t)) ?? all[0];
  const title = pick(titles, input.title, same?.title), summary = pick(summaries, input.summary, same?.summary);
  const demoLink = same?.links?.find((x) => x.label.startsWith("Demo")) ?? (demo && { label: "Demo, sent with the link", url: demo });
  const listing = {
    slug: same?.slug ?? freeSlug(title, new Set([...own, ...accepted].map((l) => l.slug))), title, author: owner, kind: "theme", added: same ? addedOn(same) : today, summary, features: [],
    ...themeParts({ owner, name, branch: branchName === repo.default_branch ? null : branchName, commit: sha, date: branch.commit.commit.committer.date, themes }, today),
    license: repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : "Not stated",
    links: [{ label: "Repository", url: branchName === repo.default_branch ? home : `${home}/tree/${branchName}` }, ...(demoLink ? [demoLink] : [])],
  };
  try {
    checkSubmittedText(listing);
    checkListing(listing, process.cwd());
  } catch (e) {
    return { reasons: [`The theme can't be listed as it is: ${e.message}.`] };
  }
  const image = await coverFor(listing, { owner, name, sha, readme, readmeMd, files: changed, added: changed ?? [] });
  checkListing(listing, process.cwd());
  return { listing, image, updated: !!same, titles, summaries };
}

// Finds a picture for `listing`, sets its `shot`, and returns the bytes; null when there is none. `files`: the ones a fork's
// author changed; without it, the whole repo is theirs. `added`: image files worth a look when nothing else is found.
async function coverFor(listing, { owner, name, sha, readme, readmeMd, files, added }) {
  // The cover: the repo's own social preview if the author set one, then images the author added to the README,
  // then image files the author added (outside apps/). Otherwise the site shows a drawing.
  const candidates = [];
  const og = await gh("graphql", { method: "POST", body: { query: `{ repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { usesCustomOpenGraphImage openGraphImageUrl } }` } }).catch(() => null);
  const r = og?.data?.repository;
  if (r?.usesCustomOpenGraphImage && new URL(r.openGraphImageUrl).hostname === "repository-images.githubusercontent.com") {
    candidates.push({ url: r.openGraphImageUrl, alt: `${listing.title}, cover image`, credit: `Cover image of ${owner}/${name}` });
  }
  for (const { src, alt } of readmeMd ? readmeImages(readmeMd) : []) {
    const url = imageUrl(src, { owner, name, sha, readmePath: readme.path });
    // An image file in the repo counts only if the author added or changed it (not T3 Code's own logo).
    const inRepo = url?.startsWith(`https://raw.githubusercontent.com/${owner}/${name}/${sha}/`) && decodeURIComponent(url.slice(url.indexOf(sha) + 41));
    if (url && (!inRepo || !files || files.includes(inRepo))) candidates.push({ url, alt, credit: `From the README of ${owner}/${name}` });
  }
  for (const f of added) {
    if (/\.(png|jpe?g|gif|webp)$/i.test(f) && !f.startsWith("apps/")) {
      candidates.push({ url: `https://raw.githubusercontent.com/${owner}/${name}/${sha}/${f}`, alt: "", credit: `From ${owner}/${name}` });
    }
  }
  let image = null;
  for (const c of candidates.slice(0, 6)) {
    image = await download(c.url);
    if (!image) continue;
    const alt = firstPlain([c.alt], [1, 200]) ?? `${listing.title}, screenshot`;
    listing.shot = { src: `/shots/${listing.slug}.${image.type}`, alt, credit: c.credit };
    break;
  }
  return image;
}

// `own` is data/listings.json: the listings added by hand. `input.title` and `input.summary` pick one of the texts found in
// the repo. Anyone can send anyone's link, so free text here would let a stranger write under the author's name.
export async function check(input, own = []) {
  let link;
  try { link = parseLinks(input); } catch (e) { return { reasons: [e.message] }; }
  let { owner, name, branch: wanted, demo } = link;
  if (!owner) return { spotted: demo };
  let pullTitle = null;
  if (link.pull) {
    const pr = await gh(`repos/${owner}/${name}/pulls/${link.pull}`);
    if (!pr?.head?.repo || !BRANCH.test(pr.head.ref)) return { reasons: ["That pull request's branch was not found. Paste a link to the branch instead."] };
    pullTitle = commitText(pr.title ?? "")?.replace(/\.$/, "");
    [owner, name, wanted] = [pr.head.repo.owner.login, pr.head.repo.name, pr.head.ref];
  }
  const repo = await gh(`repos/${owner}/${name}`);
  if (!repo) return { reasons: [`${owner}/${name} was not found on GitHub, or it is private.`] };
  const branchName = wanted ?? repo.default_branch;
  const branch = await gh(`repos/${owner}/${name}/branches/${encodeURIComponent(branchName)}`);
  if (!branch) return { reasons: [`The branch ${branchName} was not found in ${owner}/${name}.`] };
  const sha = branch.commit.sha;
  const github = `https://github.com/${owner}/${name}/tree/${branchName}`;
  // A listing of this branch, or of this very commit under another branch name. A "repo" listing follows the default branch.
  const isThis = (l) => l.install.repo?.toLowerCase() === `https://github.com/${owner}/${name}`.toLowerCase() && branchName === (l.install.branch ?? repo.default_branch);
  const upstream = repo.full_name === UPSTREAM;
  const listedByHand = own.find((l) => l.install.commit === sha || (!upstream && isThis(l)));
  if (listedByHand?.hidden || listedByHand?.gone) return { reasons: [TAKEN_DOWN] };
  if (listedByHand) return { reasons: ["This is already on the wall. New commits are checked every few hours, so there is nothing to send again."], url: `/f/${listedByHand.slug}/` };
  if (upstream) return { reasons: ["That branch is in T3 Code's own repo. Paste a link to your fork or your branch."] };
  // Before anything else, so throwaway accounts can't fill the review queue either.
  const user = await gh(`users/${owner}`);
  if (!user || Date.now() - Date.parse(user.created_at) < 7 * 864e5) return { reasons: [`The GitHub account ${owner} must be at least 7 days old.`] };

  const cmp = await ownChanges(repo, owner, name, sha);
  // Themes: a repo of its own with theme files, or a fork that adds theme files and nothing to the app.
  const tree = cmp === false || (cmp?.ahead_by > 0 && !cmp.files.some((f) => /^(apps|packages)\//.test(f.filename)));
  const found = tree || link.file ? await themesIn(owner, name, sha, cmp ? { only: cmp.files.map((f) => f.filename).filter((f) => f.endsWith(".json")) } : {}) : { themes: [], refused: [] };
  // A gallery: themes by different people. Listing it would put them all under its owner's name.
  if (makers(found.themes) > 1) return { reasons: [`${owner}/${name} has themes by different people. Each author can share their own from their own repo, so the credit is right.`] };
  if (link.file && !found.themes.some((t) => t.path === link.file)) return { reasons: [`${link.file} can't be used as a T3 Code theme: ${found.refused.find((x) => x.path === link.file)?.why ?? "no theme was found there"}.`] };
  if (found.themes.length && !(cmp === false && !link.file && found.patches)) {
    if (cmp === false && repo.fork) return { reasons: [`${owner}/${name} is a fork of ${repo.source?.full_name ?? "another repo"}, so its author would get no credit. If the theme is your own, share it from a repo of its own.`] };
    return themeListing({ input, own, repo, owner, name, branch, branchName, sha, demo, all: found.themes, file: link.file, changed: cmp ? cmp.files.map((f) => f.filename) : null });
  }
  if (cmp === false && found.refused.length && !found.patches) return { reasons: found.refused.slice(0, 4).map((x) => `${x.path} can't be used as a T3 Code theme: ${x.why}.`) };
  if (cmp === false) return { review: [`${owner}/${name} doesn't share any history with T3 Code, so the checker can't tell what you changed.`], github, commit: sha };
  if (!cmp || cmp.ahead_by < 1) return { reasons: [`The branch ${branchName} has no commits of its own on top of T3 Code.`], branches: wanted ? [] : await otherBranches(owner, name, new Set([...own, ...(await loadAccepted())].map((l) => l.install.commit))) };

  // Everything else is checked at once, so the submitter sees every reason together. `reasons` turn it down;
  // `review` means there is real work here, but a person has to decide how to list it.
  const reasons = [];
  const review = [];
  if (cmp.ahead_by > 250 || cmp.files.length >= 300) review.push("It changes too much to check automatically (over 250 commits or 300 files).");
  const files = cmp.files.map((f) => f.filename);
  const server = files.filter((f) => /^apps\/(server|desktop)\//.test(f));
  if (server.length) review.push(`It also changes T3 Code's server or desktop app (${server.slice(0, 4).join(", ")}${server.length > 4 ? ` and ${server.length - 4} more` : ""}), which a custom frontend can't. The web part may still work on its own.`);
  const today = new Date().toISOString().slice(0, 10);
  // An author sets a commit's date, so one from the future counts as today.
  const headDate = [branch.commit.commit.committer.date.slice(0, 10), today].sort()[0];
  if (headDate < CUSTOM_FRONTEND_SHIPPED) reasons.push(`The branch was last changed on ${headDate}, before T3 Code added Use Custom Frontend (${CUSTOM_FRONTEND_SHIPPED}).`);

  const accepted = await loadAccepted();
  const same = accepted.find((l) => l.kind !== "theme" && isThis(l));
  const twin = !same && accepted.find((l) => l.install.commit === sha);
  if (twin) return { reasons: ["This is already on the wall, from another branch with the same code."], url: `/f/${twin.slug}/` };
  // The queue (scripts/queue.mjs) publishes into data/listings.json, marked `auto`.
  if (!same && [...accepted, ...own.filter((l) => l.auto)].filter((l) => l.kind !== "theme" && l.author.toLowerCase() === owner.toLowerCase()).length >= MAX_PER_OWNER) {
    reasons.push(`${owner} already has ${MAX_PER_OWNER} listings, the most one account can add automatically.`);
  }
  if (reasons.length) return { reasons };
  if (review.length) return { review, github, commit: sha };

  // Title, summary and the list of changes come from the repo. A fork inherits T3 Code's own README and
  // description, so those only count when the author changed them.
  const t3code = await gh(`repos/${UPSTREAM}`);
  const readme = await gh(`repos/${owner}/${name}/readme?ref=${sha}`);
  const readmeMd = readme && files.includes(readme.path) ? Buffer.from(readme.content, "base64").toString("utf8") : "";
  const { heading, paragraph } = readmeText(readmeMd);
  const ownDescription = repo.description && repo.description !== t3code?.description ? repo.description : null;
  const webOnly = files.every((f) => f.startsWith("apps/web/"));
  const webFiles = files.filter((f) => f.startsWith("apps/web/")).length;
  const changes = [...new Set(cmp.commits.map((c) => commitText(c.commit.message)).filter(Boolean))];
  // A long first change still makes a title when cut at a comma or a space: "Add a workspace shell, tabs, mission control".
  const firstChange = changes[0]?.replace(/\.$/, "");
  const shortChange = firstChange && firstChange.length > TITLE[1] ? cutAt(firstChange, TITLE[1]).replace(/(,[^,]*|\s+\S*)$/, "") : firstChange;
  const titles = allPlain([pullTitle, heading && !/^t3\s*code\b/i.test(heading) ? heading : null, humanize(branchName), shortChange, /^t3-?code$/i.test(name) ? null : humanize(name), `${owner}'s T3 Code frontend`], TITLE, false);
  const summaries = allPlain([ownDescription, paragraph, changes.slice(0, 2).join(" "), changes[0], `${cmp.ahead_by} commit${cmp.ahead_by === 1 ? "" : "s"} by @${owner} on top of T3 Code, changing ${files.length} file${files.length === 1 ? "" : "s"}${webOnly ? " in the web app" : ""}.`], SUMMARY);
  const pickText = (found, ...wanted) => wanted.find((t) => found.includes(t)) ?? found[0];
  const title = pickText(titles, input.title, same?.title);
  const summary = pickText(summaries, input.summary, same?.summary);
  const features = changes.filter((c) => isPlainProse(c, ...FEATURE)).slice(0, 6);

  const taken = new Set([...own, ...accepted].map((l) => l.slug));
  const slug = same?.slug ?? freeSlug(title, taken);

  // Anyone can send a link again, so an update never swaps the demo that is there.
  const demoLink = same?.links?.find((x) => x.label.startsWith("Demo")) ?? (demo && { label: "Demo, sent with the link", url: demo });
  const base = cmp.merge_base_commit;
  const outside = files.filter((f) => !f.startsWith("apps/web/"));
  // The install prompt picks the commits without merges (merges only join branches), so count those.
  const picked = cmp.commits.filter((c) => c.parents.length === 1).length || cmp.ahead_by;
  const listing = {
    slug,
    title,
    author: owner,
    // ponytail: a size rule. A small change to the web app is probably one component, a big one a frontend.
    kind: webFiles <= 25 ? "component" : "frontend",
    summary,
    features,
    install: { type: "branch", repo: `https://github.com/${owner}/${name}`, branch: branchName, commits: picked, commit: sha, range: `${base.sha}..${sha}` },
    baseVersion: `upstream main (${base.commit.committer.date.slice(0, 10)})`,
    lastUpdated: headDate,
    added: same ? addedOn(same) : today,
    license: repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : "Not stated",
    files: files.length,
    webOnly,
    needsServer: false,
    links: [{ label: "Branch on GitHub", url: `https://github.com/${owner}/${name}/tree/${branchName}` }, ...(demoLink ? [demoLink] : [])],
    verified: `Added automatically on ${today}, not reviewed by a person. Checked against GitHub: ${picked} commit${picked === 1 ? "" : "s"} on top of T3 Code (from ${base.sha.slice(0, 10)}), pinned to commit ${sha.slice(0, 10)}. ${outside.length ? `Outside apps/web it also changes ${outside.slice(0, 8).join(", ")}${outside.length > 8 ? ` and ${outside.length - 8} more` : ""}.` : "All changes are in apps/web."} No server or desktop changes.`,
  };
  try {
    checkSubmittedText(listing);
    checkListing(listing, process.cwd());
  } catch (e) {
    return { review: [`The checker couldn't write a safe title and summary from the repo (${e.message})`], github, commit: sha };
  }

  const image = await coverFor(listing, { owner, name, sha, readme, readmeMd, files, added: cmp.files.filter((f) => f.status === "added").map((f) => f.filename) });
  checkListing(listing, process.cwd());
  return { listing, image, updated: !!same, titles, summaries, changes: cmp };
}

// --- Storage: the "submissions" release of the data repo. One <slug>.json per listing, so two submissions at
// the same time never overwrite each other.

const release = () => gh(`repos/${DATA_REPO}/releases/tags/${TAG}`);

// Every accepted listing, with its cover's bytes when `withImages`.
export async function loadAccepted({ withImages = false } = {}) {
  const rel = await release();
  if (!rel) return [];
  const byName = new Map(rel.assets.map((a) => [a.name, a]));
  const out = [];
  for (const a of rel.assets.filter((a) => a.name.endsWith(".json"))) {
    const listing = await (await fetch(a.browser_download_url)).json();
    if (withImages && listing.shot) {
      const asset = byName.get(listing.shot.src.slice("/shots/".length));
      const bytes = asset && Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer());
      if (bytes && imageType(bytes)) listing.image = bytes;
      else delete listing.shot;
    }
    out.push(listing);
  }
  return out;
}

export async function save(listing, image) {
  const rel = (await release()) ?? (await gh(`repos/${DATA_REPO}/releases`, {
    method: "POST",
    body: { tag_name: TAG, name: "Submissions", body: "Listings that passed the T3 Swap checker, one JSON file each, with their cover images. The site build downloads these.", make_latest: "false" },
  }));
  // Replace this listing's files: an update may change the image type.
  for (const a of rel.assets) if (a.name === `${listing.slug}.json` || a.name.startsWith(`${listing.slug}.`)) await gh(`repos/${DATA_REPO}/releases/assets/${a.id}`, { method: "DELETE" });
  const upload = (assetName, bytes, type) => gh(`https://uploads.github.com/repos/${DATA_REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName)}`, { method: "POST", raw: type, body: bytes });
  if (image && listing.shot) await upload(listing.shot.src.slice("/shots/".length), image.bytes, `image/${image.type === "jpg" ? "jpeg" : image.type}`);
  await upload(`${listing.slug}.json`, Buffer.from(JSON.stringify(listing, null, 2)), "application/json");
}

// Every attempt, as one small JSON file in the "inbox" release: what was pasted, the outcome and why.
// ponytail: one asset per attempt, fine for hundreds. Upgrade: a database, if it ever gets busy.
// Returns the file's name: the share page follows the answer by it.
export async function record(entry) {
  const rel = (await gh(`repos/${DATA_REPO}/releases/tags/${INBOX}`)) ?? (await gh(`repos/${DATA_REPO}/releases`, {
    method: "POST",
    body: { tag_name: INBOX, name: "Inbox", body: "One file per submission attempt: what was pasted, the outcome and the reasons. Not read by the site.", make_latest: "false" },
  }));
  const name = `${entry.at.replace(/[:.]/g, "-")}-${entry.outcome}-${Math.random().toString(36).slice(2, 8)}.json`;
  await gh(`https://uploads.github.com/repos/${DATA_REPO}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, { method: "POST", raw: "application/json", body: Buffer.from(JSON.stringify(entry, null, 2)) });
  return name;
}

// Rebuild the site. The hook URL is a secret: never print it.
export async function rebuild() {
  if (!process.env.VERCEL_DEPLOY_HOOK) return false;
  return (await fetch(process.env.VERCEL_DEPLOY_HOOK, { method: "POST" })).ok;
}

// Wake the queue (scripts/queue.mjs) now: its timer starts hours late. T3SWAP_QUEUE_TOKEN may only start and stop this
// repo's workflows, not change its code.
export async function wake() {
  if (!process.env.T3SWAP_QUEUE_TOKEN) throw new Error("T3SWAP_QUEUE_TOKEN is not set");
  await gh("repos/nihar5hah/t3swap/actions/workflows/queue.yml/dispatches", { method: "POST", body: { ref: "main" }, auth: process.env.T3SWAP_QUEUE_TOKEN });
}

async function remove(slug) {
  const rel = await release();
  const mine = rel?.assets.filter((a) => a.name === `${slug}.json` || a.name.startsWith(`${slug}.`)) ?? [];
  if (!mine.length) throw new Error(`No submitted listing called ${slug}.`);
  for (const a of mine) await gh(`repos/${DATA_REPO}/releases/assets/${a.id}`, { method: "DELETE" });
  console.log(`Removed ${slug}. ${(await rebuild()) ? "The site is rebuilding." : "Redeploy the site to take it down."}`);
}

// Counts by outcome, then what still needs a person: review and spotted entries not marked done.
async function inbox() {
  const rel = await gh(`repos/${DATA_REPO}/releases/tags/${INBOX}`);
  const entries = await Promise.all((rel?.assets ?? []).map(async (a) => ({ file: a.name, done: a.name.startsWith("done-"), ...(await (await fetch(a.browser_download_url)).json()) })));
  const counts = Object.groupBy(entries, (e) => e.outcome);
  console.log(Object.entries(counts).map(([k, v]) => `${k}: ${v.length}`).join("   ") || "No submissions yet.");
  const open = entries.filter((e) => !e.done && (e.outcome === "review" || e.outcome === "spotted")).sort((a, b) => a.at.localeCompare(b.at));
  for (const e of open) console.log(`\n${e.file}\n  ${e.outcome} · ${e.at}\n  ${[e.github, e.demo].filter(Boolean).join("  ")}\n  ${(e.reasons ?? []).join("\n  ")}`);
  if (!open.length) console.log("Nothing waiting for review.");
}

// Mark an inbox entry handled: renamed "done-…", so it stays in the counts but leaves the queue.
async function done(file) {
  const rel = await gh(`repos/${DATA_REPO}/releases/tags/${INBOX}`);
  const asset = rel?.assets.find((a) => a.name === file);
  if (!asset) throw new Error(`No inbox entry called ${file}.`);
  await gh(`repos/${DATA_REPO}/releases/assets/${asset.id}`, { method: "PATCH", body: { name: `done-${file}` } });
  console.log(`Marked ${file} done.`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [command, arg] = process.argv.slice(2);
  if (command === "remove" && arg) await remove(arg);
  else if (command === "inbox") await inbox();
  else if (command === "done" && arg) await done(arg);
  else console.log("Usage: T3SWAP_GITHUB_TOKEN=… node scripts/submissions.mjs inbox | done <entry> | remove <slug>");
}
