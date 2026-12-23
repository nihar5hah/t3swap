// The hero nebula, dot-matrix glyphs, the nav island, reveals, copy buttons, the shelf's search and topics, and the share form. No dependencies.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Lattice hash for the nebula's noise.
const hash = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// --- Hero: a pixel-mosaic nebula like the launch video. Clouds drift, cells twinkle, and the cells
// under the pointer light up; a click sends a ring through them.
// Still under prefers-reduced-motion; paused when the hero is offscreen or the tab is hidden.
const nebula = document.querySelector(".nebula");
if (nebula) {
  const ctx = nebula.getContext("2d");
  const still = calm.matches;
  // Hashed value noise on an infinite lattice, so the clouds can drift forever without seams.
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), sx = x - ix, sy = y - iy;
    const ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a + (d - c - b + a) * ux) * uy;
  };
  const LEVELS = 12;
  const colors = Array.from({ length: LEVELS }, (_, i) => {
    const k = (i + 0.5) / LEVELS;
    return `rgba(${Math.round(70 + k * 90)}, ${Math.round(60 + k * 70)}, ${Math.round(170 + k * 85)}, ${(0.35 + k * 0.6).toFixed(2)})`;
  });
  let w = 0, h = 0, dpr = 1, cell = 7, cols = 0, rows = 0, phase = [], band = [], stars = [];
  // Pointer: where it is (canvas px), how strongly it glows (eased), and the rings from clicks.
  let px = 0, py = 0, glow = 0, wanted = 0, rings = [];
  const layout = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = nebula.width = Math.round(nebula.clientWidth * dpr);
    h = nebula.height = Math.round(nebula.clientHeight * dpr);
    cell = 7 * dpr;
    cols = Math.ceil(w / cell);
    rows = Math.ceil(h / cell);
    phase = Float32Array.from({ length: cols * rows }, (_, i) => hash(i, 7) * Math.PI * 2);
    // A diagonal band of clouds across the top, fading toward the bottom.
    band = Float32Array.from({ length: cols * rows }, (_, i) => {
      const nx = (i % cols) / cols, ny = Math.floor(i / cols) / rows;
      return Math.exp(-(((ny - 0.32 + (nx - 0.5) * 0.35) / 0.32) ** 2));
    });
    stars = Array.from({ length: Math.round((w * h) / 9000) }, (_, i) => [hash(i, 1) * w, hash(i, 2) * h, hash(i, 3), hash(i, 4) * 6.28]);
  };
  const draw = (t) => {
    ctx.clearRect(0, 0, w, h);
    const buckets = Array.from({ length: LEVELS }, () => []);
    const G = 9, dx = t * 0.045, dy = t * 0.012, reach = 2 * (150 * dpr) ** 2;
    glow += (wanted - glow) * 0.1;
    rings = rings.filter((ring) => t - ring.t < 1.4);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x = c * cell, y = r * cell;
        let lit = glow > 0.01 ? glow * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / reach) : 0;
        for (const ring of rings) {
          const age = t - ring.t, off = (Math.hypot(x - ring.x, y - ring.y) - age * 520 * dpr) / (28 * dpr);
          lit += Math.exp(-off * off) * (1 - age / 1.4);
        }
        if (band[i] < 0.12 && lit < 0.04) continue;
        const nx = c / cols, ny = r / rows;
        const n = noise(nx * G + dx, ny * G + dy) * 0.7 + noise(nx * G * 2.3 - dx * 1.6, ny * G * 2.3 + dy) * 0.3;
        const v = n * band[i] * (0.86 + 0.14 * Math.sin(t * 1.4 + phase[i])) + lit * (0.2 + 0.55 * n);
        if (v < 0.16) continue;
        buckets[Math.min(LEVELS - 1, Math.floor(((v - 0.16) / 0.6) * LEVELS))].push(x, y);
      }
    }
    const inset = dpr, size = cell - 2 * dpr;
    buckets.forEach((cells, level) => {
      if (!cells.length) return;
      ctx.fillStyle = colors[level];
      ctx.beginPath();
      for (let j = 0; j < cells.length; j += 2) ctx.rect(cells[j] + inset, cells[j + 1] + inset, size, size);
      ctx.fill();
    });
    for (const [x, y, a, p] of stars) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.2 + a * 0.6 * (0.6 + 0.4 * Math.sin(t * 0.9 + p))).toFixed(2)})`;
      ctx.fillRect(x, y, 2 * dpr, 2 * dpr);
    }
  };
  // ~30fps is plenty for a slow drift and halves the work.
  let raf = 0, last = 0, visible = true;
  const tick = (ms) => {
    raf = requestAnimationFrame(tick);
    if (ms - last < 33) return;
    last = ms;
    draw(ms / 1000);
  };
  const run = () => {
    cancelAnimationFrame(raf);
    if (still) return draw(0);
    if (visible && !document.hidden) raf = requestAnimationFrame(tick);
  };
  new ResizeObserver(() => { layout(); draw((performance.now() / 1000) * !still); run(); }).observe(nebula);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(nebula);
  document.addEventListener("visibilitychange", run);
  if (!still) {
    const hero = nebula.parentElement;
    const at = (e) => {
      const box = nebula.getBoundingClientRect();
      return [(e.clientX - box.left) * dpr, (e.clientY - box.top) * dpr];
    };
    hero.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { [px, py] = at(e); wanted = 1; } });
    hero.addEventListener("pointerleave", () => { wanted = 0; });
    hero.addEventListener("pointerdown", (e) => { const [x, y] = at(e); rings.push({ x, y, t: performance.now() / 1000 }); });
  }
}

// --- Dot matrix: fills el with a cols×rows grid of square dots. fn(row, col, t) gives 0..1 for loop phase t,
// or a negative number to hide a cell. Pauses offscreen; draws one still frame under reduced motion.
// ponytail: one inline opacity write per dot per frame. Fine for a dozen small grids; with 50+ live grids,
// move the patterns to CSS keyframes with a per-dot animation-delay.
function dotMatrix(el, fn, { cols = 5, rows = cols, dot = 5, gap = 2, ms = 1500, levels = [0.16, 1] } = {}) {
  const [lo, hi] = levels;
  el.style.cssText += `;display:inline-grid;grid-template-columns:repeat(${cols},${dot}px);gap:${gap}px`;
  const dots = Array.from({ length: cols * rows }, () => {
    const d = el.appendChild(document.createElement("i"));
    d.style.cssText = `width:${dot}px;height:${dot}px;background:currentColor;border-radius:1px`;
    return d;
  });
  const draw = (t) => dots.forEach((d, i) => {
    const v = fn(Math.floor(i / cols), i % cols, t);
    d.style.opacity = v < 0 ? 0 : (lo + Math.min(1, v) * (hi - lo)).toFixed(3);
  });
  const api = { speed: 1 };
  let raf = 0, last = 0, acc = 0, seen = false;
  const tick = (now) => { acc += (now - (last || now)) * api.speed; last = now; draw((acc / ms) % 1); raf = requestAnimationFrame(tick); };
  const sync = () => {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if (calm.matches) draw(0.3);
    else if (seen) raf = requestAnimationFrame(tick);
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { rootMargin: "150px" }).observe(el);
  calm.addEventListener("change", sync);
  draw(0.3);
  return api;
}

// No screenshot yet: the text "T3" as a dot matrix, with a light sweeping across it. One loader for every listing.
const T3 = ["#####.####.", "..#.......#", "..#.......#", "..#....###.", "..#.......#", "..#.......#", "..#...####."];
const noShot = (el) => {
  const large = "dmLarge" in el.dataset;
  const grid = dotMatrix(el, (r, c, t) => (T3[r][c] !== "#" ? 0 : 0.5 + 0.5 * Math.exp(-((c + r * 0.6 - (t * 24 - 5)) ** 2) / 5)), { cols: 11, rows: 7, dot: large ? 11 : 7, gap: large ? 6 : 4, ms: 2200, levels: [0.05, 1] });
  // Hovering the card speeds the sweep up.
  const card = el.closest(".card");
  card?.addEventListener("pointerenter", () => { grid.speed = 2.2; });
  card?.addEventListener("pointerleave", () => { grid.speed = 1; });
};
document.querySelectorAll("[data-dm]").forEach(noShot);

// Empty search: a dot magnifier with a glint passing over it.
const LENS = [".#####...", "#.....#..", "#.....#..", "#.....#..", "#.....#..", ".#####...", "......#..", ".......#.", "........#"];
document.querySelectorAll("[data-dm-lens]").forEach((el) =>
  dotMatrix(el, (r, c, t) => (LENS[r][c] !== "#" ? 0 : 0.3 + 0.7 * Math.exp(-((r + c - (t * 24 - 4)) ** 2) / 3)), { cols: 9, dot: 6, gap: 4, ms: 1800, levels: [0.08, 1] }),
);

// Section rails: 2px dots on a 9px pitch, with a light running along them.
// ponytail: the dot count is fixed at load; a resize keeps the old count until the next visit.
document.querySelectorAll(".rail b").forEach((el) => {
  const cols = Math.floor(el.parentElement.clientWidth / 9);
  if (cols > 0) dotMatrix(el, (r, c, t) => { const d = (((t * cols - c) % cols) + cols) % cols; return d < 12 ? 1 - d / 12 : 0; }, { cols, rows: 1, dot: 2, gap: 7, ms: cols * 45, levels: [0.16, 1] });
});

// --- Bar: glass arrives after the first scroll. The island's pill follows the pointer and rests on the section in view.
const bar = document.querySelector(".bar");
if (bar) {
  const glass = () => bar.classList.toggle("scrolled", scrollY > 24);
  addEventListener("scroll", glass, { passive: true });
  glass();
  const island = bar.querySelector(".island"), links = [...island.querySelectorAll("a")];
  const put = (link) => {
    island.style.setProperty("--o", link ? 1 : 0);
    if (!link) return;
    island.style.setProperty("--x", `${link.offsetLeft}px`);
    island.style.setProperty("--w", `${link.offsetWidth}px`);
  };
  const rest = () => put(island.querySelector("[aria-current]"));
  for (const link of links) {
    link.addEventListener("pointerenter", () => put(link));
    link.addEventListener("focus", () => put(link));
    link.addEventListener("blur", rest);
  }
  island.addEventListener("pointerleave", rest);
  // The section crossing the middle of the screen is the current one.
  const inView = new Set();
  const spy = new IntersectionObserver((entries) => {
    for (const e of entries) inView[e.isIntersecting ? "add" : "delete"](e.target.id);
    for (const link of links) link.toggleAttribute("aria-current", inView.has(link.hash.slice(1)));
    if (!island.matches(":hover")) rest();
  }, { rootMargin: "-45% 0px -50% 0px" });
  for (const link of links) {
    const section = document.getElementById(link.hash.slice(1));
    if (section) spy.observe(section);
  }
}

// --- Reveal: cards and section blocks rise in once, the first time they enter the view.
{
  for (const grid of document.querySelectorAll("[data-grid], [data-spot], [data-more]")) {
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    grid.querySelectorAll(".card").forEach((card, i) => card.style.setProperty("--k", i % columns));
  }
  const reveal = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      reveal.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -6% 0px" });
  document.documentElement.classList.add("js");
  document.querySelectorAll(".card, .rv").forEach((el) => reveal.observe(el));
}

// --- Headline: the pixel phrase swaps its letters in, once on load and again when the headline is hovered.
const GLYPHS = "abcdefghjkmnpqrstuvwxyz0123456789#/<>+=";
document.querySelectorAll("[data-scramble]").forEach((el) => {
  const text = el.textContent;
  let timer = 0;
  const play = () => {
    if (timer || calm.matches) return;
    let frame = 0;
    timer = setInterval(() => {
      const settled = frame++ / 3;
      el.textContent = [...text].map((ch, i) => (ch === " " || i < settled ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join("");
      if (settled >= text.length) { clearInterval(timer); timer = 0; }
    }, 32);
  };
  setTimeout(play, 380);
  el.closest("h1")?.addEventListener("pointerenter", play);
});

// --- Copy buttons: the icon turns into a check and the label rolls up to "Copied".
const copyStatus = document.querySelector("[data-copy-status]");
const flash = (btn, text = "Copied") => {
  const done = btn.querySelector(".roll > span + span");
  if (done) done.textContent = text;
  if (copyStatus) copyStatus.textContent = text;
  btn.classList.add("done");
  clearTimeout(btn.flashTimer);
  btn.flashTimer = setTimeout(() => btn.classList.remove("done"), 1600);
};

async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    flash(btn);
  } catch {
    // Clipboard blocked (insecure context or permissions): select the text for a manual copy.
    flash(btn, "Press ⌘C");
    const area = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(area);
    area.select();
    setTimeout(() => area.remove(), 1600);
  }
}

document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-copy], [data-copy-text]");
  if (!btn) return;
  event.preventDefault();
  if (btn.dataset.copyText) return copy(btn.dataset.copyText, btn);
  const source = document.getElementById(btn.dataset.copy);
  if (!source) return;
  copy(source.tagName === "TEMPLATE" ? source.content.textContent : source.textContent, btn);
});

// --- Storage that may be blocked or empty: a remembered shelf and your submissions are conveniences.
const load = (store, key) => { try { return JSON.parse(store().getItem(key)); } catch { return null; } };
const keep = (store, key, value) => { try { store().setItem(key, JSON.stringify(value)); } catch {} };
const session = () => sessionStorage, local = () => localStorage;

// --- Dates: "22 Dec" reads "3 days ago" for two weeks.
const daysAgo = (date) => Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 864e5));
for (const t of document.querySelectorAll("[data-ago]")) {
  const n = daysAgo(t.dateTime);
  if (n < 14) t.textContent = n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}

// --- Shelf: search, one topic and a sort order. They live in the address, so a view can be shared and the back button
// returns to it.
const grid = document.querySelector("[data-grid]");
if (grid) {
  const SHOWN = 12, SPOTS_SHOWN = 6;
  const $ = (name) => document.querySelector(`[data-${name}]`);
  const [search, sort, empty, found, more, spots, spotAll] = ["search", "sort", "empty", "found", "all", "spot", "spot-all"].map($), everywhere = $("everywhere");
  const chips = [...document.querySelectorAll("[data-topic]")];
  const cards = [...grid.children];
  const spotted = [...spots.children];
  const everything = found.textContent;
  let topic = "", all = false, allSpots = false;

  // New: on the shelf for less than a week.
  const fresh = cards.filter((card) => daysAgo(card.dataset.added) < 7);
  for (const card of fresh) card.querySelector(".pv").append(Object.assign(document.createElement("span"), { className: "badge", textContent: "New" }));
  const newChip = chips.find((chip) => chip.dataset.topic === "new");
  newChip.hidden = !fresh.length;
  newChip.querySelector("i").textContent = fresh.length;

  const inTopic = (card) => !topic || (topic === "new" ? fresh.includes(card) : card.dataset.topics.split(" ").includes(topic));
  // The fewest files to merge first. The ones a script couldn't try come last: some need one exact version or an account.
  const effort = (card) => (card.dataset.conflicts === "" ? Infinity : Number(card.dataset.conflicts));
  const orders = { new: () => 0, updated: (a, b) => b.dataset.updated.localeCompare(a.dataset.updated), easy: (a, b) => effort(a) - effort(b) || 0 };

  const apply = () => {
    const q = search.value.trim().toLowerCase();
    // "sidebars" finds "sidebar".
    const words = q.split(/\s+/).map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));
    const score = (card) => words.filter((word) => card.dataset.text.includes(word)).length;
    const hasAll = (card) => score(card) === words.length;
    const matches = cards.filter(hasAll);
    let hits = matches.filter(inTopic);
    // Nothing has every word, in any topic: show the cards that have most of them.
    const close = !matches.length && words.length > 1 ? cards.filter((card) => inTopic(card) && score(card)) : [];
    hits = hits.length ? hits : close;
    hits.sort((a, b) => score(b) - score(a) || orders[sort.value](a, b));
    const narrowed = !!(q || topic);
    const shown = new Set(narrowed || all ? hits : hits.slice(0, SHOWN));
    grid.append(...hits);
    for (const card of cards) card.hidden = !shown.has(card);
    more.hidden = shown.size === hits.length;
    empty.hidden = hits.length > 0;
    everywhere.hidden = !(topic && matches.length);
    everywhere.textContent = `Show ${matches.length} in all topics`;
    // Spotted builds have no topics, so only a search narrows them.
    const ideas = spotted.filter(hasAll).length;
    spotted.forEach((card, i) => { card.hidden = !hasAll(card) || (!q && !allSpots && i >= SPOTS_SHOWN); });
    spots.closest("section").hidden = ideas === 0;
    spotAll.hidden = !!q || allSpots || ideas <= SPOTS_SHOWN;
    const order = { new: "", updated: ", latest update first", easy: ", easiest to install first" }[sort.value];
    found.textContent = [
      !narrowed ? `${everything}${order}.` : !hits.length ? "No listing matches that." : close.length ? "No listing has all those words. These come closest." : `${hits.length} of ${cards.length} listings${order}.`,
      q && ideas ? `${ideas} spotted build${ideas === 1 ? "" : "s"} with no code ${ideas === 1 ? "matches" : "match"}, further down.` : "",
    ].join(" ").trim();
  };
  const remember = () => {
    const at = new URLSearchParams();
    if (search.value.trim()) at.set("q", search.value.trim());
    if (topic) at.set("topic", topic);
    if (sort.value !== "new") at.set("sort", sort.value);
    if (all) at.set("all", "1");
    const query = String(at) ? `?${at}` : ""; // not .size: Safari 16 has none
    history.replaceState(history.state, "", `${location.pathname}${query}${location.hash}`);
    keep(session, "shelf", query);
  };

  // One pill slides to the chosen chip. `snap` puts it there without the slide (first paint, font load, resize).
  const row = document.querySelector(".chips"), pill = Object.assign(document.createElement("span"), { className: "chip-pill" });
  pill.setAttribute("aria-hidden", "true");
  row.prepend(pill);
  const place = () => {
    const chip = chips.find((c) => c.dataset.topic === topic);
    row.style.setProperty("--x", `${chip.offsetLeft}px`);
    row.style.setProperty("--w", `${chip.offsetWidth}px`);
    row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: calm.matches ? "auto" : "smooth" });
  };
  const snap = () => { pill.style.transition = "none"; place(); void pill.offsetWidth; pill.style.transition = ""; };
  const choose = (next) => {
    topic = chips.some((c) => c.dataset.topic === next && !c.hidden) ? next : "";
    for (const c of chips) {
      c.classList.toggle("on", c.dataset.topic === topic);
      c.setAttribute("aria-pressed", String(c.dataset.topic === topic));
    }
    place();
  };
  // Staying cards glide to their new places; .vt-filter swaps the page slide for the card animations.
  const morph = () => {
    remember();
    if (!document.startViewTransition || calm.matches) return apply();
    document.documentElement.classList.add("vt-filter");
    document.startViewTransition(apply).finished.finally(() => document.documentElement.classList.remove("vt-filter"));
  };
  // A choice made far down the page starts again at the top of the results.
  const top = () => { if (filters.classList.contains("stuck")) mark.scrollIntoView({ behavior: "instant" }); };

  for (const chip of chips) chip.addEventListener("click", () => { choose(chip.dataset.topic === topic ? "" : chip.dataset.topic); top(); morph(); });
  sort.addEventListener("change", () => { top(); morph(); });
  more.addEventListener("click", () => {
    const next = [...grid.children].find((card) => card.hidden);
    all = true;
    remember();
    apply();
    next?.querySelector(".card-link").focus({ preventScroll: true });
  });
  // Search applies at once: a view transition per keystroke would block clicks while it runs.
  let wait = 0;
  search.addEventListener("input", () => { top(); apply(); clearTimeout(wait); wait = setTimeout(remember, 300); });
  $("clear").addEventListener("click", () => { search.value = ""; choose(""); remember(); apply(); search.focus(); });
  addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    search.focus();
  });
  everywhere.addEventListener("click", () => { choose(""); morph(); search.focus({ preventScroll: true }); });
  spotAll.addEventListener("click", () => {
    allSpots = true;
    apply();
    spotted[SPOTS_SHOWN].querySelector(".card-link").focus({ preventScroll: true });
  });

  // The search row turns into a floating toolbar while it is stuck under the bar.
  // (A scroll check, not an observer: a jump from below the row to above it never crosses the viewport.)
  const filters = document.querySelector("[data-filters]"), mark = document.createElement("div");
  mark.className = "filters-mark";
  filters.before(mark);
  const stick = () => filters.classList.toggle("stuck", mark.getBoundingClientRect().top < 65);
  addEventListener("scroll", stick, { passive: true });
  stick();

  // The view the address describes: on load, and when the back button changes the address.
  const restore = () => {
    const at = new URLSearchParams(location.search);
    search.value = at.get("q") ?? "";
    sort.value = Object.hasOwn(orders, at.get("sort") ?? "") ? at.get("sort") : "new";
    all = at.has("all");
    choose(at.get("topic") ?? "");
    snap();
    apply();
    keep(session, "shelf", location.search);
  };
  restore();
  addEventListener("popstate", restore);
  document.fonts.ready.then(snap);
  addEventListener("resize", snap);
}
// A listing's "All frontends" link goes back to the shelf as you left it.
{
  const back = document.querySelector("[data-back]"), shelf = load(session, "shelf");
  if (back && typeof shelf === "string" && shelf.startsWith("?")) back.href = `/${shelf}#shelf`;
}

// Phones can pass the page on to a computer.
for (const button of document.querySelectorAll("[data-share]")) {
  button.hidden = !navigator.share;
  button.addEventListener("click", () => navigator.share({ title: document.title, url: location.href }).catch(() => {}));
}

// --- Share a frontend: check the link, show the card, publish it, then follow it until it is live or answered.
const form = document.querySelector("[data-submit-form]");
if (form) {
  const status = document.querySelector("[data-form-status]");
  const draft = document.querySelector("[data-draft]");
  const part = (name) => draft.querySelector(`[data-draft-${name}]`);
  const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
  const reach = (el) => { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest", behavior: calm.matches ? "instant" : "smooth" }); };
  // A message with reasons and buttons. An action is a link ({ text, href }) or a button ({ text, run }). It takes the focus
  // when there is something to do, so nobody is left on a button that is gone.
  const say = (state, title, lines = [], actions = []) => {
    status.dataset.state = state;
    status.replaceChildren(make("p", { className: "result-title", textContent: title }));
    if (lines.length) status.append(make("ul", {}, ...lines.map((textContent) => make("li", { textContent }))));
    if (actions.length) status.append(make("div", { className: "cta left" }, ...actions.map(({ text, href, run }, i) => (href ? make("a", { href, className: `btn btn-sm ${i ? "btn-o" : "btn-p"}`, textContent: text }) : make("button", { type: "button", className: `btn btn-sm ${i ? "btn-o" : "btn-p"}`, textContent: text, onclick: run })))));
    if (state !== "busy") reach(status);
  };
  const quiet = () => { status.replaceChildren(); delete status.dataset.state; };
  let links = null, seen = null, working = false;

  // Buttons stay focusable while it runs (aria-disabled, not disabled), and `working` stops a second request.
  const send = async (extra, doing) => {
    if (working) return null;
    const mark = (on) => { working = on; for (const b of document.querySelectorAll("main form button")) b.setAttribute("aria-disabled", String(on)); };
    mark(true);
    say("busy", doing);
    try {
      const res = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...links, ...extra }) });
      return await res.json();
    } catch {
      say("no", "Could not reach the checker. Please try again.");
      return null;
    } finally {
      mark(false);
    }
  };

  const check = async () => {
    if (working) return;
    links = Object.fromEntries(["github", "demo"].map((name) => [name, form.elements[name].value.trim()]));
    draft.hidden = true;
    if (!links.github && !links.demo) { say("no", "Paste a GitHub link, a demo post, or both."); return form.elements.github.focus(); }
    const r = await send({ preview: true }, links.github ? "Reading your repo on GitHub…" : "Looking at your link…");
    if (r) answer(r);
  };
  const publish = async (extra = {}) => {
    const r = await send(extra, "Publishing…");
    if (r) answer(r);
  };

  const answer = (r) => {
    if (r.listing) return show(r);
    draft.hidden = true;
    if (r.outcome === "accepted" || r.outcome === "updated") {
      form.reset();
      quiet();
      return follow({ kind: r.outcome, title: r.title, url: r.url, commit: r.commit, at: Date.now() });
    }
    if (r.outcome === "review") {
      if (r.preview) return say("review", "This one needs a closer look.", [...r.reasons, "Send it in and an AI agent reads it, usually within minutes. The answer shows up on this page."], [{ text: "Send it in", run: () => publish() }]);
      form.reset();
      quiet();
      return follow({ kind: "review", title: links.github.replace(/^https:\/\/(www\.)?github\.com\//, ""), id: r.id, at: Date.now() });
    }
    if (r.outcome === "spotted") {
      if (r.preview) return say("review", "There is no code link, so this is a suggestion for Spotted.", ["Spotted shows builds other people's agents can remake from a screenshot. It is picked by hand."], [{ text: "Suggest it", run: () => publish() }]);
      form.reset();
      return say("ok", "Thanks! It's on the list for Spotted.", ["When the code is on GitHub, paste that link and it can go on the shelf."]);
    }
    const branches = (r.branches ?? []).map((b) => ({
      text: `${b.branch} (${b.commits} commit${b.commits === 1 ? "" : "s"})`,
      run: () => { const [, owner, name] = /github\.com\/([^/]+)\/([^/?#]+)/.exec(links.github); form.elements.github.value = `https://github.com/${owner}/${name.replace(/\.git$/, "")}/tree/${b.branch}`; check(); },
    }));
    say("no", r.url ? "Good news: it's already here." : "Not yet. Here is why:", [...(r.reasons ?? [r.error ?? "Something went wrong."]), ...(branches.length ? ["These branches do have work on them. Is it one of these?"] : [])], [...(r.url ? [{ text: "Open its page", href: r.url }] : []), ...branches]);
  };

  // The card as it will look, with the title and text to pick from.
  const show = ({ listing: l, cover: image, moved, outcome }) => {
    seen = l;
    quiet();
    const pv = part("cover");
    pv.className = image ? "pv" : "pv pv-none";
    if (image) pv.replaceChildren(make("img", { src: `data:image/${image.type};base64,${image.data}`, alt: "" }));
    else {
      const dots = make("b");
      pv.replaceChildren(dots, make("span", { textContent: l.credit ? "Your picture shows after publishing" : "No picture found" }));
      noShot(dots);
    }
    part("by").textContent = `@${l.author}`;
    for (const [name, texts] of [["title", l.titles], ["summary", l.summaries]]) {
      const set = draft.querySelector(`[data-pick="${name}"]`);
      set.querySelectorAll("label").forEach((x) => x.remove());
      set.append(...texts.map((text) => make("label", { className: "radio" }, make("input", { type: "radio", name, value: text, checked: text === l[name] }), make("span", { textContent: text }))));
      part(name).textContent = l[name];
    }
    part("facts").textContent = `${moved ? "You pushed something newer since you checked, so this is the new card. " : ""}${l.commits} commit${l.commits === 1 ? "" : "s"} and ${l.files} file${l.files === 1 ? "" : "s"} on ${l.branch}, ${l.webOnly ? "all in the web UI" : "in the web UI and shared code"}. The prompt will install exactly this version (${l.commit.slice(0, 10)}).${image || l.credit ? "" : " For a picture, set a social preview on your repo or add a screenshot to your README, then check again."}`;
    draft.querySelector("button[type=submit]").textContent = outcome === "updated" ? "Update the listing" : "Put it on the shelf";
    draft.hidden = false;
    reach(draft.querySelector("h2"));
  };
  draft.addEventListener("change", (event) => { part(event.target.name).textContent = event.target.value; });
  draft.addEventListener("submit", (event) => {
    event.preventDefault();
    publish({ title: draft.elements.title.value, summary: draft.elements.summary.value, commit: seen.commit });
  });
  part("back").addEventListener("click", () => { draft.hidden = true; quiet(); form.elements.github.select(); });
  form.addEventListener("submit", (event) => { event.preventDefault(); check(); });
  // A link in the address fills the form: /submit/?github=github.com/you/t3code
  for (const name of ["github", "demo"]) form.elements[name].value = new URLSearchParams(location.search).get(name) ?? "";

  // Your submissions: kept in this browser, and followed until each is live or answered. Another tab may add to the list, so
  // it is read again before every change.
  const box = document.querySelector("[data-mine]");
  const id = (m) => m.url ?? m.id ?? m.title;
  const saved = () => { const list = load(local, "submissions"); return Array.isArray(list) ? list.filter((m) => m && typeof m.title === "string" && typeof m.at === "number") : []; };
  let mine = saved();
  const put = (entry, first) => {
    const others = saved().filter((m) => id(m) !== id(entry));
    mine = first ? [entry, ...others].slice(0, 10) : saved().map((m) => (id(m) === id(entry) ? entry : m));
    keep(local, "submissions", mine);
  };
  const paint = () => {
    box.hidden = !mine.length;
    box.querySelector("ul").replaceChildren(...mine.map((m) => {
      const live = m.done && (m.slug || m.kind !== "review") ? `/f/${m.slug ?? m.url.split("/")[2]}/` : null;
      const text = m.done ?? (m.kind === "review" ? (Date.now() - m.at > 15 * 60e3 ? "Still waiting for the AI agent. On a busy day this can take some hours." : "The AI agent is reading it. Usually a few minutes.")
        : Date.now() - m.at > 15 * 60e3 ? "This is taking longer than it should. It may still appear; if not, open an issue on GitHub."
        : m.kind === "updated" ? "Updating the page. About a minute." : "Building the site. About a minute.");
      const row = make("li", {}, make("b", { textContent: m.title }), make("p", { textContent: text }));
      row.dataset.state = !m.done ? "busy" : live ? "ok" : "no";
      if (live) {
        const page = new URL(live, location.origin).href;
        const share = `https://x.com/intent/post?${new URLSearchParams({ text: `${m.title}, a custom frontend for T3 Code. Copy the prompt and your agent installs it:`, url: page })}`;
        const link = make("button", { type: "button", className: "btn btn-o btn-sm copy" }, make("span", { className: "roll" }, make("span", { textContent: "Copy link" }), make("span", { textContent: "Copied" })));
        link.dataset.copyText = page;
        row.append(make("div", { className: "cta left" }, make("a", { href: live, className: "btn btn-p btn-sm", textContent: "Open its page" }), link, make("a", { href: share, className: "btn btn-o btn-sm", textContent: "Post it on X", rel: "noopener noreferrer", target: "_blank" })));
      }
      return row;
    }));
  };
  const follow = (entry) => {
    put(entry, true);
    paint();
    reach(box.querySelector("h2"));
    watch();
  };
  let timer = 0;
  const watch = async () => {
    clearTimeout(timer);
    mine = saved();
    const open = mine.filter((m) => !m.done);
    if (!open.length) return;
    const read = (path) => fetch(path, { cache: "no-store" }).then((r) => (r.ok ? r.text() : ""), () => "");
    let answers = {};
    if (open.some((m) => m.kind === "review")) try { answers = JSON.parse(await read("/answers.json")); } catch {}
    for (const m of open) {
      if (m.kind === "review") {
        const a = Object.hasOwn(answers, m.id ?? "") ? answers[m.id] : null;
        if (a?.outcome === "listed") put({ ...m, slug: a.slug, done: "On the shelf." });
        else if (a) put({ ...m, done: a.reason || "Not listed." });
      // The page an agent reads names the commit it installs, so this is the new version and not the old one.
      } else if ((await read(`${m.url.slice(0, -1)}.md`)).includes(m.commit)) put({ ...m, done: m.kind === "updated" ? "Updated." : "Live on the shelf." });
    }
    paint();
    timer = setTimeout(watch, mine.some((m) => !m.done && Date.now() - m.at < 15 * 60e3) ? 8000 : 60000);
  };
  addEventListener("storage", () => { mine = saved(); paint(); });
  paint();
  watch();
}
