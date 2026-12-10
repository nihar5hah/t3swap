// Builds the static site into dist/ from data/listings.json. No dependencies.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SITE = (process.env.SITE_URL ?? "https://t3swap.vercel.app").replace(/\/$/, "");
const SUBMIT_REPO = process.env.SUBMIT_REPO ?? "nihar5hah/t3swap";
const DOCS = "https://t3.codes/docs/custom-frontends";
const root = import.meta.dirname;
const out = join(root, "dist");
const listings = JSON.parse(readFileSync(join(root, "data/listings.json"), "utf8"));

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
      ...i.steps,
      ...(l.notes?.length ? [`Listing notes: ${l.notes.join(" ")}`] : []),
      `A custom frontend runs with my T3 Code permissions: tell me if anything reaches outside the web UI.`,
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
          `Fetch the author's branch and cherry-pick its commits oldest first:`,
          `   git fetch ${i.repo}.git ${i.branch}`,
          i.range
            ? `   git cherry-pick ${i.range}`
            : `   git cherry-pick $(git merge-base FETCH_HEAD HEAD)..FETCH_HEAD`,
          i.range ? null : `   (Check the commits first: ${l.links?.find((x) => /compare/.test(x.url))?.url ?? i.repo})`,
        ].filter(Boolean);
  const tests = l.tests?.length ? ` and its tests (${l.tests.join(", ")})` : "";
  return [
    `1. Work in my checkout of github.com/pingdotgg/t3code, on a new branch from the release tag that matches my installed T3 Code (About T3 Code shows the version; the tag is v<version>).`,
    `2. ${get[0]}`,
    ...get.slice(1),
    `3. If anything conflicts, keep the intent of both sides and tell me what you changed.${l.notes?.length ? " Listing notes: " + l.notes.join(" ") : ""}`,
    `4. Read the diff before building: a custom frontend runs with my T3 Code permissions. Tell me if anything reaches outside the web UI.`,
    `5. Run vp i, then in apps/web run vp run typecheck${tests}.`,
    `6. Build with vp build in apps/web. Then tell me to open View → Use Custom Frontend… and pick apps/web/dist.`,
  ].join("\n");
}
const agentPrompt = (l) =>
  `Add the T3 Swap listing "${l.title}" by @${l.author} to my T3 Code custom frontend.\nFull details: ${agentLink(l)}\nBuilt on: ${l.baseVersion}\n\n${applySteps(l)}`;

function markdown(l) {
  const links = [
    ...(l.install.type === "patch" ? [`- Patch: ${SITE}/patches/${l.install.patch}`] : l.install.type === "branch" ? [`- Branch: ${l.install.repo}/tree/${l.install.branch}`] : []),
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

// --- Drawn previews: small CSS pictures of what the listing changes.
function preview(kind) {
  const side = `<div class="pv-side"><i></i><i></i><i></i><i></i><i></i></div>`;
  const pics = {
    picker: `<div class="pv-pop"><i class="w8"></i><div class="pv-row on"><i class="w5"></i><span class="pv-dots"><b></b><b></b><b class="on"></b><b></b></span></div><i class="w6"></i><div class="pv-slider"><b style="width:62%"></b></div></div>`,
    recent: `<div class="pv-pop"><em>Recent</em><i class="w7"></i><i class="w5"></i><em>Favorites</em><i class="w6"></i><i class="w4"></i></div>`,
    stats: `<div class="pv-card"><div class="pv-stat"><em>Context</em><span class="pv-bar"><b style="width:30%"></b></span></div><div class="pv-stat"><em>Speed</em><strong>87 tok/s</strong></div><div class="pv-stat"><em>Cache</em><strong>99%</strong></div></div>`,
    sidebar: `<div class="pv-pop pv-tall"><em>Pinned</em><i class="w7"></i><i class="w5"></i><em>Reviews</em><i class="w6"></i><i class="w6"></i><i class="w4"></i></div>`,
    panel: `<div class="pv-panel"><em>Merge requests</em><i class="w8"></i><i class="w6"></i><i class="w7"></i><i class="w5"></i></div>`,
    theme: `<div class="pv-pop"><span class="pv-swatches"><b style="background:#3f6f5e"></b><b style="background:#b08d57"></b><b style="background:#e9e4d8"></b><b style="background:#1d2a26"></b></span><i class="w7"></i><i class="w5"></i></div>`,
    window: `<div class="pv-pop"><i class="w8"></i><i class="w6"></i><i class="w7"></i><div class="pv-slider"><b style="width:40%"></b></div></div>`,
  };
  return `<div class="pv" aria-hidden="true">${side}${pics[kind] ?? pics.window}</div>`;
}

// --- Page chrome.
const icons = {
  copy: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="4.5" y="4.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M9.5 4.5V3a1.5 1.5 0 0 0-1.5-1.5H3A1.5 1.5 0 0 0 1.5 3v5A1.5 1.5 0 0 0 3 9.5h1.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7.5 5.5 11 12 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  arrow: `<span aria-hidden="true">↗</span>`,
};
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
<meta name="theme-color" content="#000000">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="text/plain" href="/llms.txt" title="T3 Swap for agents">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="nav"><div class="wrap nav-in">
  <a class="brand" href="/"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 6h10l-3-3M15 12H5l3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span><b>T3</b> Swap</span></a>
  <nav aria-label="Main"><a href="/#shelf">Browse</a><a class="opt" href="/#how">How it works</a><a class="opt" href="/#agents">For agents</a><a href="/submit/">Submit</a></nav>
</div></header>
<main id="main">${body}</main>
<footer class="foot"><div class="wrap foot-in">
  <div><b>T3 Swap</b> · a community shelf of T3 Code custom frontends. Not affiliated with T3 Tools.</div>
  <div class="foot-links"><a href="${DOCS}">Custom frontend docs ${icons.arrow}</a><a href="/llms.txt">llms.txt</a><a href="https://github.com/${SUBMIT_REPO}">Source ${icons.arrow}</a></div>
</div></footer>
<script src="/app.js" defer></script>
</body>
</html>
`;

const card = (l) => `<article class="card" data-kind="${l.kind}" data-text="${esc([l.title, l.author, l.summary, ...l.features].join(" ").toLowerCase())}">
  <a class="card-link" href="/f/${l.slug}/" aria-label="${esc(l.title)}"></a>
  ${preview(l.preview)}
  <div class="card-body">
    <h3>${esc(l.title)}</h3>
    <div class="by">by @${esc(l.author)} · ${kindLabel(l.kind)}${l.install.commits ? ` · ${count(l.install.commits, "commit")}` : l.files ? ` · ${count(l.files, "file")}` : ""}</div>
    <p>${esc(l.summary)}</p>
    <div class="tags">${scopeTag(l)}<span>${esc(versionTag(l))}</span></div>
    <div class="row">
      <button class="btn btn-p btn-sm" type="button" data-copy="prompt-${l.slug}">${icons.copy}Copy prompt</button>
      <button class="btn btn-o btn-sm" type="button" data-copy-text="${esc(agentLink(l))}">Agent link</button>
    </div>
    <template id="prompt-${l.slug}">${esc(agentPrompt(l))}</template>
  </div>
</article>`;

// --- Pages.
function home() {
  const frontends = listings.filter((l) => l.kind === "frontend").length;
  const components = listings.length - frontends;
  const authors = new Set(listings.map((l) => l.author)).size;
  const body = `
<section class="hero">
  <div class="tile t1" aria-hidden="true"><svg viewBox="0 0 34 34"><g stroke="#e8794a" stroke-width="2.4" stroke-linecap="round"><path d="M17 4v26M4 17h26M8 8l18 18M26 8 8 26"/></g></svg></div>
  <div class="tile t2" aria-hidden="true"><svg viewBox="0 0 34 34"><rect x="7" y="7" width="20" height="20" rx="3" fill="none" stroke="#f5f5f5" stroke-width="2.4"/><rect x="12" y="12" width="10" height="10" fill="#f5f5f5"/></svg></div>
  <div class="tile t3" aria-hidden="true"><svg viewBox="0 0 34 34"><path d="M17 5 28 11v12L17 29 6 23V11z" fill="none" stroke="#f5f5f5" stroke-width="2.4" stroke-linejoin="round"/></svg></div>
  <div class="tile t4" aria-hidden="true"><svg viewBox="0 0 34 34"><path d="M5 22c4-14 9-14 12 0 3-14 8-14 12 0" fill="none" stroke="oklch(.62 .2 255)" stroke-width="3" stroke-linecap="round"/></svg></div>
  <div class="wrap hero-in rise">
    <h1>Frontends people<br>actually swapped in.</h1>
    <p class="lead">A community shelf of T3 Code custom frontends and UI components. Copy a prompt, or hand your agent the link, and load the result with View → Use Custom Frontend.</p>
    <div class="cta"><a class="btn btn-p" href="#shelf">Browse the shelf</a><a class="btn btn-o" href="/submit/">Share yours</a></div>
    <p class="meta">${count(listings.length, "listing")} · ${count(frontends, "whole UI")} · ${count(components, "component")} · ${count(authors, "author")}</p>
  </div>
</section>

<section class="band" id="shelf"><div class="wrap">
  <div class="head-row">
    <div><h2>The shelf</h2><p class="sub">Every listing runs with the stock T3 Code server, says what it was built on, and was checked against its source before it went up.</p></div>
  </div>
  <div class="filters" role="toolbar" aria-label="Filter listings">
    <div class="chips">
      <button type="button" class="chip on" data-filter="all" aria-pressed="true">All</button>
      <button type="button" class="chip" data-filter="frontend" aria-pressed="false">Whole UI</button>
      <button type="button" class="chip" data-filter="component" aria-pressed="false">Components</button>
    </div>
    <label class="search"><span class="sr">Search listings</span><input type="search" placeholder="Search listings" data-search></label>
  </div>
  <div class="grid" data-grid>${listings.map(card).join("")}</div>
  <p class="empty" data-empty hidden>Nothing matches yet. <a href="/submit/">Share one</a>.</p>
</div></section>

<section class="band" id="how"><div class="wrap split">
  <div>
    <h2>Three steps, no terminal dance.</h2>
    <p class="sub">T3 Code's desktop app can load your own build of its web UI. T3 Swap listings are changes to that UI, packaged so an agent can apply them.</p>
    <ul class="checks">
      <li>${icons.check}<span><b>Copy the prompt.</b> Paste it into any agent thread that has your t3code checkout open.</span></li>
      <li>${icons.check}<span><b>Let the agent apply it.</b> It patches a branch on your version, checks the types and builds.</span></li>
      <li>${icons.check}<span><b>Swap it in.</b> View → Use Custom Frontend… and pick apps/web/dist. Restore Bundled Frontend undoes it.</span></li>
    </ul>
    <p class="note">A custom frontend runs with your T3 Code permissions. Read the diff before you build it. <a href="${DOCS}">Official guide ${icons.arrow}</a></p>
  </div>
  <div class="term" aria-label="Example terminal session"><div class="term-bar"><i></i><i></i><i></i><span>~/t3code</span></div>
<pre><span class="d">$</span> git switch -c t3swap v0.1.16-nightly.20261210.6017
<span class="d">$</span> curl -fsSL ${SITE.replace(/^https?:\/\//, "")}/patches/recent-models.patch | git apply --3way
<span class="d">$</span> cd apps/web &amp;&amp; vp run typecheck &amp;&amp; vp build
<span class="g">✓ built in 15.3s →</span> <span class="a">apps/web/dist</span></pre></div>
</div></section>

<section class="band" id="agents"><div class="wrap split">
  <div>
    <h2>Made for agents to read.</h2>
    <p class="sub">Every listing has a plain Markdown page with the full instructions, and <a href="/llms.txt">llms.txt</a> lists them all. Hand your agent one link instead of a wall of steps.</p>
  </div>
  <div class="prompt-box">
    <div class="prompt-head"><span>Paste into your agent</span><button class="btn btn-o btn-sm" type="button" data-copy="agent-example">${icons.copy}Copy</button></div>
    <pre id="agent-example">Read ${SITE}/llms.txt, pick the listing that adds recent models to the picker, and apply it to my T3 Code checkout following its instructions.</pre>
  </div>
</div></section>

<section class="band end"><div class="wrap center">
  <h2>Made something for your T3 Code?</h2>
  <p class="sub">A branch, a patch or a single component. Share it and the next person's agent can pick it up.</p>
  <div class="cta"><a class="btn btn-p" href="/submit/">Share a frontend</a><a class="btn btn-o" href="/llms.txt">Browse as an agent</a></div>
</div></section>`;
  return page({
    title: "T3 Swap · custom frontends for T3 Code",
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
      : `git switch -c ${l.slug} v&lt;your version&gt;\ngit fetch ${i.repo}.git ${esc(i.branch)}\ngit cherry-pick ${i.range ? esc(i.range) : "$(git merge-base FETCH_HEAD HEAD)..FETCH_HEAD"}\ncd apps/web &amp;&amp; vp run typecheck &amp;&amp; vp build`;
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
      <p class="by-lg">by <a href="https://github.com/${esc(l.author)}">@${esc(l.author)}</a> · updated ${esc(l.lastUpdated)}</p>
      <p class="lead left">${esc(l.summary)}</p>
      <div class="pv-lg">${preview(l.preview)}</div>
      <h2 class="h3">What changes</h2>
      <ul class="checks">${l.features.map((f) => `<li>${icons.check}<span>${esc(f)}</span></li>`).join("")}</ul>
      ${l.notes?.length ? `<h2 class="h3">Notes</h2><ul class="notes">${l.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      ${l.needsServer ? `<p class="note warn-note">Part of this needs server changes, which a custom frontend cannot make. Only the web part will work when loaded as a custom frontend.</p>` : ""}
    </div>
    <aside class="detail-side">
      <div class="box">
        <div class="box-head"><span>Agent prompt</span><button class="btn btn-p btn-sm" type="button" data-copy="prompt">${icons.copy}Copy</button></div>
        <pre class="prompt" id="prompt">${esc(agentPrompt(l))}</pre>
      </div>
      <div class="box">
        <div class="box-head"><span>Or hand your agent the link</span><button class="btn btn-o btn-sm" type="button" data-copy-text="${esc(agentLink(l))}">${icons.copy}Copy</button></div>
        <code class="link">${esc(agentLink(l))}</code>
      </div>
      <div class="box">
        <div class="box-head"><span>Do it yourself</span></div>
        <pre class="prompt">${diy}</pre>
      </div>
      <dl class="facts">
        <div><dt>Built on</dt><dd>${esc(l.baseVersion)}</dd></div>
        ${l.testedOn ? `<div><dt>Tested on</dt><dd>${esc(l.testedOn)}</dd></div>` : ""}
        ${l.install.commits || l.files ? `<div><dt>Size</dt><dd>${[l.install.commits && count(l.install.commits, "commit"), l.files && count(l.files, "file")].filter(Boolean).join(" · ")}</dd></div>` : ""}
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
    <div class="cta left"><button class="btn btn-p" type="submit">Open the GitHub issue</button><button class="btn btn-o" type="button" data-copy-form>Copy as JSON</button></div>
    <p class="note" data-form-status role="status"></p>
  </form>
</div></section>`;
  return page({ title: "Share a frontend · T3 Swap", description: "Submit a T3 Code custom frontend or component to T3 Swap.", path: "/submit/", body });
}

function llms() {
  return `# T3 Swap

> A community shelf of T3 Code custom frontends and UI components. Each listing changes only T3 Code's web UI and can be loaded with View → Use Custom Frontend in the desktop app. Fetch a listing's Markdown link for step-by-step apply instructions written for coding agents.

How custom frontends work: ${DOCS}
Safety: a custom frontend runs with the user's T3 Code permissions. Read each diff before building it and tell the user if it reaches outside the web UI.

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
  if (slugs.has(l.slug)) throw new Error(`duplicate slug ${l.slug}`);
  slugs.add(l.slug);
  for (const k of ["title", "author", "kind", "summary", "features", "install", "baseVersion", "lastUpdated"]) {
    if (l[k] === undefined) throw new Error(`${l.slug}: missing ${k}`);
  }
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
console.log(`Built ${listings.length} listings → dist/ (${SITE})`);
