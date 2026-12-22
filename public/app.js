// The hero nebula, dot-matrix glyphs, the nav island, reveals, copy buttons, shelf filters and the submit form. No dependencies.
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
document.querySelectorAll("[data-dm]").forEach((el) => {
  const large = "dmLarge" in el.dataset;
  const grid = dotMatrix(el, (r, c, t) => (T3[r][c] !== "#" ? 0 : 0.5 + 0.5 * Math.exp(-((c + r * 0.6 - (t * 24 - 5)) ** 2) / 5)), { cols: 11, rows: 7, dot: large ? 11 : 7, gap: large ? 6 : 4, ms: 2200, levels: [0.05, 1] });
  // Hovering the card speeds the sweep up.
  const card = el.closest(".card");
  card?.addEventListener("pointerenter", () => { grid.speed = 2.2; });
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
  for (const grid of document.querySelectorAll("[data-grid], [data-spot]")) {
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
      const visible = (kind === "all" || card.dataset.kind === kind) && q.split(/\s+/).every((word) => card.dataset.text.includes(word));
      card.hidden = !visible;
      if (visible) shown += 1;
    }
    empty.hidden = shown > 0;
    copyStatus.textContent = q ? `${shown} listing${shown === 1 ? "" : "s"}` : "";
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
  // (A scroll check, not an observer: a jump from below the row to above it never crosses the viewport.)
  const filters = document.querySelector(".filters"), mark = document.createElement("div");
  filters.before(mark);
  const stick = () => filters.classList.toggle("stuck", mark.getBoundingClientRect().top < 73);
  addEventListener("scroll", stick, { passive: true });
  stick();
}

// Share a frontend: send the links to the checker and show what it says.
const form = document.querySelector("[data-submit-form]");
if (form) {
  const status = form.querySelector("[data-form-status]");
  const button = form.querySelector("button[type=submit]");
  const say = (title, lines = [], link) => {
    status.replaceChildren();
    const head = document.createElement("p");
    head.className = "result-title";
    head.textContent = title;
    status.append(head);
    if (lines.length) {
      const list = document.createElement("ul");
      for (const line of lines) list.append(Object.assign(document.createElement("li"), { textContent: line }));
      status.append(list);
    }
    if (link) status.append(Object.assign(document.createElement("a"), { href: link.href, textContent: link.text, className: "btn btn-o btn-sm" }));
  };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    if (!String(data.get("github")).trim() && !String(data.get("demo")).trim()) {
      status.dataset.state = "no";
      say("Paste a GitHub link, a demo post, or both.");
      return;
    }
    button.disabled = true;
    status.dataset.state = "busy";
    say(String(data.get("github")).trim() ? "Checking your repo on GitHub…" : "Sending your demo…");
    try {
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ github: data.get("github"), demo: data.get("demo") }),
      });
      const r = await res.json();
      if (r.outcome === "accepted" || r.outcome === "updated") {
        status.dataset.state = "ok";
        say(`${r.outcome === "updated" ? "Updated" : "Accepted"}: ${r.title}`, [r.rebuilding ? "It will be live in about a minute." : "It will be live on the next deploy.", "Pushed something newer later? Submit the same link again."], { href: r.url, text: "Open its page" });
        form.reset();
      } else if (r.outcome === "review") {
        status.dataset.state = "review";
        say("Sent for a closer look.", [...r.reasons, "Nothing else to do. The answer is usually on our GitHub issues within a day or two."], { href: "https://github.com/nihar5hah/t3swap/issues?q=is%3Aissue+Submission", text: "Where the answer appears" });
        form.reset();
      } else if (r.outcome === "spotted") {
        status.dataset.state = "review";
        say("Thanks! Suggested for Spotted.", ["When the code is on GitHub, paste the link too and it can go on the shelf."]);
        form.reset();
      } else {
        status.dataset.state = "no";
        say("Not added. Here is why:", r.reasons ?? [r.error ?? "Something went wrong."]);
      }
    } catch {
      status.dataset.state = "no";
      say("Could not reach the checker. Please try again.");
    } finally {
      button.disabled = false;
    }
  });
}

// --- Spotted: show the first rows of builds, and the rest on request (without JS, all of them show).
{
  const grid = document.querySelector("[data-spot]");
  const all = document.querySelector("[data-spot-all]");
  if (grid && all) {
    grid.classList.add("clamped");
    all.hidden = false;
    all.addEventListener("click", () => {
      grid.classList.remove("clamped");
      all.parentElement.remove();
      grid.querySelector(".spot-more .card-link")?.focus({ preventScroll: true });
    });
  }
}
