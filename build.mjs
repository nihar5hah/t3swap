// Builds the static site into dist/ from data/listings.json. No dependencies.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SITE = (process.env.SITE_URL ?? "https://t3swap.vercel.app").replace(/\/$/, "");
const SUBMIT_REPO = process.env.SUBMIT_REPO ?? "nihar5hah/t3swap";
const DOCS = "https://t3.codes/docs/custom-frontends";
const root = import.meta.dirname;
const out = join(root, "dist");
// LISTINGS lets check.mjs feed the build a hostile file.
const listings = JSON.parse(readFileSync(process.env.LISTINGS ?? join(root, "data/listings.json"), "utf8"));
// Builds people showed off with no code to install yet. Not listings: no prompt, no agent page. SPOTTED is for check.mjs too.
const spotted = JSON.parse(readFileSync(process.env.SPOTTED ?? join(root, "data/spotted.json"), "utf8"));

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const kindLabel = (k) => (k === "frontend" ? "Whole UI" : "Component");
const scopeTag = (l) => (l.needsServer ? '<span class="warn">needs server</span>' : l.webOnly ? "<span>web only</span>" : "<span>web + client code</span>");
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

By @${l.author} · ${kindLabel(l.kind)} · ${l.webOnly ? "web UI only" : "web UI and shared client code"}${l.needsServer ? " · needs server changes a custom frontend cannot make" : " · runs with the stock T3 Code server"}
Built on: ${l.baseVersion}${l.testedOn ? ` · tested on ${l.testedOn}` : ""} · updated ${l.lastUpdated} · ${l.license}

${l.summary}

## What changes
${l.features.map((f) => `- ${f}`).join("\n")}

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
  <nav class="island" aria-label="Main"><span class="island-pill" aria-hidden="true"></span><a href="/#shelf">Browse<span class="count">${listings.length}</span></a><a href="/#spotted">Spotted</a><a href="/#how">How it works</a><a href="/#agents">For agents</a></nav>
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

// A spotted build: the author's screenshot, credited, and the whole card opens their post.
const SPOT_SHOWN = 12;
const spotCard = (s, i) => `<article class="card spot${i >= SPOT_SHOWN ? " spot-more" : ""}">
  <a class="card-link" href="${esc(s.url)}" rel="noopener noreferrer" aria-label="${esc(`${s.title} by @${s.handle}, post on X`)}"></a>
  <div class="pv pv-spot"><img src="${esc(s.image)}" alt="${esc(`Screenshot of ${s.title} by @${s.handle}`)}" loading="lazy" decoding="async"></div>
  <div class="card-body">
    <h3>${esc(s.title)}</h3>
    <div class="by"><img class="avatar" src="${esc(s.avatar)}" width="20" height="20" alt="" loading="lazy" decoding="async"><span>@${esc(s.handle)}</span><span class="dot" aria-hidden="true">·</span><time datetime="${esc(s.date)}">${esc(new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }))}</time></div>
    <p>${esc(s.caption)}</p>
    <div class="row">
      <a class="btn btn-o btn-sm" href="${esc(s.url)}" rel="noopener noreferrer">View post${icons.arrow}</a>${s.code ? `
      <a class="btn btn-o btn-sm" href="${esc(s.code)}" rel="noopener noreferrer">Code${icons.arrow}</a>` : ""}${s.writeup ? `
      <a class="btn btn-o btn-sm" href="${esc(s.writeup)}" rel="noopener noreferrer">Write-up${icons.arrow}</a>` : ""}
    </div>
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

<section class="band" id="spotted"><div class="wrap">
  <h2 class="rv">Spotted in the wild.</h2>
  <p class="sub rv">${count(spotted.length, "build")} people showed off on X. There is no code to install for these yet, so they are not on the shelf. Each card links to the post. If one is yours, <a href="/submit/">share the code</a> and it can join the shelf.</p>
  <div class="grid grid-spot" data-spot>${spotted.map(spotCard).join("")}</div>${spotted.length > SPOT_SHOWN ? `
  <div class="spot-all"><button class="btn btn-o" type="button" data-spot-all hidden>Show all ${spotted.length}</button></div>` : ""}
  <p class="note">Screenshots belong to their authors and are shown with credit and a link to the original post. Want yours taken down? <a href="https://github.com/${SUBMIT_REPO}/issues">Open an issue</a>.</p>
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
      <h2 class="h3">What changes</h2>
      <ul class="checks">${l.features.map((f) => `<li>${icons.check}<span>${esc(f)}</span></li>`).join("")}</ul>
      ${l.notes?.length ? `<h2 class="h3">Notes</h2><ul class="notes">${l.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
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
  <p class="lead left">Fill this in and open it as a GitHub issue. Listings are checked by hand before they go up: the change must be web UI only, and it must apply on the T3 Code version it names.</p>
  <form class="form" data-submit-form data-repo="${esc(SUBMIT_REPO)}">
    <label>Title<input name="title" required maxlength="60" placeholder="One-click model and effort picker"></label>
    <label>Your GitHub username<input name="author" required maxlength="39" pattern="[A-Za-z0-9-]+" placeholder="octocat"></label>
    <fieldset><legend>Kind</legend>
      <label class="radio"><input type="radio" name="kind" value="frontend" checked> Whole UI (a branch with many changes)</label>
      <label class="radio"><input type="radio" name="kind" value="component"> Component (one focused change)</label>
    </fieldset>
    <label>What a user sees change<textarea name="summary" required maxlength="280" rows="3" placeholder="Hover a model and click an effort level to pick both at once."></textarea></label>
    <label>Repository URL<input name="repo" type="url" required placeholder="https://github.com/you/t3code"></label>
    <label>Branch<input name="branch" required placeholder="feat/my-change"></label>
    <label>T3 Code version it is built on<input name="base" required placeholder="0.1.16-nightly.20261210.6017"></label>
    <label>Anything else (conflicts, caveats, a demo link)<textarea name="notes" maxlength="1000" rows="3"></textarea></label>
    <div class="cta left"><button class="btn btn-p" type="submit">Open the GitHub issue</button>${copyBtn("btn-o", "data-copy-form", "Copy as JSON", false)}</div>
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

## Spotted (nothing to install)

Builds people showed off on X with no reviewed code. Do not try to apply these; tell the user to ask the author.

${spotted.map((s) => `- ${s.title}, by @${s.handle} on X: ${s.caption} Post: ${s.url}${s.code ? ` Code (not reviewed): ${s.code}` : ""}`).join("\n")}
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
// Listing data is the trust boundary: its text ends up in HTML and in commands an agent runs.
// Anything that reaches a shell line or a URL must match a strict shape, or the build fails.
const SHA = /^[0-9a-f]{40}$/;
const GITHUB_REPO = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
const SHAPES = {
  slug: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  author: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
  kind: /^(frontend|component)$/,
  baseVersion: /^[\w.() -]+$/,
};
const INSTALL = {
  patch: { patch: /^[a-z0-9-]+\.patch$/ },
  branch: { repo: GITHUB_REPO, branch: /^[\w.\/-]+$/, commit: SHA, range: /^[0-9a-f]{40}\.\.[0-9a-f]{40}$/, commits: /^[1-9]\d{0,3}$/ },
  repo: { repo: GITHUB_REPO, commit: SHA },
};
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{E0000}-\u{E007F}]/u;
const strings = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
const slugs = new Set();
for (const l of listings) {
  const fail = (why) => { throw new Error(`listing ${JSON.stringify(l.slug)}: ${why}`); };
  if (slugs.has(l.slug)) fail("duplicate slug");
  slugs.add(l.slug);
  for (const k of ["title", "author", "kind", "summary", "features", "install", "baseVersion", "lastUpdated"]) {
    if (l[k] === undefined) fail(`missing ${k}`);
  }
  for (const [k, shape] of Object.entries(SHAPES)) if (!shape.test(l[k])) fail(`${k} has an unexpected shape`);
  if (strings(l).some((v) => HIDDEN.test(v))) fail("a field contains a newline, control or invisible character");
  // Brackets would let a title turn its llms.txt line into a link somewhere else.
  if (/[[\]`]/.test(l.title)) fail("title must not contain square brackets or backticks");
  for (const t of l.tests ?? []) if (!/^[\w.\/-]+$/.test(t)) fail("tests must be file paths");
  if (l.files != null && !Number.isInteger(l.files)) fail("files must be an integer");
  const shapes = INSTALL[l.install.type] ?? fail("unknown install type");
  for (const [k, shape] of Object.entries(shapes)) {
    const v = l.install[k];
    if (v === undefined || !shape.test(String(v))) fail(`install.${k} is missing or has an unexpected shape`);
  }
  if (l.install.type === "branch" && !l.install.range.endsWith(`..${l.install.commit}`)) fail("install.range must end at install.commit");
  if (l.install.type === "patch" && !existsSync(join(root, "data/patches", l.install.patch))) fail("patch file not found");
  // A repo listing's steps must name the reviewed commit, so they cannot follow a moving branch.
  if (l.install.type === "repo" && !l.install.steps?.some((s) => s.includes(l.install.commit))) fail("steps do not pin the reviewed commit");
  for (const x of l.links ?? []) if (!/^https:\/\/[^\s"<>]+$/.test(x.url)) fail(`link ${x.label} is not an https URL`);
  if (l.shot && !/^\/shots\/[\w.-]+$/.test(l.shot.src)) fail("shot.src must be a file in /shots/");
}
// Spotted cards: every URL and image path must match a strict shape, and the post must belong to the handle shown.
const SPOT_KEYS = new Set(["handle", "title", "caption", "url", "date", "image", "avatar", "code", "writeup"]);
const handles = new Set();
for (const s of spotted) {
  const fail = (why) => { throw new Error(`spotted ${JSON.stringify(s.handle)}: ${why}`); };
  if (!/^[A-Za-z0-9_]{1,15}$/.test(s.handle)) fail("handle has an unexpected shape");
  if (handles.has(s.handle)) fail("duplicate handle");
  handles.add(s.handle);
  for (const k of Object.keys(s)) if (!SPOT_KEYS.has(k)) fail(`unknown field ${k}`);
  for (const k of ["title", "caption", "url", "date", "image", "avatar"]) if (typeof s[k] !== "string") fail(`missing ${k}`);
  if (strings(s).some((v) => HIDDEN.test(v))) fail("a field contains a newline, control or invisible character");
  if (/[[\]`]/.test(s.title + s.caption)) fail("title and caption must not contain square brackets or backticks");
  if (s.title.length > 60 || s.caption.length > 200) fail("title or caption is too long");
  if (!new RegExp(`^https://x\\.com/${s.handle}/status/\\d{1,20}$`).test(s.url)) fail("url must be this handle's post on x.com");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) fail("date must be YYYY-MM-DD");
  if (!/^\/spotted\/[\w-]+\.jpg$/.test(s.image) || !existsSync(join(root, "public", s.image))) fail("image must be a file in /spotted/");
  if (!/^\/spotted\/avatars\/[\w-]+\.jpg$/.test(s.avatar) || !existsSync(join(root, "public", s.avatar))) fail("avatar must be a file in /spotted/avatars/");
  if (s.code !== undefined && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\/[\w.\/-]*)?$/.test(s.code)) fail("code must be a GitHub URL");
  if (s.writeup !== undefined && !/^https:\/\/[\w.-]+\.[a-z]{2,}(\/[\w.\/-]*)?$/.test(s.writeup)) fail("writeup must be a plain https URL");
}
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "f"), { recursive: true });
cpSync(join(root, "public"), out, { recursive: true });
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
console.log(`Built ${listings.length} listings and ${spotted.length} spotted builds → dist/ (${SITE})`);
