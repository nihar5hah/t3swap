// The hero nebula, dot-matrix glyphs, the nav island, reveals, copy buttons, shelf filters and the submit form. No dependencies.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Hashes: one for lattice noise, one for strings (a listing's slug picks its glyph).
const hash = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const hashText = (s) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;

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

// Six 7×7 looks for listings with no screenshot yet. A listing's slug picks the look, mirror, phase and tempo.
const wave = (x) => 0.5 - 0.5 * Math.cos(2 * Math.PI * x);
const LOOKS = [
  (r, c, t) => wave(t - Math.hypot(r - 3, c - 3) * 0.16), // ripple out from the centre
  (r, c, t) => { const d = ((t + ((c * 37) % 7) / 7) % 1) * 10 - r; return d >= 0 && d < 4 ? 1 - d / 4 : 0; }, // rain
  (r, c, t) => { if (Math.hypot(r - 3, c - 3) > 3.3) return -1; const a = Math.atan2(r - 3, c - 3) - 2 * Math.PI * t; return Math.exp(-(Math.atan2(Math.sin(a), Math.cos(a)) ** 2) / 0.3); }, // radar sweep
  (r, c, t) => { const m = Math.abs(r - 3) + Math.abs(c - 3); return m > 3 ? -1 : wave(t + m * 0.14); }, // diamond breathing inward
  (r, c, t) => wave(t - (r + c) * 0.08), // diagonal wave
  (r, c, t) => (6 - r <= 3 + 3 * Math.sin(2 * Math.PI * (t + c * 0.17)) ? 1 - (6 - r) * 0.1 : 0), // level bars
];
document.querySelectorAll("[data-dm]").forEach((el) => {
  const h = hashText(el.dataset.dm), look = LOOKS[h % LOOKS.length], flip = (h >> 3) & 1, shift = (h % 97) / 97, large = "dmLarge" in el.dataset;
  const grid = dotMatrix(el, (r, c, t) => look(r, flip ? 6 - c : c, (t + shift) % 1), { cols: 7, dot: large ? 12 : 8, gap: large ? 8 : 5, ms: 1500 + (h % 5) * 140, levels: [0.12, 1] });
  // Hovering the card wakes its glyph up.
  const card = el.closest(".card");
  card?.addEventListener("pointerenter", () => { grid.speed = 2.4; });
  card?.addEventListener("pointerleave", () => { grid.speed = 1; });
});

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
  const grid = document.querySelector("[data-grid]");
  const columns = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 1;
  grid?.querySelectorAll(".card").forEach((card, i) => card.style.setProperty("--k", i % columns));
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

// --- Shelf: one kind filter plus free-text search. A pill slides to the chosen chip and the grid morphs.
const grid = document.querySelector("[data-grid]");
if (grid) {
  const cards = [...grid.querySelectorAll(".card")];
  const empty = document.querySelector("[data-empty]");
  const search = document.querySelector("[data-search]");
  const chips = [...document.querySelectorAll("[data-filter]")];
  const pill = document.querySelector(".chip-pill");
  let kind = "all";
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const card of cards) {
      const visible = (kind === "all" || card.dataset.kind === kind) && (!q || card.dataset.text.includes(q));
      card.hidden = !visible;
      if (visible) shown += 1;
    }
    empty.hidden = shown > 0;
  };
  const place = (chip) => {
    pill.parentElement.style.setProperty("--x", `${chip.offsetLeft}px`);
    pill.parentElement.style.setProperty("--w", `${chip.offsetWidth}px`);
  };
  // Put the pill under the current chip without animating (first paint, font load, resize).
  const snap = () => {
    pill.style.transition = "none";
    place(chips.find((chip) => chip.classList.contains("on")));
    void pill.offsetWidth;
    pill.style.transition = "";
  };
  for (const chip of chips) {
    chip.addEventListener("click", () => {
      kind = chip.dataset.filter;
      for (const c of chips) {
        c.classList.toggle("on", c === chip);
        c.setAttribute("aria-pressed", String(c === chip));
      }
      place(chip);
      if (!document.startViewTransition || calm.matches) return apply();
      // Staying cards glide to their new places; .vt-filter swaps the page slide for the card animations.
      document.documentElement.classList.add("vt-filter");
      document.startViewTransition(apply).finished.finally(() => document.documentElement.classList.remove("vt-filter"));
    });
  }
  // Search applies at once: a view transition per keystroke would block clicks while it runs.
  search.addEventListener("input", apply);
  snap();
  document.fonts.ready.then(snap);
  addEventListener("resize", snap);
  // The filter row turns into a floating toolbar while it is stuck under the bar.
  const filters = document.querySelector(".filters"), mark = document.createElement("div");
  filters.before(mark);
  new IntersectionObserver(([e]) => filters.classList.toggle("stuck", !e.isIntersecting && e.boundingClientRect.top < 100), { rootMargin: "-73px 0px 0px 0px" }).observe(mark);
}

// Submit: build a listing from the form and open it as a prefilled GitHub issue.
const form = document.querySelector("[data-submit-form]");
if (form) {
  const status = form.querySelector("[data-form-status]");
  const listing = () => {
    const f = new FormData(form);
    const get = (k) => String(f.get(k) ?? "").trim();
    return {
      title: get("title"),
      author: get("author").replace(/^@/, ""),
      kind: get("kind"),
      summary: get("summary"),
      install: { type: "branch", repo: get("repo").replace(/\/$/, ""), branch: get("branch") },
      baseVersion: get("base"),
      notes: get("notes") ? [get("notes")] : [],
    };
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const l = listing();
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(l.install.repo)) {
      status.textContent = "Use a GitHub repository URL, like https://github.com/you/t3code.";
      return;
    }
    const body = `A new listing for T3 Swap.\n\n\`\`\`json\n${JSON.stringify(l, null, 2)}\n\`\`\`\n\n- [ ] Changes only the web UI\n- [ ] Applies on the T3 Code version above`;
    const url = `https://github.com/${form.dataset.repo}/issues/new?title=${encodeURIComponent(`Listing: ${l.title}`)}&body=${encodeURIComponent(body)}&labels=listing`;
    window.open(url, "_blank", "noopener");
    status.textContent = "Opened GitHub in a new tab. Submit the issue there.";
  });
  form.querySelector("[data-copy-form]").addEventListener("click", (event) => {
    if (!form.reportValidity()) return;
    copy(JSON.stringify(listing(), null, 2), event.currentTarget);
  });
}
