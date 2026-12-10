// Copy buttons, shelf filters, the submit form and the hero nebula. No dependencies.

// Hero: a pixel-mosaic nebula like the launch video. Clouds drift slowly and cells twinkle.
// Still under prefers-reduced-motion; paused when the hero is offscreen or the tab is hidden.
const nebula = document.querySelector(".nebula");
if (nebula) {
  const ctx = nebula.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Hashed value noise on an infinite lattice, so the clouds can drift forever without seams.
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), sx = x - ix, sy = y - iy;
    const ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a + (d - c - b + a) * ux) * uy;
  };
  const LEVELS = 12;
  const colors = Array.from({ length: LEVELS }, (_, i) => {
    const k = (i + 0.5) / LEVELS;
    return `rgba(${Math.round(70 + k * 70)}, ${Math.round(60 + k * 50)}, ${Math.round(170 + k * 80)}, ${(0.35 + k * 0.5).toFixed(2)})`;
  });
  let w = 0, h = 0, dpr = 1, cell = 7, cols = 0, rows = 0, phase = [], band = [], stars = [];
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
    const G = 9, dx = t * 0.045, dy = t * 0.012;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (band[i] < 0.12) continue;
        const nx = c / cols, ny = r / rows;
        const n = noise(nx * G + dx, ny * G + dy) * 0.7 + noise(nx * G * 2.3 - dx * 1.6, ny * G * 2.3 + dy) * 0.3;
        const v = n * band[i] * (0.86 + 0.14 * Math.sin(t * 1.4 + phase[i]));
        if (v < 0.16) continue;
        buckets[Math.min(LEVELS - 1, Math.floor(((v - 0.16) / 0.6) * LEVELS))].push(c * cell, r * cell);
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
  new ResizeObserver(() => { layout(); draw(performance.now() / 1000 * !still); run(); }).observe(nebula);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); }).observe(nebula);
  document.addEventListener("visibilitychange", run);
}
const flash = (btn, text = "Copied") => {
  const label = btn.innerHTML;
  btn.classList.add("copied");
  btn.textContent = text;
  setTimeout(() => {
    btn.classList.remove("copied");
    btn.innerHTML = label;
  }, 1600);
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

// Shelf: one kind filter plus free-text search.
const grid = document.querySelector("[data-grid]");
if (grid) {
  const cards = [...grid.querySelectorAll(".card")];
  const empty = document.querySelector("[data-empty]");
  const search = document.querySelector("[data-search]");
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
  document.querySelectorAll("[data-filter]").forEach((chip) =>
    chip.addEventListener("click", () => {
      kind = chip.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((c) => {
        c.classList.toggle("on", c === chip);
        c.setAttribute("aria-pressed", String(c === chip));
      });
      apply();
    }),
  );
  search.addEventListener("input", apply);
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
