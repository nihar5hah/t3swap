// Builds the static site into dist/ from data/listings.json. No dependencies.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkListing } from "./listing-rules.mjs";

const SITE = (process.env.SITE_URL ?? "https://t3swap.vercel.app").replace(/\/$/, "");
const SUBMIT_REPO = process.env.SUBMIT_REPO ?? "nihar5hah/t3swap";
const DOCS = "https://t3.codes/docs/custom-frontends";
const root = import.meta.dirname;
const out = join(root, "dist");
// Listings come from two places: data/listings.json (added by hand, in this repo) and submissions that passed the
// automatic checker (scripts/submissions.mjs). Those live in this repo's "submissions" release, not in its code.
// LISTINGS lets check.mjs feed the build a file of its own; it also turns off the download.
const own = JSON.parse(readFileSync(process.env.LISTINGS ?? join(root, "data/listings.json"), "utf8"));
const submitted = process.env.LISTINGS || process.env.T3SWAP_OFFLINE ? { listings: [], images: [] } : await loadSubmissions(SUBMIT_REPO, own);
const listings = [...own, ...submitted.listings];

// Downloads the submissions release. A listing that fails a rule, or an image that is not a real PNG, JPEG, GIF
// or WebP, is left out with a warning; a missing release (no submissions yet) is fine.
async function loadSubmissions(repo, own) {
  const base = `https://github.com/${repo}/releases/download/submissions/`;
  const res = await fetch(`${base}submissions.json`).catch(() => null);
  if (!res?.ok) {
    if (res?.status !== 404) console.warn(`warning: could not load submissions (${res?.status ?? "network error"}); building without them`);
    return { listings: [], images: [] };
  }
  const taken = new Set(own.map((l) => l.slug));
  const result = { listings: [], images: [] };
  for (const l of await res.json()) {
    try {
      if (taken.has(l.slug)) throw new Error("slug already used");
      checkListing(l, root);
      if (l.shot) {
        const name = l.shot.src.slice("/shots/".length);
        const bytes = Buffer.from(await (await fetch(base + name)).arrayBuffer());
        if (!imageType(bytes)) throw new Error("its image is not a PNG, JPEG, GIF or WebP");
        result.images.push({ name, bytes });
      }
      taken.add(l.slug);
      result.listings.push(l);
    } catch (e) {
      console.warn(`warning: left out submitted listing ${JSON.stringify(l.slug)}: ${e.message}`);
    }
  }
  return result;
}
// Magic bytes, so a file named .png is really one.
const imageType = (b) =>
  b.length > 12 && b.length <= 8e6 &&
  (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? "png"
    : b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpg"
    : b.subarray(0, 4).toString() === "GIF8" ? "gif"
    : b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "webp"
    : null);

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const kindLabel = (k) => (k === "frontend" ? "Whole UI" : "Component");
const scopeTag = (l) =>
  (l.needsServer ? '<span class="warn">needs server</span>' : l.webOnly ? "<span>web only</span>" : "<span>web + client code</span>") +
  (l.service ? '<span class="warn">own background service</span>' : "");
const versionTag = (l) => {
  const v = l.testedOn ?? l.baseVersion;
  const m = /^0\.1\.16-nightly\.\d{8}\.(\d+)$/.exec(v);
  return m ? `0.1.16 · ${m[1]}` : (/\((\d{4}-\d{2}-\d{2})\)/.exec(v)?.[1] ?? v);
};
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const agentLink = (l) => `${SITE}/f/${l.slug}.md`;

// --- What an agent is told to do. The same text goes in the copy box and the .md page.
function applySteps(l) {
  const i = l.install;
  // Listings that are not a branch or a patch carry their own steps.
  if (i.type === "repo") {
    const lines = [
      `Before running anything, read the code: building it runs the author's code as me, and loading it gives it my T3 Code permissions. Tell me if anything reaches outside the web UI.`,
      ...i.steps,
      ...(l.notes?.length ? [`Listing notes: ${l.notes.join(" ")}`] : []),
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
          `Fetch the commit T3 Swap reviewed (not the branch, which its author can still change) and cherry-pick its commits oldest first. If the fetch fails, stop and tell me:`,
          `   git fetch ${i.repo}.git ${i.commit}`,
          `   git log --stat ${i.range}   (read these ${i.commits} commits first)`,
          `   git cherry-pick ${i.range}`,
        ];
  const tests = l.tests?.length ? ` and its tests (${l.tests.join(", ")})` : "";
  return [
    `1. Work in my checkout of github.com/pingdotgg/t3code, on a new branch from the release tag that matches my installed T3 Code (About T3 Code shows the version; the tag is v<version>).`,
    `2. ${get[0]}`,
    ...get.slice(1),
    `3. If anything conflicts, keep the intent of both sides and tell me what you changed.${l.notes?.length ? " Listing notes: " + l.notes.join(" ") : ""}`,
    `4. Read the diff before building: building runs the author's code as me, and loading it gives it my T3 Code permissions. Tell me if anything reaches outside the web UI, and do not keep changes to AGENTS.md, CLAUDE.md or .github/ unless I say so.`,
    `5. Run vp i, then in apps/web run vp run typecheck${tests}.`,
    `6. Build with vp build in apps/web. Then tell me to open View → Use Custom Frontend… and pick apps/web/dist.`,
  ].join("\n");
}
const agentPrompt = (l) =>
  `Add the T3 Swap listing "${l.title}" by @${l.author} to my T3 Code custom frontend.\nFull details: ${agentLink(l)}\nBuilt on: ${l.baseVersion}\n\n${applySteps(l)}`;

function markdown(l) {
  const links = [
    ...(l.install.type === "patch" ? [`- Patch: ${SITE}/patches/${l.install.patch}`] : l.install.type === "branch" ? [`- Branch: ${l.install.repo}/tree/${l.install.branch}`, `- Reviewed at commit: ${l.install.commit}`] : []),
    ...(l.links ?? []).map((x) => `- ${x.label}: ${x.url}`),
  ];
  return `# ${l.title}

By @${l.author} · ${kindLabel(l.kind)} · ${l.webOnly ? "web UI only" : "web UI and shared client code"}${l.needsServer ? " · needs server changes a custom frontend cannot make" : " · runs with the stock T3 Code server"}${l.service ? " · also runs its own background service on this computer" : ""}
Built on: ${l.baseVersion}${l.testedOn ? ` · tested on ${l.testedOn}` : ""} · updated ${l.lastUpdated} · ${l.license}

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
  return `<div class="pv" ${vt}>${img}</div>${large && l.shot.credit ? `<p class="shot-credit">${esc(l.shot.credit)}</p>` : ""}`;
}

// --- Page chrome. Icons are Phosphor (regular), copied as files into data/icons.
const icon = (name, size = 16) =>
  readFileSync(join(root, "data/icons", `${name}.svg`), "utf8")
    .trim()
    .replace("<svg ", `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false" `);
const icons = { copy: icon("copy", 15), check: icon("check", 16), arrow: icon("arrow-up-right", 13), github: icon("github-logo", 17) };
// An arrow that points up-right at rest and turns flat on hover (see .turn in the CSS).
const go = icon("arrow-right", 14).replace("<svg ", '<svg class="turn" ');
// A copy button: the icon swaps to a check and the label rolls up to "Copied" (app.js adds .done).
const copyBtn = (cls, attr, label, ico = true) =>
  `<button class="btn ${cls} copy" type="button" ${attr}>${ico ? `<span class="copy-ico">${icons.copy}${icons.check}</span>` : ""}<span class="roll"><span>${label}</span><span aria-hidden="true">Copied</span></span></button>`;
// The agents T3 Code runs, with the logos T3 Code itself ships (copied into public/agents).
const AGENTS = [
  ["claude.svg", "Claude"], ["codex.svg", "Codex"], ["opencode.svg", "OpenCode"],
  ["antigravity.png", "Antigravity"], ["pi.svg", "Pi"], ["cursor.svg", "Cursor"],
];
const avatar = (author, size) =>
  `<img class="avatar" src="https://github.com/${esc(author)}.png?size=${size * 2}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
const page = ({ title, description, path, body }) => `<!doctype html>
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
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="T3 Swap: frontends people actually swapped in. Custom frontends for T3 Code.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/og.png">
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
  <nav class="island" aria-label="Main"><span class="island-pill" aria-hidden="true"></span><a href="/#shelf">Browse<span class="count">${listings.length}</span></a><a href="/#how">How it works</a><a href="/#agents">For agents</a></nav>
  <div class="bar-end"><a class="icon-btn" href="https://github.com/${SUBMIT_REPO}" aria-label="T3 Swap on GitHub">${icons.github}</a><a class="btn btn-w btn-sm" href="/submit/">Share a frontend${go}</a></div>
</div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap foot-in">
  <p><b>T3 Swap</b> is a community shelf of T3 Code custom frontends. Not affiliated with T3 Tools.</p>
  <div class="foot-links"><a href="${DOCS}">Custom frontend docs ${icons.arrow}</a><a href="/llms.txt">llms.txt</a><a href="https://github.com/${SUBMIT_REPO}">Source ${icons.arrow}</a></div>
</div></footer>
<span class="sr" role="status" data-copy-status></span>
<script src="/app.js" defer></script>
</body>
</html>
`;

const card = (l) => `<article class="card" style="view-transition-name: c-${l.slug}" data-kind="${l.kind}" data-text="${esc([l.title, l.author, l.summary, ...l.features].join(" ").toLowerCase())}">
  <a class="card-link" href="/f/${l.slug}/" aria-label="${esc(l.title)}"></a>
  ${preview(l)}
  <div class="card-body">
    <h3>${esc(l.title)}</h3>
    <div class="by">${avatar(l.author, 20)}<span>@${esc(l.author)}</span></div>
    <p>${esc(l.summary)}</p>
    <div class="tags"><span>${kindLabel(l.kind)}</span>${scopeTag(l)}<span>${esc(versionTag(l))}</span></div>
    <div class="row">
      ${copyBtn("btn-p btn-sm", `data-copy="prompt-${l.slug}"`, "Copy prompt")}
      ${copyBtn("btn-o btn-sm", `data-copy-text="${esc(agentLink(l))}"`, "Agent link", false)}
    </div>
    <template id="prompt-${l.slug}">${esc(agentPrompt(l))}</template>
  </div>
</article>`;

// --- Pages.
function home() {
  const authors = new Set(listings.map((l) => l.author)).size;
  const body = `
<section class="hero">
  <canvas class="nebula" aria-hidden="true"></canvas>
  ${AGENTS.map(([file, name], n) => `<span class="agent a${n + 1}"><img src="/agents/${file}" alt="${name}" width="30" height="30"></span>`).join("\n  ")}
  <div class="wrap hero-in">
    <h1 aria-label="Frontends people actually swapped in."><span class="rise" style="--i:0" aria-hidden="true">Frontends people</span><br><span class="rise" style="--i:1" aria-hidden="true">actually <span class="pix" data-scramble>swapped in.</span></span></h1>
    <p class="lead rise" style="--i:2">Custom frontends and components for T3 Code. Copy a prompt or hand your agent the link.</p>
    <div class="cta rise" style="--i:3"><a class="btn btn-p" href="#shelf">Browse the shelf${go}</a><a class="btn btn-o" href="/submit/">Share a frontend</a></div>
  </div>
</section>

<section class="band" id="shelf"><div class="wrap">
  <h2 class="rv">The shelf</h2>
  <p class="sub rv">${count(listings.length, "listing")} from ${count(authors, "author")}. Each one runs with the stock T3 Code server and names the build it was made on.</p>
  <div class="filters" role="toolbar" aria-label="Filter listings">
    <div class="chips">
      <span class="chip-pill" aria-hidden="true"></span>
      <button type="button" class="chip on" data-filter="all" aria-pressed="true">All</button>
      <button type="button" class="chip" data-filter="frontend" aria-pressed="false">Whole UI</button>
      <button type="button" class="chip" data-filter="component" aria-pressed="false">Components</button>
    </div>
    <label class="search"><span class="sr">Search listings</span><input type="search" placeholder="Search by name, author or feature" data-search></label>
  </div>
  <div class="grid" data-grid>${listings.toSorted((a, b) => Number(!!b.shot) - Number(!!a.shot)).map(card).join("")}</div>
  <div class="empty" data-empty hidden><b data-dm-lens aria-hidden="true"></b><p>Nothing matches that search. Try a shorter word, or <a href="/submit/">share a frontend</a>.</p></div>
</div></section>

<div class="wrap"><div class="rail" aria-hidden="true"><b></b></div></div>

<section class="band" id="how"><div class="wrap split">
  <div>
    <h2 class="rv">Install one in three steps.</h2>
    <p class="sub rv">T3 Code's desktop app can load your own build of its web UI. Each listing is a change to that UI, packaged so an agent can apply it.</p>
    <ol class="checks steps rv">
      <li><i class="pix" aria-hidden="true">01</i><span><b>Copy the prompt.</b> Paste it into any agent thread that has your t3code checkout open.</span></li>
      <li><i class="pix" aria-hidden="true">02</i><span><b>Let the agent apply it.</b> It patches a branch on your version, checks the types and builds.</span></li>
      <li><i class="pix" aria-hidden="true">03</i><span><b>Swap it in.</b> In T3 Code, choose View, then Use Custom Frontend, and pick apps/web/dist.</span></li>
    </ol>
    <p class="note">Building a listing runs its author's code as you, and loading it gives it your T3 Code permissions. Read the diff before you build it. <a href="${DOCS}">Official guide ${icons.arrow}</a></p>
  </div>
  <pre class="code rv" aria-label="The commands an agent runs"><span class="d">$</span> git switch -c t3swap v0.1.16-nightly.20261210.6017
<span class="d">$</span> curl -fsSL ${SITE}/patches/recent-models.patch | git apply --3way
<span class="d">$</span> cd apps/web &amp;&amp; vp run typecheck &amp;&amp; vp build</pre>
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
      ? `# Follow the steps in the agent prompt, starting from\n${esc(i.repo)}`
      : i.type === "patch"
      ? `git switch -c ${l.slug} v&lt;your version&gt;\ncurl -fsSL ${SITE}/patches/${i.patch} | git apply --3way\ncd apps/web &amp;&amp; vp run typecheck &amp;&amp; vp build`
      : `git switch -c ${l.slug} v&lt;your version&gt;\ngit fetch ${esc(i.repo)}.git ${i.commit}\ngit log --stat ${i.range}\ngit cherry-pick ${i.range}\ncd apps/web &amp;&amp; vp run typecheck &amp;&amp; vp build`;
  const sources = [
    ...(i.type === "patch" ? [{ label: "Patch file", url: `/patches/${i.patch}` }] : []),
    ...(l.links ?? []),
    { label: "Markdown for agents", url: `/f/${l.slug}.md` },
  ];
  const body = `
<section class="band first"><div class="wrap">
  <a class="back" href="/#shelf">← The shelf</a>
  <div class="detail">
    <div class="detail-main">
      <div class="tags"><span>${kindLabel(l.kind)}</span>${scopeTag(l)}<span>${esc(l.license)}</span></div>
      <h1 class="h-detail">${esc(l.title)}</h1>
      <p class="by-lg">${avatar(l.author, 28)}<span>by <a href="https://github.com/${esc(l.author)}">@${esc(l.author)}</a> · updated ${esc(l.lastUpdated)}</span></p>
      <p class="lead left">${esc(l.summary)}</p>
      <div class="pv-lg">${preview(l, true)}</div>
      ${l.features.length ? `<h2 class="h3">What changes</h2>
      <ul class="checks">${l.features.map((f) => `<li>${icons.check}<span>${esc(f)}</span></li>`).join("")}</ul>` : ""}
      ${l.notes?.length ? `<h2 class="h3">Notes</h2><ul class="notes">${l.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${l.service ? `<p class="note warn-note">This one also runs its own background service on your computer, outside T3 Code. Read its service code before you install it.</p>` : ""}
      ${l.needsServer ? `<p class="note warn-note">Part of this needs server changes, which a custom frontend cannot make. Only the web part will work when loaded as a custom frontend.</p>` : ""}
    </div>
    <aside class="detail-side">
      <div class="box">
        <div class="box-head"><span>Agent prompt</span>${copyBtn("btn-p btn-sm", 'data-copy="prompt"', "Copy")}</div>
        <pre class="prompt" id="prompt">${esc(agentPrompt(l))}</pre>
      </div>
      <div class="box">
        <div class="box-head"><span>Or hand your agent the link</span>${copyBtn("btn-o btn-sm", `data-copy-text="${esc(agentLink(l))}"`, "Copy")}</div>
        <code class="link">${esc(agentLink(l))}</code>
      </div>
      <div class="box">
        <div class="box-head"><span>Do it yourself</span></div>
        <pre class="prompt">${diy}</pre>
      </div>
      <dl class="facts">
        <div><dt>Built on</dt><dd>${esc(l.baseVersion)}</dd></div>
        ${i.commit ? `<div><dt>Reviewed at</dt><dd><a href="${esc(i.repo)}/commit/${i.commit}">${i.commit.slice(0, 10)}</a>. The prompt fetches this exact commit.</dd></div>` : ""}
        ${l.testedOn ? `<div><dt>Tested on</dt><dd>${esc(l.testedOn)}</dd></div>` : ""}
        ${l.install.commits || l.files ? `<div><dt>Size</dt><dd>${esc([l.install.commits && count(l.install.commits, "commit"), l.files && count(l.files, "file")].filter(Boolean).join(" · "))}</dd></div>` : ""}
        ${l.tests?.length ? `<div><dt>Tests</dt><dd>${l.tests.map(esc).join("<br>")}</dd></div>` : ""}
        ${l.verified ? `<div><dt>Checked</dt><dd>${esc(l.verified)}</dd></div>` : ""}
      </dl>
      <div class="sources">${sources.map((s) => `<a href="${esc(s.url)}">${esc(s.label)} ${icons.arrow}</a>`).join("")}</div>
    </aside>
  </div>
</div></section>`;
  return page({ title: `${l.title} · T3 Swap`, description: l.summary, path: `/f/${l.slug}/`, body });
}

function submit() {
  const body = `
<section class="band first"><div class="wrap narrow">
  <h1 class="h-detail">Share a frontend.</h1>
  <p class="lead left">Fill this in and submit it as a GitHub issue. A checker reads your branch on GitHub, and if it passes, your frontend is live here in a few minutes.</p>
  <ul class="checks rules">
    <li>${icons.check}<span>Your branch is on your own fork of pingdotgg/t3code, and you submit it from that GitHub account.</span></li>
    <li>${icons.check}<span>It changes only the web UI: nothing in apps/server or apps/desktop.</span></li>
    <li>${icons.check}<span>It was last changed after T3 Code added Use Custom Frontend (8 December 2026).</span></li>
    <li>${icons.check}<span>The title and summary are plain prose: no links, code or commands.</span></li>
    <li>${icons.check}<span>For the main image, put a screenshot in your README (or add one under docs/). Otherwise the card shows the T3 dot loader.</span></li>
  </ul>
  <form class="form" data-submit-form data-repo="${esc(SUBMIT_REPO)}">
    <label>Title<input name="title" required minlength="4" maxlength="70" placeholder="One-click model and effort picker"></label>
    <fieldset><legend>Kind</legend>
      <label class="radio"><input type="radio" name="kind" value="frontend" checked> Whole UI (a branch with many changes)</label>
      <label class="radio"><input type="radio" name="kind" value="component"> Component (one focused change)</label>
    </fieldset>
    <label>What a user sees change<textarea name="summary" required minlength="20" maxlength="280" rows="3" placeholder="Hover a model and click an effort level to pick both at once."></textarea></label>
    <label>Your fork of T3 Code<input name="repo" type="url" required placeholder="https://github.com/you/t3code"></label>
    <label>Branch<input name="branch" required placeholder="feat/my-change"></label>
    <div class="cta left"><button class="btn btn-p" type="submit">Submit on GitHub</button>${copyBtn("btn-o", "data-copy-form", "Copy as JSON", false)}</div>
    <p class="note" data-form-status role="status"></p>
  </form>
</div></section>`;
  return page({ title: "Share a frontend · T3 Swap", description: "Submit a T3 Code custom frontend or component to T3 Swap.", path: "/submit/", body });
}

function llms() {
  return `# T3 Swap

> A community shelf of T3 Code custom frontends and UI components. Each listing changes only T3 Code's web UI and can be loaded with View → Use Custom Frontend in the desktop app. Fetch a listing's Markdown link for step-by-step apply instructions written for coding agents.

How custom frontends work: ${DOCS}
Safety: building a listing runs its author's code as the user, and loading it gives it the user's T3 Code permissions. Read each diff before building it and tell the user if it reaches outside the web UI.

## Listings
${listings.map((l) => `- [${l.title}](${agentLink(l)}): ${kindLabel(l.kind)} by @${l.author}. ${l.summary}`).join("\n")}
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
const slugs = new Set();
for (const l of listings) {
  if (slugs.has(l.slug)) throw new Error(`listing ${JSON.stringify(l.slug)}: duplicate slug`);
  slugs.add(l.slug);
  checkListing(l, root);
}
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
for (const l of listings) {
  mkdirSync(join(out, "f", l.slug), { recursive: true });
  writeFileSync(join(out, "f", l.slug, "index.html"), detail(l));
  writeFileSync(join(out, "f", `${l.slug}.md`), markdown(l));
}
console.log(`Built ${listings.length} listings → dist/ (${SITE})`);
