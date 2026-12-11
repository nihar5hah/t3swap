// The submission checker. Runs in GitHub Actions (.github/workflows/submissions.yml), never on the site.
//
// "check": a new issue titled "Listing: …" (from the site's Share a frontend form) is checked against GitHub.
//   If it passes, the issue gets the computed listing as a comment from the bot, the "listed" label, and is closed;
//   then "publish" runs. If not, the bot says why and closes it.
// "publish": every issue labelled "listed" (and not "removed") is gathered into submissions.json and uploaded,
//   with each listing's README image, to this repo's "submissions" release. Then the site is rebuilt.
//   The build (build.mjs) downloads that release. Nothing here is committed to the repo.
//
// To take a listing down: add the "removed" label to its issue (or remove "listed"). That re-runs publish.
import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { checkListing, checkSubmittedText } from "../listing-rules.mjs";

const UPSTREAM = "pingdotgg/t3code";
// Custom frontends shipped in 0.1.16-nightly.20261208.5927. Older work was made for patched builds, not this.
const CUSTOM_FRONTEND_SHIPPED = "2026-12-08";
const MARK = "<!-- t3swap-listing -->";
const TAG = "submissions";
const MAX_IMAGE = 8e6;

const gh = async (path, { method = "GET", body, raw } = {}) => {
  const res = await fetch(path.startsWith("https://") ? path : `https://api.github.com/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(raw ? { "content-type": raw } : body ? { "content-type": "application/json" } : {}),
    },
    body: raw ? body : body && JSON.stringify(body),
  });
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
};

// --- Pure parts (check.mjs tests these).

// The form puts the listing in the issue body as a ```json block. Only known fields are read.
export function parseSubmission(body) {
  const m = /```json\s*([\s\S]*?)```/.exec(body ?? "");
  if (!m) throw new Error("The issue has no listing JSON. Please use the form at https://t3swap.vercel.app/submit/.");
  let raw;
  try { raw = JSON.parse(m[1]); } catch { throw new Error("The listing JSON in the issue could not be read."); }
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const repo = text(raw.install?.repo ?? raw.repo).replace(/\.git$|\/$/g, "");
  const parts = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)$/.exec(repo);
  if (!parts) throw new Error("The repository must be a GitHub URL like https://github.com/you/t3code.");
  const branch = text(raw.install?.branch ?? raw.branch);
  if (!/^[\w.\/-]{1,100}$/.test(branch)) throw new Error("The branch name has characters a branch cannot have.");
  const kind = text(raw.kind);
  if (!/^(frontend|component)$/.test(kind)) throw new Error('The kind must be "frontend" or "component".');
  return { title: text(raw.title), summary: text(raw.summary), kind, repo, owner: parts[1], name: parts[2], branch };
}

export const slugify = (title) => title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "") || "listing";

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

export const imageType = (b) =>
  b.length > 12 && b.length <= MAX_IMAGE &&
  (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? "png"
    : b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpg"
    : b.subarray(0, 4).toString() === "GIF8" ? "gif"
    : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "webp"
    : null);

async function download(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  const type = imageType(bytes);
  return type ? { bytes, type } : null;
}

// --- Check one submission.

export async function check(repo, issue) {
  const s = parseSubmission(issue.body);
  const submitter = issue.user.login;
  if (s.owner.toLowerCase() !== submitter.toLowerCase()) {
    throw new Error(`Only the owner of ${s.owner}/${s.name} can submit it automatically. If you found someone else's work, ask them to submit it, or mention @${repo.split("/")[0]}.`);
  }
  const user = await gh(`users/${submitter}`);
  if (Date.now() - Date.parse(user.created_at) < 7 * 864e5) throw new Error("Your GitHub account must be at least 7 days old.");

  const branch = await gh(`repos/${s.owner}/${s.name}/branches/${encodeURIComponent(s.branch)}`);
  if (!branch) throw new Error(`The branch ${s.branch} was not found in ${s.owner}/${s.name}, or the repository is private.`);
  const sha = branch.commit.sha;
  // The comparison only works inside T3 Code's fork network, which is what a custom frontend branch is.
  const cmp = await gh(`repos/${UPSTREAM}/compare/main...${s.owner}:${s.name}:${sha}`);
  if (!cmp) throw new Error(`${s.owner}/${s.name} must be a fork of ${UPSTREAM}, with your change on that branch.`);
  if (cmp.ahead_by < 1) throw new Error("That branch has no commits on top of T3 Code.");
  if (cmp.ahead_by > 250 || cmp.files.length >= 300) throw new Error("That branch changes too much to check automatically (over 250 commits or 300 files).");
  const files = cmp.files.map((f) => f.filename);
  const server = files.filter((f) => /^apps\/(server|desktop)\//.test(f));
  if (server.length) throw new Error(`A custom frontend cannot change T3 Code's server or desktop app, and this branch does: ${server.slice(0, 5).join(", ")}.`);
  const headDate = branch.commit.commit.committer.date.slice(0, 10);
  if (headDate < CUSTOM_FRONTEND_SHIPPED) throw new Error(`The branch was last changed on ${headDate}, before T3 Code added Use Custom Frontend (${CUSTOM_FRONTEND_SHIPPED}).`);

  const base = cmp.merge_base_commit;
  const outside = files.filter((f) => !f.startsWith("apps/web/"));
  const license = (await gh(`repos/${s.owner}/${s.name}`))?.license?.spdx_id;
  const slug = await freeSlug(repo, slugify(s.title));
  const listing = {
    slug,
    title: s.title,
    author: s.owner,
    kind: s.kind,
    summary: s.summary,
    features: [],
    install: { type: "branch", repo: `https://github.com/${s.owner}/${s.name}`, branch: s.branch, commits: cmp.ahead_by, commit: sha, range: `${base.sha}..${sha}` },
    baseVersion: `upstream main (${base.commit.committer.date.slice(0, 10)})`,
    lastUpdated: headDate,
    license: license && license !== "NOASSERTION" ? license : "Not stated",
    files: files.length,
    webOnly: outside.length === 0,
    needsServer: false,
    links: [
      { label: "Branch on GitHub", url: `https://github.com/${s.owner}/${s.name}/tree/${s.branch}` },
      { label: "Submission", url: issue.html_url },
    ],
    verified: `Added automatically on ${new Date().toISOString().slice(0, 10)} from @${submitter}'s submission, not reviewed by a person. Checked against GitHub: ${cmp.ahead_by} commit${cmp.ahead_by === 1 ? "" : "s"} on top of upstream, pinned to commit ${sha.slice(0, 10)}. ${outside.length ? `Outside apps/web it also changes ${outside.slice(0, 8).join(", ")}${outside.length > 8 ? ` and ${outside.length - 8} more` : ""}.` : "All changes are in apps/web."} No server or desktop changes.`,
  };
  checkSubmittedText(listing);
  checkListing(listing, process.cwd());

  // The main image, read at the reviewed commit. A fork inherits T3 Code's own README, so its images only count
  // when the author changed the README. Otherwise use an image file the author added (a screenshot in docs/, say).
  const candidates = [];
  const readme = await gh(`repos/${s.owner}/${s.name}/readme?ref=${sha}`);
  if (readme && files.includes(readme.path)) {
    for (const { src, alt } of readmeImages(Buffer.from(readme.content, "base64").toString("utf8"))) {
      const url = imageUrl(src, { owner: s.owner, name: s.name, sha, readmePath: readme.path });
      // An image file in the repo counts only if the author added or changed it (not T3 Code's own logo).
      const inRepo = url?.startsWith(`https://raw.githubusercontent.com/${s.owner}/${s.name}/${sha}/`) && url.slice(url.indexOf(sha) + 41);
      if (url && (!inRepo || files.includes(decodeURIComponent(inRepo)))) candidates.push({ url, alt, credit: `From the README of ${s.owner}/${s.name}` });
    }
  }
  for (const f of cmp.files) {
    if (f.status === "added" && /\.(png|jpe?g|gif|webp)$/i.test(f.filename) && !f.filename.startsWith("apps/")) {
      candidates.push({ url: `https://raw.githubusercontent.com/${s.owner}/${s.name}/${sha}/${f.filename}`, alt: "", credit: `From ${s.owner}/${s.name}` });
    }
  }
  for (const c of candidates.filter((c) => c.url).slice(0, 6)) {
    const image = await download(c.url).catch(() => null);
    if (!image) continue;
    listing.shot = { src: `/shots/${slug}.${image.type}`, alt: (c.alt || `${s.title}, screenshot`).slice(0, 200), credit: c.credit, from: c.url };
    break;
  }
  checkListing(listing, process.cwd());
  return listing;
}

// A slug no hand-added or already submitted listing uses.
async function freeSlug(repo, wanted) {
  const used = new Set(JSON.parse(readFileSync("data/listings.json", "utf8")).map((l) => l.slug));
  for (const l of await listed(repo)) used.add(l.slug);
  let slug = wanted;
  for (let n = 2; used.has(slug); n++) slug = `${wanted}-${n}`;
  return slug;
}

// --- Publish: issues labelled "listed" → submissions.json and images in the "submissions" release.

async function listed(repo) {
  const out = [];
  for (let page = 1; ; page++) {
    const issues = await gh(`repos/${repo}/issues?labels=listed&state=all&per_page=100&page=${page}`);
    for (const issue of issues) {
      if (issue.pull_request || issue.labels.some((l) => l.name === "removed")) continue;
      const comments = await gh(`repos/${repo}/issues/${issue.number}/comments?per_page=100`);
      // Only the bot's own comment counts: anyone can comment on an issue, nobody else can write as the bot.
      const mine = comments.filter((c) => c.user.login === "github-actions[bot]" && c.body.startsWith(MARK)).at(-1);
      const json = mine && /```json\s*([\s\S]*?)```/.exec(mine.body)?.[1];
      if (json) out.push(JSON.parse(json));
    }
    if (issues.length < 100) return out;
  }
}

async function publish(repo) {
  const own = new Set(JSON.parse(readFileSync("data/listings.json", "utf8")).map((l) => l.slug));
  const listings = [];
  for (const l of await listed(repo)) {
    try {
      if (own.has(l.slug) || listings.some((x) => x.slug === l.slug)) throw new Error("slug already used");
      checkListing(l, process.cwd());
      listings.push(l);
    } catch (e) {
      console.warn(`left out ${l.slug}: ${e.message}`);
    }
  }
  let release = await gh(`repos/${repo}/releases/tags/${TAG}`);
  release ??= await gh(`repos/${repo}/releases`, {
    method: "POST",
    body: { tag_name: TAG, name: "Submissions (data for the site, not a release)", body: "Listings that passed the automatic checker, and their images. The site build downloads these. Do not edit by hand: label the submission issue instead.", make_latest: "false" },
  });
  const assets = new Map(release.assets.map((a) => [a.name, a]));
  const upload = async (name, bytes, type) => {
    if (assets.has(name)) await gh(`repos/${repo}/releases/assets/${assets.get(name).id}`, { method: "DELETE" });
    await gh(`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, { method: "POST", raw: type, body: bytes });
  };
  const keep = new Set(["submissions.json"]);
  for (const l of listings) {
    if (!l.shot) continue;
    const name = l.shot.src.slice("/shots/".length);
    keep.add(name);
    if (assets.has(name)) continue;
    const image = await download(l.shot.from).catch(() => null);
    if (image) await upload(name, image.bytes, `image/${image.type === "jpg" ? "jpeg" : image.type}`);
    else delete l.shot;
  }
  await upload("submissions.json", Buffer.from(JSON.stringify(listings, null, 2)), "application/json");
  for (const [name, a] of assets) if (!keep.has(name)) await gh(`repos/${repo}/releases/assets/${a.id}`, { method: "DELETE" });
  console.log(`published ${listings.length} submitted listing(s)`);
  // Rebuild the site. The hook URL is a secret: never print it.
  if (process.env.VERCEL_DEPLOY_HOOK) {
    const res = await fetch(process.env.VERCEL_DEPLOY_HOOK, { method: "POST" });
    console.log(`site rebuild requested: ${res.status}`);
  } else console.warn("VERCEL_DEPLOY_HOOK is not set: the site will update on its next deploy");
}

// --- Entry point. The issue comes from the event file, never from the command line or the shell.

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (process.env.GITHUB_EVENT_NAME === "issues" && event.action === "opened") {
    const issue = event.issue;
    const say = (body) => gh(`repos/${repo}/issues/${issue.number}/comments`, { method: "POST", body: { body } });
    const label = (name) => gh(`repos/${repo}/issues/${issue.number}/labels`, { method: "POST", body: { labels: [name] } });
    const close = (reason) => gh(`repos/${repo}/issues/${issue.number}`, { method: "PATCH", body: { state: "closed", state_reason: reason } });
    let listing;
    try {
      listing = await check(repo, issue);
    } catch (e) {
      await say(`Thanks for sharing! This one could not be added automatically:\n\n> ${e.message}\n\nFix it and open a new submission from https://t3swap.vercel.app/submit/.`);
      await label("rejected");
      await close("not_planned");
      return;
    }
    await say(`${MARK}\nIt passed the automatic checks and will be live in a few minutes at https://t3swap.vercel.app/f/${listing.slug}/.\n\nPinned to commit \`${listing.install.commit}\`. If you push changes later, open a new submission.\n\n<details><summary>Listing data</summary>\n\n\`\`\`json\n${JSON.stringify(listing, null, 2)}\n\`\`\`\n</details>`);
    await label("listed");
    await close("completed");
  }
  await publish(repo);
}

if (process.argv[1] === new URL(import.meta.url).pathname) await main();
