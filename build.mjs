// Builds the static site into dist/ from data/listings.json. No dependencies.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addedOn, checkListing, isPlainProse, TOPICS, topicsOf } from "./listing-rules.mjs";
import { installKey } from "./scripts/compat.mjs";
import { loadAccepted } from "./scripts/submissions.mjs";

const SITE = (process.env.SITE_URL ?? "https://t3swap.vercel.app").replace(/\/$/, "");
const SOURCE_REPO = "nihar5hah/t3swap";
const DOCS = "https://t3.codes/docs/custom-frontends";
const root = import.meta.dirname;
const out = join(root, "dist");
// Listings come from two places: data/listings.json (added by hand, in this repo) and submissions that passed the
// automatic checker (scripts/submissions.mjs). Those live in the nihar5hah/t3swap-submissions release, not here.
// LISTINGS lets check.mjs feed the build a file of its own; it also turns off the download.
const own = JSON.parse(readFileSync(process.env.LISTINGS ?? join(root, "data/listings.json"), "utf8"));
const submitted = process.env.LISTINGS || process.env.T3SWAP_OFFLINE ? { listings: [], images: [] } : await loadSubmissions(own);
// `gone`: the author's code left GitHub, so the prompt can't work (scripts/auto-update.mjs sets and clears it).
// `hidden`: taken down on request (scripts/queue.mjs).
const listings = [...own.filter((l) => !l.gone && !l.hidden), ...submitted.listings];
// Builds people showed off on X with no code to install. Their screenshot is the reference: the prompt asks an agent
// to rebuild something like it. SPOTTED lets check.mjs feed the build a hostile file.
const spotted = JSON.parse(readFileSync(process.env.SPOTTED ?? join(root, "data/spotted.json"), "utf8"));

// Downloads the listings that passed the submission checker (scripts/submissions.mjs). A listing that fails a rule
// is left out with a warning; if GitHub can't be reached, a local build goes on without them.
async function loadSubmissions(own) {
  let accepted;
  try {
    accepted = await loadAccepted({ withImages: true });
  } catch (e) {
    // On the live site, fail the build instead: Vercel then keeps the last good deploy, with every listing on it.
    if (process.env.VERCEL_ENV === "production") throw e;
    console.warn(`warning: could not load submissions (${e.message}); building without them`);
    return { listings: [], images: [] };
  }
  const taken = new Set(own.map((l) => l.slug));
  const result = { listings: [], images: [] };
  for (const { image, ...l } of accepted) {
    try {
      if (taken.has(l.slug)) throw new Error("slug already used");
      checkListing(l, root);
      if (l.shot) result.images.push({ name: l.shot.src.slice("/shots/".length), bytes: image });
      taken.add(l.slug);
      result.listings.push({ ...l, auto: true });
    } catch (e) {
      console.warn(`warning: left out submitted listing ${JSON.stringify(l.slug)}: ${e.message}`);
    }
  }
  return result;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const kindLabel = (k) => (k === "frontend" ? "Whole UI" : "Component");
// What a visitor should know before installing, in a few words. Nothing to say for a plain web-only listing.
const warnings = (l) => [...(l.needsServer ? ["Part of it needs server changes"] : []), ...(l.service ? ["Runs its own background service"] : [])];
const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
// How many files conflict when the listing's change is applied to the current stable T3 Code (scripts/compat.mjs), or
// null when that wasn't tried for exactly this pin. COMPAT lets check.mjs feed the build results of its own.
const compat = JSON.parse(readFileSync(process.env.COMPAT ?? join(root, "data/compat.json"), "utf8"));
if (!/^\d+\.\d+\.\d+$/.test(compat.version)) throw new Error("data/compat.json: version has an unexpected shape");
const conflicts = (l) => {
  const c = Object.hasOwn(compat.listings, l.slug) ? compat.listings[l.slug] : null;
  return c?.key === installKey(l) && Number.isInteger(c.files) ? c.files : null;
};
const fits = (n) => (n ? `${count(n, "file")} conflict${n === 1 ? "s" : ""} on ${compat.version}` : `applies cleanly to ${compat.version}`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
// The same for people: what it means for the install.
const toMerge = (n) => (n ? `${count(n, "file")} to merge on ${compat.version}` : cap(fits(0)));
const fitTag = (l) => (conflicts(l) === null ? `<span>Not tried on ${compat.version}</span>` : `<span${conflicts(l) ? "" : ' class="ok"'}>${toMerge(conflicts(l))}</span>`);
// The same for agents. A trial apply says nothing about whether it builds or works.
const fitLine = (l) => (conflicts(l) === null ? "" : `\nOn T3 Code ${compat.version}: ${conflicts(l) ? `${count(conflicts(l), "file")} conflict${conflicts(l) === 1 ? "s" : ""}, so expect to merge ${conflicts(l) === 1 ? "it" : "them"} by hand` : "applies cleanly"} (a script tried applying it, without building it).`);
// Nobody read these before they went live: the form's checker or the auto-updater put them there.
const unread = (l) => l.auto || l.autoUpdated;
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const agentLink = (l) => `${SITE}/f/${l.slug}.md`;
const spotLink = (s) => `${SITE}/s/${s.handle.toLowerCase()}.md`;

// T3 Code dropped the per-package typecheck task in 0.1.16.
const CHECK = "vp run check apps/web from the repo root (on a T3 Code older than 0.1.16: vp run typecheck in apps/web)";
const CHECK_NOTE = "Only type errors need fixing, not lint or formatting.";
const AFTER = `To go back: View → Restore Bundled Frontend. After T3 Code updates, follow "Keep your fork up to date" in ${DOCS}, or rerun the author's installer if this listing has one.`;

// What an agent is told for a spotted build: there is no code, so it rebuilds what the screenshot shows.
const spotPrompt = (s) => `Build something like "${s.title}" by @${s.handle} in my T3 Code custom frontend. There is no code to copy: work from their screenshot.
What it shows: ${s.caption}
Screenshot: ${SITE}${s.image}
Their post on X: ${s.url}

1. Work in my checkout of github.com/pingdotgg/t3code (clone it if I don't have one), on a new branch from the release tag that matches my installed T3 Code (About T3 Code shows the version; the tag is v<version>).
2. Download the screenshot and study it closely: layout, spacing, colors, type and what each part does.
   curl -fsSL ${SITE}${s.image} -o reference.jpg
3. Rebuild what you see in apps/web only, reusing T3 Code's own components and styles where they fit. Do not change apps/server or apps/desktop. If part of it needs the server or another service, build only the web part and tell me what is missing.
4. Show me a plan before you write a lot of code, and ask me about anything the screenshot does not make clear.
5. Run vp i, then ${CHECK}. ${CHECK_NOTE} Build with vp build in apps/web, then tell me to open View → Use Custom Frontend… and pick apps/web/dist.
6. The design is @${s.handle}'s. If I share what you build, it should credit them: ${s.url}`;

// --- What an agent is told to do. The same text goes in the copy box and the .md page.
function applySteps(l) {
  const i = l.install;
  // Listings that are not a branch or a patch carry their own steps.
  if (i.type === "repo") {
    const lines = [
      `Before running anything, read the code: building it runs the author's code as me, and loading it gives it my T3 Code permissions. Tell me if anything reaches outside the web UI.`,
      ...i.steps,
      ...(l.notes?.length ? [`Listing notes: ${l.notes.join(" ")}`] : []),
      AFTER,
    ];
    let n = 0;
    // Indented lines are commands under the step before them.
    return lines.map((s) => (s.startsWith("   ") ? s : `${++n}. ${s}`)).join("\n");
  }
  const get =
    i.type === "patch"
      ? [
          `Download the patch and apply it on your branch:`,
          `   curl -fsSL ${SITE}/patches/${i.patch} | git apply --3way`,
        ]
      : [
          `Fetch the commit T3 Swap ${unread(l) ? "pinned (checked by a script, not reviewed by a person; not the branch, which its author can still change)" : "reviewed (not the branch, which its author can still change)"} and cherry-pick its commits oldest first, skipping merge commits. If the fetch fails, stop and tell me:`,
          `   git fetch ${i.repo}.git ${i.commit}`,
          `   git log --stat --no-merges ${i.range}   (read these ${i.commits} commits first)`,
          `   git cherry-pick --keep-redundant-commits $(git rev-list --reverse --no-merges ${i.range})`,
        ];
  const tests = l.tests?.length ? ` and its tests (${l.tests.join(", ")})` : "";
  return [
    `1. Work in my checkout of github.com/pingdotgg/t3code (clone it if I don't have one), on a new branch from the release tag that matches my installed T3 Code (About T3 Code shows the version; the tag is v<version>).`,
    `2. ${get[0]}`,
    ...get.slice(1),
    `3. This was built on ${l.baseVersion}. If anything conflicts on a newer T3 Code, keep the intent of both sides and tell me what you changed.${l.notes?.length ? " Listing notes: " + l.notes.join(" ") : ""}`,
    `4. Read the diff before building: building runs the author's code as me, and loading it gives it my T3 Code permissions. Tell me if anything reaches outside the web UI, and do not keep changes to AGENTS.md, CLAUDE.md, .agents/ or .github/ unless I say so.`,
    `5. Run vp i, then ${CHECK}${tests}. ${CHECK_NOTE}`,
    `6. Build with vp build in apps/web. Then tell me to open View → Use Custom Frontend… and pick apps/web/dist.`,
    `7. ${AFTER}`,
  ].join("\n");
}
const agentPrompt = (l) =>
  `Add the T3 Swap listing "${l.title}" by @${l.author} to my T3 Code custom frontend.\nFull details: ${agentLink(l)}\nBuilt on: ${l.baseVersion}${fitLine(l)}${autoLine(l)}\n\n${applySteps(l)}`;
// Auto-update marks (scripts/auto-update.mjs). The script moves pins; it never reviews them.
const autoLine = (l) => (l.autoUpdated ? `\nAuto-updated on ${l.autoUpdated} by T3 Swap's automatic check, not reviewed by a person.${l.staleText ? " The description was written for an earlier commit." : ""}` : "");
const newerLine = (l) => (l.newer ? `\nNewer version available, not reviewed: ${l.install.repo}/commit/${l.newer.commit}. These steps install the pinned commit.` : "");

function markdown(l) {
  const links = [
    ...(l.install.type === "patch" ? [`- Patch: ${SITE}/patches/${l.install.patch}`] : l.install.type === "branch" ? [`- Branch: ${l.install.repo}/tree/${l.install.branch}`, `- ${unread(l) ? "Pinned at commit (not reviewed by a person)" : "Reviewed at commit"}: ${l.install.commit}`] : []),
    ...(l.links ?? []).map((x) => `- ${x.label}: ${x.url}`),
  ];
  return `# ${l.title}

By @${l.author} · ${kindLabel(l.kind)} · ${l.webOnly ? "web UI only" : "web UI and shared client code"}${l.needsServer ? " · needs server changes a custom frontend cannot make" : " · runs with the stock T3 Code server"}${l.service ? " · also runs its own background service on this computer" : ""}
Built on: ${l.baseVersion}${l.testedOn ? ` · tested on ${l.testedOn}` : ""} · updated ${l.lastUpdated} · ${l.license}${fitLine(l)}${autoLine(l)}${newerLine(l)}

${l.summary}
${l.features.length ? `\n## What changes\n${l.features.map((f) => `- ${f}`).join("\n")}\n` : ""}
## Apply it (instructions for a coding agent)
${applySteps(l)}

## Source
${links.join("\n")}
${l.notes?.length ? `\n## Notes\n${l.notes.map((n) => `- ${n}`).join("\n")}\n` : ""}${l.verified ? `\n## Checked\n${l.verified}\n` : ""}
---
From T3 Swap (${SITE}), a community shelf of T3 Code custom frontends. Not affiliated with T3 Tools. About custom frontends: ${DOCS}
`;
}

// --- Previews: a real screenshot of the listing installed, or an honest empty state.
// The preview carries a view-transition name, so a card's preview grows into the detail page's.
function preview(l, large = false) {
  const vt = `style="view-transition-name: p-${l.slug}"`;
  if (!l.shot) {
    return `<div class="pv pv-none" ${vt}><b data-dm${large ? " data-dm-large" : ""} aria-hidden="true"></b><span>No screenshot yet</span></div>`;
  }
  const img = `<img src="${esc(l.shot.src)}" alt="${esc(l.shot.alt)}" loading="${large ? "eager" : "lazy"}" decoding="async">`;
  return `<div class="pv${l.shot.small ? " pv-small" : ""}" ${vt}>${img}</div>${large ? `<p class="shot-credit">${l.shot.credit ? `${esc(l.shot.credit)} · ` : ""}<a href="${esc(l.shot.src)}">Open full size</a></p>` : ""}`;
}

// --- Page chrome. Icons are Phosphor (regular), copied as files into data/icons.
const icon = (name, size = 16) =>
  readFileSync(join(root, "data/icons", `${name}.svg`), "utf8")
    .trim()
    .replace("<svg ", `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false" `);
const icons = { copy: icon("copy", 15), check: icon("check", 16), arrow: icon("arrow-up-right", 13), search: icon("magnifying-glass", 18), sort: icon("sort-ascending", 20), github: icon("github-logo", 17) };
// An arrow that points up-right at rest and turns flat on hover (see .turn in the CSS).
const go = icon("arrow-right", 14).replace("<svg ", '<svg class="turn" ');
// A copy button: the icon swaps to a check and the label rolls up to "Copied" (app.js adds .done).
const copyBtn = (cls, attr, label) =>
  `<button class="btn ${cls} copy" type="button" ${attr}><span class="copy-ico">${icons.copy}${icons.check}</span><span class="roll"><span>${label}</span><span aria-hidden="true">Copied</span></span></button>`;
// The agents T3 Code runs, with the logos T3 Code itself ships (copied into public/agents).
const AGENTS = [
  ["claude.svg", "Claude"], ["codex.svg", "Codex"], ["opencode.svg", "OpenCode"],
  ["antigravity.png", "Antigravity"], ["pi.svg", "Pi"], ["cursor.svg", "Cursor"],
];
const avatar = (author, size) =>
  `<img class="avatar" src="https://github.com/${esc(author)}.png?size=${size * 2}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
// `shot` is a listing's own screenshot, for its link preview. Very small ones would look broken there.
const page = ({ title, description, path, body, shot }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="T3 Swap">
<meta property="og:url" content="${SITE}${path}">
${shot ? `<meta property="og:image" content="${SITE}${esc(shot.src)}">
<meta property="og:image:alt" content="${esc(shot.alt)}">` : `<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="T3 Swap: frontends people actually swapped in. Custom frontends for T3 Code.">`}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}${shot ? esc(shot.src) : "/og.png"}">
<meta name="theme-color" content="#0b0a17">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="text/plain" href="/llms.txt" title="T3 Swap for agents">
<link rel="preload" href="/fonts/mona-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/geist-pixel-square.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="bar"><div class="wrap bar-in">
  <a class="brand" href="/">T3 Swap</a>
  <nav class="island" aria-label="Main"><span class="island-pill" aria-hidden="true"></span><a href="/#shelf">Browse<span class="count">${listings.length}</span></a><a href="/#spotted">Spotted</a><a href="/#how">How it works</a><a href="/#agents">For agents</a></nav>
  <div class="bar-end"><a class="icon-btn" href="https://github.com/${SOURCE_REPO}" aria-label="T3 Swap on GitHub">${icons.github}</a><a class="btn btn-w btn-sm" href="/submit/">Share a frontend${go}</a></div>
</div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap foot-in">
  <p><b>T3 Swap</b> is a community shelf of T3 Code custom frontends. Not affiliated with T3 Tools.</p>
  <div class="foot-links"><a href="${DOCS}">Custom frontend docs ${icons.arrow}</a><a href="/llms.txt">llms.txt</a><a href="https://github.com/${SOURCE_REPO}">Source ${icons.arrow}</a></div>
</div></footer>
<span class="sr" role="status" data-copy-status></span>
<script src="/app.js" defer></script>
${process.env.VERCEL_ENV === "production" ? '<script src="/_vercel/insights/script.js" defer></script>' : ""}
</body>
</html>
`;

// A date an app.js pass turns into "3 days ago".
const ago = (date) => `<time datetime="${esc(date)}" data-ago>${esc(day(date))}</time>`;
const card = (l) => `<article class="card" style="view-transition-name: c-${l.slug}" data-topics="${topicsOf(l).join(" ")}" data-added="${addedOn(l)}" data-updated="${l.lastUpdated}" data-conflicts="${conflicts(l) ?? ""}" data-text="${esc([l.title, l.author, l.summary, ...l.features, ...topicsOf(l).map((t) => TOPICS[t].label)].join(" ").toLowerCase())}">
  <a class="card-link" href="/f/${l.slug}/" aria-label="${esc(l.title)}"></a>
  ${preview(l)}
  <div class="card-body">
    <h3>${esc(l.title)}</h3>
    <div class="by">${avatar(l.author, 20)}<span>@${esc(l.author)}</span><span class="dot" aria-hidden="true">·</span><span>updated ${ago(l.lastUpdated)}</span></div>
    <p>${esc(l.summary)}</p>
    <div class="row">
      ${copyBtn("btn-p btn-sm", `data-copy="prompt-${l.slug}" aria-label="Copy prompt for ${esc(l.title)}"`, "Copy prompt")}
      <div class="facts-line">${fitTag(l)}${warnings(l).map((w) => `<span class="warn">${w}</span>`).join("")}</div>
    </div>
    <template id="prompt-${l.slug}">${esc(agentPrompt(l))}</template>
  </div>
</article>`;
// Newest first; on the same day, the ones with a picture first.
const newest = (a, b) => addedOn(b).localeCompare(addedOn(a)) || Number(!!b.shot) - Number(!!a.shot) || b.lastUpdated.localeCompare(a.lastUpdated);
// Three more to look at: the ones that share the most topics, then the same kind, then the newest.
const related = (l) => {
  const close = (x) => 2 * topicsOf(x).filter((t) => topicsOf(l).includes(t)).length + (x.kind === l.kind ? 1 : 0);
  return listings.filter((x) => x !== l).sort((a, b) => close(b) - close(a) || newest(a, b)).slice(0, 3);
};

// A spotted build: the author's screenshot, credited; the card opens their post, and the prompt rebuilds it.
const spotCard = (s) => `<article class="card spot" data-text="${esc([s.title, s.handle, s.caption].join(" ").toLowerCase())}">
  <a class="card-link" href="${esc(s.url)}" rel="noopener noreferrer" aria-label="${esc(`${s.title} by @${s.handle}, post on X`)}"></a>
  <div class="pv pv-spot"><img src="${esc(s.image)}" alt="${esc(`Screenshot of ${s.title} by @${s.handle}`)}" loading="lazy" decoding="async"></div>
  <div class="card-body">
    <h3>${esc(s.title)}</h3>
    <div class="by"><img class="avatar" src="${esc(s.avatar)}" width="20" height="20" alt="" loading="lazy" decoding="async"><span>@${esc(s.handle)}</span><span class="dot" aria-hidden="true">·</span><time datetime="${esc(s.date)}">${esc(day(s.date))}</time></div>
    <p>${esc(s.caption)}</p>
    <div class="row">
      ${copyBtn("btn-p btn-sm", `data-copy="spot-${esc(s.handle)}" aria-label="Copy prompt to rebuild ${esc(s.title)}"`, "Copy prompt")}
      <a class="btn btn-o btn-sm" href="${esc(s.url)}" rel="noopener noreferrer">Post${icons.arrow}</a>${s.writeup ? `
      <a class="btn btn-o btn-sm" href="${esc(s.writeup)}" rel="noopener noreferrer">Write-up${icons.arrow}</a>` : ""}
    </div>
    <template id="spot-${esc(s.handle)}">${esc(spotPrompt(s))}</template>
  </div>
</article>`;

const spotMarkdown = (s) => `# ${s.title} (spotted, no code)

By @${s.handle} on X, ${s.date}. Post: ${s.url}
There is no code to install. The screenshot is the reference: rebuild something like it.

## Rebuild it (instructions for a coding agent)
${spotPrompt(s)}

---
From T3 Swap (${SITE}). The design and screenshot belong to @${s.handle}. Not affiliated with T3 Tools. About custom frontends: ${DOCS}
`;

// --- Pages.
function home() {
  const authors = new Set(listings.map((l) => l.author)).size;
  const body = `
<section class="hero">
  <canvas class="nebula" aria-hidden="true"></canvas>
  ${AGENTS.map(([file, name], n) => `<span class="agent a${n + 1}"><img src="/agents/${file}" alt="${name}" width="30" height="30"></span>`).join("\n  ")}
  <div class="wrap hero-in">
    <h1 aria-label="Frontends people actually swapped in."><span class="rise" style="--i:0" aria-hidden="true">Frontends people</span> <span class="rise" style="--i:1" aria-hidden="true">actually <span class="pix" data-scramble>swapped in.</span></span></h1>
    <p class="lead rise" style="--i:2">Change how the T3 Code desktop app looks and works. Find one you like, copy its prompt, and your agent builds it for you.</p>
  </div>
</section>

<section class="shelf" id="shelf"><div class="wrap">
  <h2 class="sr">The shelf</h2>
  <div class="filters rise" style="--i:3" data-filters>
    <div class="find">
      <label class="search">${icons.search}<span class="sr">Search frontends and components</span><input type="search" placeholder="Search: usage, sidebar, vim, an author" autocomplete="off" spellcheck="false" data-search><kbd aria-hidden="true">/</kbd></label>
      <label class="sort">${icons.sort}<span class="sr">Sort by</span><select data-sort><option value="new">Newest first</option><option value="updated">Recently updated</option><option value="easy">Easiest to install</option></select></label>
    </div>
    <div class="chips" role="group" aria-label="What do you want to change?">
      <button type="button" class="chip on" data-topic="" aria-pressed="true">All <i>${listings.length}</i></button>
      <button type="button" class="chip" data-topic="new" aria-pressed="false" hidden>New <i></i></button>
${Object.entries(TOPICS).map(([id, t]) => [id, t.label, listings.filter((l) => topicsOf(l).includes(id)).length]).filter(([, , n]) => n).sort((a, b) => b[2] - a[2]).map(([id, label, n]) => `      <button type="button" class="chip" data-topic="${id}" aria-pressed="false">${label} <i>${n}</i></button>`).join("\n")}
    </div>
  </div>
  <p class="found" role="status" data-found>${count(listings.length, "listing")} from ${count(authors, "author")}</p>
  <div class="grid" data-grid>${listings.toSorted(newest).map(card).join("")}</div>
  <div class="all"><button class="btn btn-o" type="button" data-all hidden>Show all ${listings.length}</button></div>
  <div class="empty" data-empty hidden><b data-dm-lens aria-hidden="true"></b><p>Try a shorter word, or start over.</p><div class="cta"><button class="btn btn-p btn-sm" type="button" data-everywhere hidden></button><button class="btn btn-o btn-sm" type="button" data-clear>Clear the search</button><a class="btn btn-o btn-sm" href="/submit/">Share a frontend</a></div></div>
</div></section>

<div class="wrap"><div class="rail" aria-hidden="true"><b></b></div></div>

<section class="band" id="spotted"><div class="wrap">
  <h2 class="rv">Spotted in the wild.</h2>
  <p class="sub rv">${count(spotted.length, "build")} people showed off on X, with no code to install. Copy a prompt and your agent rebuilds it from the screenshot. If one is yours, <a href="/submit/">share the code</a> and it joins the shelf.</p>
  <div class="grid grid-spot" data-spot>${spotted.map(spotCard).join("")}</div>
  <div class="all"><button class="btn btn-o" type="button" data-spot-all hidden>Show all ${spotted.length}</button></div>
  <p class="note">Designs and screenshots belong to their authors and are shown with credit and a link to the original post. Want yours taken down? <a href="https://github.com/${SOURCE_REPO}/issues">Open an issue</a>.</p>
</div></section>

<div class="wrap"><div class="rail" aria-hidden="true"><b></b></div></div>

<section class="band" id="how"><div class="wrap split">
  <div>
    <h2 class="rv">Install one in three steps.</h2>
    <p class="sub rv">T3 Code's desktop app can load your own build of its web UI. Each listing is a change to that UI, packaged so an agent can apply it.</p>
    <ol class="checks steps rv">
      <li><i class="pix" aria-hidden="true">01</i><span><b>Copy the prompt.</b> Paste it to an agent in T3 Code. No copy of T3 Code's source yet? The prompt tells your agent to fetch it.</span></li>
      <li><i class="pix" aria-hidden="true">02</i><span><b>Let the agent apply it.</b> It patches a branch on your version, sorts out conflicts, checks the types and builds. Most listings were made on an older T3 Code, so expect a few. Listings marked "Applies cleanly" had none when a script tried them on ${compat.version}.</span></li>
      <li><i class="pix" aria-hidden="true">03</i><span><b>Swap it in.</b> In T3 Code, choose View, then Use Custom Frontend, and pick apps/web/dist.</span></li>
    </ol>
    <p class="note">Building a listing runs its author's code as you, and loading it gives it your T3 Code permissions. Read the diff before you build it. <a href="${DOCS}">Official guide ${icons.arrow}</a></p>
  </div>
  <pre class="code rv" aria-label="The commands an agent runs"><span class="d">$</span> git switch -c t3swap v&lt;your version&gt;
<span class="d">$</span> curl -fsSL ${SITE}/patches/recent-models.patch | git apply --3way
<span class="d">$</span> vp i &amp;&amp; cd apps/web &amp;&amp; vp build</pre>
</div></section>

<div class="wrap"><div class="rail" aria-hidden="true"><b></b></div></div>

<section class="band" id="agents"><div class="wrap narrow">
  <h2 class="rv">Made for agents to read.</h2>
  <p class="sub rv">Each listing has a plain Markdown page with the full steps, and <a href="/llms.txt">llms.txt</a> lists them all. Hand your agent one link.</p>
  <div class="prompt-box rv">
    <div class="prompt-head"><span>Paste into your agent</span>${copyBtn("btn-o btn-sm", 'data-copy="agent-example"', "Copy")}</div>
    <pre id="agent-example">Read ${SITE}/llms.txt, pick the listing that adds recent models to the picker, and apply it to my T3 Code checkout following its instructions.</pre>
  </div>
</div></section>

<div class="wrap"><div class="rail" aria-hidden="true"><b></b></div></div>

<section class="band end"><div class="wrap center">
  <h2 class="rv">Made something for your T3 Code?</h2>
  <p class="sub rv">A branch, a patch or a single component. Share it and the next person's agent can pick it up.</p>
  <div class="cta rv"><a class="btn btn-p" href="/submit/">Share a frontend${go}</a></div>
</div></section>`;
  return page({
    title: "T3 Swap: custom frontends for T3 Code",
    description: "A community shelf of T3 Code custom frontends and UI components. Copy a prompt or hand your agent the link.",
    path: "/",
    body,
  });
}

function detail(l) {
  const i = l.install;
  const diy =
    i.type === "repo"
      ? `# Follow the steps in the prompt, starting from\n${esc(i.repo)}`
      : i.type === "patch"
      ? `git switch -c ${l.slug} v&lt;your version&gt;\ncurl -fsSL ${SITE}/patches/${i.patch} | git apply --3way\nvp i &amp;&amp; cd apps/web &amp;&amp; vp build`
      : `git switch -c ${l.slug} v&lt;your version&gt;\ngit fetch ${esc(i.repo)}.git ${i.commit}\ngit log --stat --no-merges ${i.range}\ngit cherry-pick --keep-redundant-commits $(git rev-list --reverse --no-merges ${i.range})\nvp i &amp;&amp; cd apps/web &amp;&amp; vp build`;
  const sources = [
    ...(i.type === "patch" ? [{ label: "Patch file", url: `/patches/${i.patch}` }] : []),
    ...(l.links ?? []),
    { label: "Markdown for agents", url: `/f/${l.slug}.md` },
  ];
  const n = conflicts(l);
  // What the trial means for the person, in one line.
  const fit =
    n === null ? `<p class="verdict"><b>Built on ${esc(l.baseVersion)}.</b> Not tried on ${compat.version} by our script.</p>`
    : n ? `<p class="verdict"><b>${toMerge(n)}.</b> Both T3 Code and the author changed ${n === 1 ? "it" : "them"}. Your agent sorts that out, so expect a ${n > 9 ? "long" : "slightly longer"} run.</p>`
    : `<p class="verdict ok"><b>${cap(fits(0))}.</b> No conflicts when our script tried it.</p>`;
  const body = `
<section class="band first"><div class="wrap">
  <a class="back" href="/#shelf" data-back>← All frontends</a>
  <div class="detail">
    <div class="detail-head">
      <h1 class="h-detail">${esc(l.title)}</h1>
      <p class="by-lg">${avatar(l.author, 28)}<span>by <a href="https://github.com/${esc(l.author)}">@${esc(l.author)}</a> · updated ${ago(l.lastUpdated)}</span></p>
      <p class="lead left">${esc(l.summary)}</p>
      <div class="tags">${topicsOf(l).map((t) => `<a href="/?topic=${t}#shelf">${TOPICS[t].label}</a>`).join("")}<span>${kindLabel(l.kind)}</span></div>
    </div>
    <aside class="detail-side">
      <div class="get">
        ${fit}${unread(l) ? `
        <p class="verdict"><b>No person has reviewed this version.</b>${l.staleText ? " The description was written for an earlier one." : ""}</p>` : ""}
        ${warnings(l).map((w) => `<p class="verdict warn"><b>${w}.</b> ${l.needsServer && w.includes("server") ? "A custom frontend can't make those, so only the web part will work." : "It runs on your computer, outside T3 Code. Read its code before you install it."}</p>`).join("")}
        <p class="verdict on-phone">You install this on your computer, in the T3 Code desktop app. <button class="as-link" type="button" data-share hidden>Send this page there</button></p>
        ${copyBtn("btn-p btn-lg", 'data-copy="prompt"', "Copy the prompt")}
        <ol class="next">
          <li>Paste it to an agent in T3 Code.</li>
          <li>It reads the code, applies it to your copy of T3 Code and builds it.</li>
          <li>Choose <b>View → Use Custom Frontend…</b> and pick the folder it names.</li>
        </ol>
        <p class="note">Building runs the author's code as you. The prompt has your agent read it first. To go back: View → Restore Bundled Frontend.</p>
        <details><summary>Read the prompt</summary><pre class="prompt" id="prompt">${esc(agentPrompt(l))}</pre></details>
        <details><summary>Give your agent a link instead</summary><div class="link-row"><code class="link">${esc(agentLink(l))}</code>${copyBtn("btn-o btn-sm", `data-copy-text="${esc(agentLink(l))}" aria-label="Copy the link for agents"`, "Copy")}</div></details>
        <details><summary>Do it by hand</summary><pre class="prompt">${diy}</pre></details>
      </div>
    </aside>
    <div class="pv-lg">${preview(l, true)}</div>
    <div class="detail-main">
      ${l.features.length ? `<h2 class="h3">What changes</h2>
      <ul class="checks">${l.features.map((f) => `<li>${icons.check}<span>${esc(f)}</span></li>`).join("")}</ul>` : ""}
      ${l.notes?.length ? `<h2 class="h3">Good to know</h2><ul class="notes">${l.notes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      <h2 class="h3">Where it comes from</h2>${l.autoUpdated ? `
      <p class="note">Auto-updated on ${esc(l.autoUpdated)} to the author's newer commit by an automatic check. Not reviewed by a person.${l.staleText ? " The description was written for an earlier commit." : ""}</p>` : ""}${l.newer ? `
      <p class="note warn-note">Newer version available, not reviewed: <a href="${esc(i.repo)}/commit/${l.newer.commit}">${l.newer.commit.slice(0, 10)}</a>. It didn't pass the automatic check, so the prompt still installs the pinned commit.</p>` : ""}
      <dl class="facts">
        <div><dt>Built on</dt><dd>${esc(l.baseVersion)}</dd></div>${n === null ? "" : `
        <div><dt>On ${compat.version}</dt><dd>${n ? `${count(n, "file")} conflict${n === 1 ? "s" : ""}.` : "The change applies cleanly."} A script tried applying it on ${day(compat.listings[l.slug].on)}, without building it.</dd></div>`}
        ${i.commit ? `<div><dt>${unread(l) ? "Pinned at" : "Reviewed at"}</dt><dd><a href="${esc(i.repo)}/commit/${i.commit}">${i.commit.slice(0, 10)}</a>. The prompt fetches this exact commit.</dd></div>` : ""}
        ${l.testedOn ? `<div><dt>Tested on</dt><dd>${esc(l.testedOn)}</dd></div>` : ""}
        <div><dt>Touches</dt><dd>${esc([l.webOnly ? "The web UI only" : "The web UI and shared client code", i.commits && count(i.commits, "commit"), l.files && count(l.files, "file")].filter(Boolean).join(" · "))}</dd></div>
        <div><dt>License</dt><dd>${esc(l.license)}</dd></div>
        ${l.tests?.length ? `<div><dt>Tests</dt><dd>${l.tests.map(esc).join("<br>")}</dd></div>` : ""}
        ${l.verified ? `<div><dt>Checked</dt><dd>${esc(l.verified)}</dd></div>` : ""}
      </dl>
      <div class="sources">${sources.map((s) => `<a href="${esc(s.url)}">${esc(s.label)} ${icons.arrow}</a>`).join("")}<a href="https://github.com/${SOURCE_REPO}/issues/new?title=${encodeURIComponent(`Problem with ${l.title}`)}">Report a problem ${icons.arrow}</a></div>
    </div>
  </div>
  <h2 class="h-more">More like this</h2>
  <div class="grid" data-more>${related(l).map(card).join("")}</div>
</div></section>`;
  return page({ title: `${l.title} · T3 Code frontend · T3 Swap`, description: l.summary, path: `/f/${l.slug}/`, body, shot: l.shot?.small ? null : l.shot });
}

function submit() {
  const body = `
<section class="band first"><div class="wrap narrow">
  <h1 class="h-detail">Share a frontend.</h1>
  <p class="lead left">Paste a link to your code. You see your card before anything goes live.</p>
  <form class="form" data-submit-form novalidate>
    <label>Your code on GitHub<input name="github" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="300" placeholder="github.com/you/t3code/tree/your-branch"></label>
    <label><span>Demo post or video <i>optional</i></span><input name="demo" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="300" placeholder="x.com/you/status/…"></label>
    <div class="cta left"><button class="btn btn-p" type="submit">Check it</button></div>
  </form>
  <noscript><p class="note warn-note">This form needs JavaScript. You can also <a href="https://github.com/${SOURCE_REPO}/issues/new?title=Share%20a%20frontend">open an issue</a> with your link.</p></noscript>
  <div class="result" data-form-status role="status" tabindex="-1"></div>
  <form class="draft" data-draft hidden novalidate>
    <h2 class="h3" tabindex="-1">Your card</h2>
    <div class="draft-in">
      <article class="card" aria-hidden="true"><div class="pv" data-draft-cover></div><div class="card-body"><h3 data-draft-title></h3><div class="by"><span data-draft-by></span></div><p data-draft-summary></p></div></article>
      <div class="form">
        <fieldset data-pick="title"><legend>Title</legend></fieldset>
        <fieldset data-pick="summary"><legend>What it does</legend></fieldset>
        <p class="note">These words come from your repo. For others, change its description or README and check again.</p>
      </div>
    </div>
    <p class="note" data-draft-facts></p>
    <div class="cta left"><button class="btn btn-p" type="submit">Put it on the shelf</button><button class="btn btn-o" type="button" data-draft-back>Use another link</button></div>
  </form>
  <section class="mine" data-mine hidden><h2 class="h3" tabindex="-1">Your submissions</h2><ul></ul></section>
  <h2 class="h3">What happens to your link</h2>
  <ul class="checks rules">
    <li>${icons.check}<span><b>Your changes stay in the web UI:</b> it goes on the shelf by itself, about a minute after you publish.</span></li>
    <li>${icons.check}<span><b>It also changes the server or desktop app,</b> or doesn't share T3 Code's history: an AI agent looks at it, usually within a couple of hours. The answer shows up on this page.</span></li>
    <li>${icons.check}<span><b>No code yet?</b> Paste just the demo post. It's a suggestion for <a href="/#spotted">Spotted</a>, picked by hand.</span></li>
  </ul>
  <details class="more-info"><summary>What it needs, and how to get a good card</summary>
    <ul class="notes"><li>A fork of T3 Code, or a copy that kept its history, on a public branch changed after 8 December 2026.</li><li>A GitHub account at least 7 days old. Up to 5 listings each.</li><li>The picture comes from your repo's social preview, else the first screenshot in your README, else an image you added.</li><li>Pushed something newer later? Send the same link again.</li></ul>
  </details>
</div></section>`;
  return page({ title: "Share a frontend · T3 Swap", description: "Share a T3 Code custom frontend or component on T3 Swap. Paste a GitHub link and see your card before it goes live.", path: "/submit/", body });
}

function llms() {
  return `# T3 Swap

> A community shelf of T3 Code custom frontends and UI components. Each listing changes T3 Code's web UI and can be loaded with View → Use Custom Frontend in the desktop app. Fetch a listing's Markdown link for step-by-step apply instructions written for coding agents.

How custom frontends work: ${DOCS}
Safety: building a listing runs its author's code as the user, and loading it gives it the user's T3 Code permissions. Read each diff before building it and tell the user if it reaches outside the web UI.

## Listings
${listings.map((l) => `- [${l.title}](${agentLink(l)}): ${kindLabel(l.kind)} by @${l.author}. ${l.summary} Built on ${l.baseVersion}.${conflicts(l) === null ? "" : ` In a trial, ${conflicts(l) ? fits(conflicts(l)) : `it ${fits(0)}`}.`}${l.needsServer ? " Part of it needs server changes a custom frontend cannot make." : ""}${l.service ? " Also runs its own background service." : ""}`).join("\n")}

## Spotted: no code, rebuild from a screenshot
Builds people showed off on X. There is nothing to install; each link has the screenshot and steps to rebuild something like it.
${spotted.map((s) => `- [${s.title}](${spotLink(s)}): by @${s.handle} on X. ${s.caption}`).join("\n")}
`;
}

const notFound = () =>
  page({
    title: "Not found · T3 Swap",
    description: "This page does not exist.",
    path: "/404",
    body: `<section class="band first"><div class="wrap center"><h1 class="h-detail">Nothing on this table.</h1><p class="sub">The page you wanted is not here. <a href="/#shelf">Back to the shelf</a>.</p></div></section>`,
  });

// --- Write everything.
// Spotted cards: their text goes into prompts, so it must be plain prose, every link must have a strict shape,
// the post must belong to the handle shown, and images must be local files.
const SPOT_KEYS = new Set(["handle", "title", "caption", "url", "date", "image", "avatar", "writeup"]);
const handles = new Set();
for (const s of spotted) {
  const fail = (why) => { throw new Error(`spotted ${JSON.stringify(s.handle)}: ${why}`); };
  if (!/^[A-Za-z0-9_]{1,15}$/.test(s.handle)) fail("handle has an unexpected shape");
  if (handles.has(s.handle.toLowerCase())) fail("duplicate handle");
  handles.add(s.handle.toLowerCase());
  for (const k of Object.keys(s)) if (!SPOT_KEYS.has(k)) fail(`unknown field ${k}`);
  if (!isPlainProse(s.title, 3, 60) || !isPlainProse(s.caption, 20, 200)) fail("title and caption must be short plain prose");
  if (!new RegExp(`^https://x\\.com/${s.handle}/status/\\d{1,20}$`).test(s.url)) fail("url must be this handle's post on x.com");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) fail("date must be YYYY-MM-DD");
  if (!/^\/spotted\/[\w-]+\.jpg$/.test(s.image) || !existsSync(join(root, "public", s.image))) fail("image must be a file in /spotted/");
  if (!/^\/spotted\/avatars\/[\w-]+\.jpg$/.test(s.avatar) || !existsSync(join(root, "public", s.avatar))) fail("avatar must be a file in /spotted/avatars/");
  if (s.writeup !== undefined && !/^https:\/\/[\w.-]+\.[a-z]{2,}(\/[\w.\/-]*)?$/.test(s.writeup)) fail("writeup must be a plain https URL");
}
const slugs = new Set();
for (const l of listings) {
  if (slugs.has(l.slug)) throw new Error(`listing ${JSON.stringify(l.slug)}: duplicate slug`);
  slugs.add(l.slug);
  checkListing(l, root);
}
for (const l of own) if (l.shot && !existsSync(join(root, "public", l.shot.src))) throw new Error(`listing ${JSON.stringify(l.slug)}: ${l.shot.src} is not in public/`);
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "f"), { recursive: true });
cpSync(join(root, "public"), out, { recursive: true });
for (const { name, bytes } of submitted.images) writeFileSync(join(out, "shots", name), bytes);
cpSync(join(root, "data/patches"), join(out, "patches"), { recursive: true });
writeFileSync(join(out, "index.html"), home());
writeFileSync(join(out, "404.html"), notFound());
mkdirSync(join(out, "submit"), { recursive: true });
writeFileSync(join(out, "submit/index.html"), submit());
writeFileSync(join(out, "llms.txt"), llms());
cpSync(join(root, "data/answers.json"), join(out, "answers.json")); // what the queue answered (scripts/queue.mjs), for the share page
for (const l of listings) {
  mkdirSync(join(out, "f", l.slug), { recursive: true });
  writeFileSync(join(out, "f", l.slug, "index.html"), detail(l));
  writeFileSync(join(out, "f", `${l.slug}.md`), markdown(l));
}
mkdirSync(join(out, "s"), { recursive: true });
for (const s of spotted) writeFileSync(join(out, "s", `${s.handle.toLowerCase()}.md`), spotMarkdown(s));
console.log(`Built ${listings.length} listings and ${spotted.length} spotted builds → dist/ (${SITE})`);
