// The submission checker. Turns a GitHub link into a listing, or into the reasons it can't be one.
// The site's /api/submit function (api/submit.mjs) runs it; nobody reviews accepted listings by hand.
//
// Accepted listings are saved to the "submissions" release of nihar5hah/t3swap-submissions: <slug>.json plus a
// cover image. The site build downloads them. Nothing is committed to the site repo.
// Take one down:  T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/submissions.mjs remove <slug>   (then redeploy)
import { dirname, posix } from "node:path";
import { checkListing, checkSubmittedText, FEATURE, isPlainProse, SUMMARY, TITLE } from "../listing-rules.mjs";

export const DATA_REPO = "nihar5hah/t3swap-submissions";
const TAG = "submissions";
const UPSTREAM = "pingdotgg/t3code";
// Custom frontends shipped in 0.1.16-nightly.20261208.5927. Older work was made for patched builds, not this.
const CUSTOM_FRONTEND_SHIPPED = "2026-12-08";
const MAX_PER_OWNER = 5;
const MAX_IMAGE = 8e6;
// Where a demo link may point: places people post demos. Anything else could be a phishing page.
const DEMO_HOSTS = ["x.com", "twitter.com", "youtube.com", "www.youtube.com", "youtu.be", "loom.com", "www.loom.com", "reddit.com", "www.reddit.com", "github.com"];

const token = () => process.env.T3SWAP_GITHUB_TOKEN ?? process.env.GITHUB_TOKEN;
async function gh(path, { method = "GET", body, raw } = {}) {
  const res = await fetch(path.startsWith("https://") ? path : `https://api.github.com/${path}`, {
    method,
    headers: {
      ...(token() ? { authorization: `Bearer ${token()}` } : {}),
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(raw ? { "content-type": raw } : body ? { "content-type": "application/json" } : {}),
    },
    body: raw ? body : body && JSON.stringify(body),
  });
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new Error(`GitHub ${method} ${path.split("?")[0]}: ${res.status}`);
  return res.status === 204 ? null : res.json();
}

// --- Pure parts (check.mjs tests these).

// A repo link (its default branch) or a branch link. Nothing else: the link builds API paths.
export function parseLinks({ github, demo }) {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100})(?:\/tree\/([\w.\/-]{1,200}))?\/?$/.exec(String(github ?? "").trim().replace(/\.git$/, ""));
  if (!m) throw new Error("Paste a GitHub link to your fork, like https://github.com/you/t3code or https://github.com/you/t3code/tree/your-branch.");
  let demoUrl = null;
  if (demo && String(demo).trim()) {
    try { demoUrl = new URL(String(demo).trim()); } catch {}
    if (!demoUrl || demoUrl.protocol !== "https:" || !DEMO_HOSTS.includes(demoUrl.hostname)) {
      throw new Error("The demo link must be an https link to X, YouTube, Loom, Reddit or GitHub.");
    }
  }
  return { owner: m[1], name: m[2], branch: m[3]?.replace(/\/$/, "") ?? null, demo: demoUrl?.href ?? null };
}

export const slugify = (title) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "listing";

// "feat/model-picker-redesign" → "Model picker redesign". Generic branch names say nothing.
export function humanize(branch) {
  const words = branch.split("/").pop().replace(/[-_]+/g, " ").trim();
  if (/^(main|master|dev|develop|trunk|prod|production|release|staging|custom|frontend|custom frontend|ui|web|changes|patch|wip|test)$/i.test(words)) return null;
  return words.length < 4 ? null : words[0].toUpperCase() + words.slice(1);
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

// Shorten to `max` at a sentence end when there is one.
export const fit = (text, max) => {
  if (!text || text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
};
// The first candidate that is plain prose of the right length. Summaries may be shortened; titles must fit as they are.
export const firstPlain = (candidates, [min, max], shorten = true) =>
  candidates.map((c) => (shorten ? fit(c?.trim(), max) : c?.trim())).find((c) => isPlainProse(c, min, max)) ?? null;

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
export const imageType = (b) =>
  b.length > 12 && b.length <= MAX_IMAGE &&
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

// --- Check a submission. Returns { listing, image, updated } or { reasons }.

// `own` is data/listings.json: the listings added by hand.
export async function check(input, own = []) {
  let link;
  try { link = parseLinks(input); } catch (e) { return { reasons: [e.message] }; }
  const { owner, name, demo } = link;
  const repo = await gh(`repos/${owner}/${name}`);
  if (!repo) return { reasons: [`${owner}/${name} was not found on GitHub, or it is private.`] };
  if ((repo.source ?? repo.parent)?.full_name !== UPSTREAM) {
    return { reasons: [`${owner}/${name} is not a fork of ${UPSTREAM}. Only branches on a fork can be added automatically, because the install prompt is built from your commits.`] };
  }
  const branchName = link.branch ?? repo.default_branch;
  const branch = await gh(`repos/${owner}/${name}/branches/${encodeURIComponent(branchName)}`);
  if (!branch) return { reasons: [`The branch ${branchName} was not found in ${owner}/${name}.`] };
  const sha = branch.commit.sha;
  const cmp = await gh(`repos/${UPSTREAM}/compare/main...${owner}:${name}:${sha}`);
  if (!cmp || cmp.ahead_by < 1) return { reasons: [`The branch ${branchName} has no commits of its own on top of T3 Code.`] };

  // Everything else is checked at once, so the submitter sees every reason together.
  const reasons = [];
  const user = await gh(`users/${owner}`);
  if (!user || Date.now() - Date.parse(user.created_at) < 7 * 864e5) reasons.push(`The GitHub account ${owner} must be at least 7 days old.`);
  if (cmp.ahead_by > 250 || cmp.files.length >= 300) reasons.push("The branch changes too much to check automatically (over 250 commits or 300 files).");
  const files = cmp.files.map((f) => f.filename);
  const server = files.filter((f) => /^apps\/(server|desktop)\//.test(f));
  if (server.length) reasons.push(`A custom frontend cannot change T3 Code's server or desktop app, and this branch does: ${server.slice(0, 4).join(", ")}${server.length > 4 ? ` and ${server.length - 4} more` : ""}.`);
  const headDate = branch.commit.commit.committer.date.slice(0, 10);
  if (headDate < CUSTOM_FRONTEND_SHIPPED) reasons.push(`The branch was last changed on ${headDate}, before T3 Code added Use Custom Frontend (${CUSTOM_FRONTEND_SHIPPED}).`);

  const accepted = await loadAccepted();
  const isThis = (l) => l.install.repo?.toLowerCase() === `https://github.com/${owner}/${name}`.toLowerCase() && l.install.branch === branchName;
  const listedByHand = own.find(isThis);
  if (listedByHand) return { reasons: [`This branch is already on the shelf: https://t3swap.vercel.app/f/${listedByHand.slug}/`] };
  const same = accepted.find(isThis);
  if (!same && accepted.filter((l) => l.author.toLowerCase() === owner.toLowerCase()).length >= MAX_PER_OWNER) {
    reasons.push(`${owner} already has ${MAX_PER_OWNER} listings, the most one account can add automatically.`);
  }
  if (reasons.length) return { reasons };

  // Title, summary and the list of changes come from the repo. A fork inherits T3 Code's own README and
  // description, so those only count when the author changed them.
  const upstream = await gh(`repos/${UPSTREAM}`);
  const readme = await gh(`repos/${owner}/${name}/readme?ref=${sha}`);
  const readmeMd = readme && files.includes(readme.path) ? Buffer.from(readme.content, "base64").toString("utf8") : "";
  const { heading, paragraph } = readmeText(readmeMd);
  const ownDescription = repo.description && repo.description !== upstream?.description ? repo.description : null;
  const webOnly = files.every((f) => f.startsWith("apps/web/"));
  const webFiles = files.filter((f) => f.startsWith("apps/web/")).length;
  const changes = [...new Set(cmp.commits.map((c) => commitText(c.commit.message)).filter(Boolean))];
  // A long first change still makes a title when cut at a comma: "Add a workspace shell, tabs, mission control".
  const firstChange = changes[0]?.replace(/\.$/, "");
  const shortChange = firstChange && firstChange.length > TITLE[1] ? firstChange.slice(0, TITLE[1]).replace(/,[^,]*$/, "") : firstChange;
  const title = firstPlain([heading && !/^t3\s*code\b/i.test(heading) ? heading : null, humanize(branchName), shortChange, /^t3-?code$/i.test(name) ? null : humanize(name), `${owner}'s T3 Code frontend`], TITLE, false);
  const summary = firstPlain([ownDescription, paragraph, changes.slice(0, 2).join(" "), changes[0], `${cmp.ahead_by} commit${cmp.ahead_by === 1 ? "" : "s"} by @${owner} on top of T3 Code, changing ${files.length} file${files.length === 1 ? "" : "s"}${webOnly ? " in the web app" : ""}.`], SUMMARY);
  const features = changes.filter((c) => isPlainProse(c, ...FEATURE)).slice(0, 6);

  const taken = new Set([...own, ...accepted].map((l) => l.slug));
  let slug = same?.slug ?? slugify(title);
  if (!same) for (let n = 2, base = slug; taken.has(slug); n++) slug = `${base}-${n}`;

  const base = cmp.merge_base_commit;
  const outside = files.filter((f) => !f.startsWith("apps/web/"));
  const listing = {
    slug,
    title,
    author: owner,
    // ponytail: a size rule. A small change to the web app is probably one component, a big one a whole UI.
    kind: webFiles <= 25 ? "component" : "frontend",
    summary,
    features,
    install: { type: "branch", repo: `https://github.com/${owner}/${name}`, branch: branchName, commits: cmp.ahead_by, commit: sha, range: `${base.sha}..${sha}` },
    baseVersion: `upstream main (${base.commit.committer.date.slice(0, 10)})`,
    lastUpdated: headDate,
    license: repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : "Not stated",
    files: files.length,
    webOnly,
    needsServer: false,
    links: [{ label: "Branch on GitHub", url: `https://github.com/${owner}/${name}/tree/${branchName}` }, ...(demo ? [{ label: "Demo", url: demo }] : [])],
    verified: `Added automatically on ${new Date().toISOString().slice(0, 10)}, not reviewed by a person. Checked against GitHub: ${cmp.ahead_by} commit${cmp.ahead_by === 1 ? "" : "s"} on top of upstream, pinned to commit ${sha.slice(0, 10)}. ${outside.length ? `Outside apps/web it also changes ${outside.slice(0, 8).join(", ")}${outside.length > 8 ? ` and ${outside.length - 8} more` : ""}.` : "All changes are in apps/web."} No server or desktop changes.`,
  };
  try {
    checkSubmittedText(listing);
    checkListing(listing, process.cwd());
  } catch (e) {
    return { reasons: [e.message] };
  }

  // The cover: the repo's own social preview if the author set one, then images the author added to the README,
  // then image files the author added (outside apps/). Otherwise the site shows its dot loader.
  const candidates = [];
  const og = await gh("graphql", { method: "POST", body: { query: `{ repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { usesCustomOpenGraphImage openGraphImageUrl } }` } }).catch(() => null);
  const r = og?.data?.repository;
  if (r?.usesCustomOpenGraphImage && new URL(r.openGraphImageUrl).hostname === "repository-images.githubusercontent.com") {
    candidates.push({ url: r.openGraphImageUrl, alt: `${title}, cover image`, credit: `Cover image of ${owner}/${name}` });
  }
  for (const { src, alt } of readmeMd ? readmeImages(readmeMd) : []) {
    const url = imageUrl(src, { owner, name, sha, readmePath: readme.path });
    // An image file in the repo counts only if the author added or changed it (not T3 Code's own logo).
    const inRepo = url?.startsWith(`https://raw.githubusercontent.com/${owner}/${name}/${sha}/`) && decodeURIComponent(url.slice(url.indexOf(sha) + 41));
    if (url && (!inRepo || files.includes(inRepo))) candidates.push({ url, alt, credit: `From the README of ${owner}/${name}` });
  }
  for (const f of cmp.files) {
    if (f.status === "added" && /\.(png|jpe?g|gif|webp)$/i.test(f.filename) && !f.filename.startsWith("apps/")) {
      candidates.push({ url: `https://raw.githubusercontent.com/${owner}/${name}/${sha}/${f.filename}`, alt: "", credit: `From ${owner}/${name}` });
    }
  }
  let image = null;
  for (const c of candidates.slice(0, 6)) {
    image = await download(c.url);
    if (!image) continue;
    const alt = firstPlain([c.alt], [1, 200]) ?? `${title}, screenshot`;
    listing.shot = { src: `/shots/${slug}.${image.type}`, alt, credit: c.credit };
    break;
  }
  checkListing(listing, process.cwd());
  return { listing, image, updated: !!same };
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

// Rebuild the site. The hook URL is a secret: never print it.
export async function rebuild() {
  if (!process.env.VERCEL_DEPLOY_HOOK) return false;
  return (await fetch(process.env.VERCEL_DEPLOY_HOOK, { method: "POST" })).ok;
}

async function remove(slug) {
  const rel = await release();
  const mine = rel?.assets.filter((a) => a.name === `${slug}.json` || a.name.startsWith(`${slug}.`)) ?? [];
  if (!mine.length) throw new Error(`No submitted listing called ${slug}.`);
  for (const a of mine) await gh(`repos/${DATA_REPO}/releases/assets/${a.id}`, { method: "DELETE" });
  console.log(`Removed ${slug}. ${(await rebuild()) ? "The site is rebuilding." : "Redeploy the site to take it down."}`);
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [command, slug] = process.argv.slice(2);
  if (command === "remove" && slug) await remove(slug);
  else console.log("Usage: T3SWAP_GITHUB_TOKEN=… node scripts/submissions.mjs remove <slug>");
}
