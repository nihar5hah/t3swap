// Copy buttons, shelf filters, the submit form and the hero nebula. No dependencies.

// Hero: a pixel-mosaic nebula like the launch video. Seeded, so every visit looks the same.
const nebula = document.querySelector(".nebula");
if (nebula) {
  const draw = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = (nebula.width = Math.round(nebula.clientWidth * dpr));
    const h = (nebula.height = Math.round(nebula.clientHeight * dpr));
    const ctx = nebula.getContext("2d");
    let seed = 20261211;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Value noise on a coarse lattice, smoothed: soft clouds with dark gaps.
    const G = 9, lattice = Array.from({ length: (G + 2) * (G + 2) }, rnd);
    const at = (gx, gy) => lattice[gy * (G + 2) + gx];
    const noise = (x, y) => {
      const fx = x * G, fy = y * G, ix = Math.floor(fx), iy = Math.floor(fy);
      const sx = fx - ix, sy = fy - iy, ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * ux;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * ux;
      return top + (bottom - top) * uy;
    };
    const cell = 7 * dpr;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const nx = x / w, ny = y / h;
        // A diagonal band of clouds across the top, fading toward the bottom.
        const band = Math.exp(-(((ny - 0.32 + (nx - 0.5) * 0.35) / 0.32) ** 2));
        const v = (noise(nx, ny) * 0.7 + noise(nx * 2.3 % 1, ny * 2.3 % 1) * 0.3) * band * (0.82 + rnd() * 0.36);
        if (v < 0.16) continue;
        const k = Math.min(1, (v - 0.16) / 0.6);
        ctx.fillStyle = `rgba(${Math.round(70 + k * 70)}, ${Math.round(60 + k * 50)}, ${Math.round(170 + k * 80)}, ${0.35 + k * 0.5})`;
        ctx.fillRect(x + dpr, y + dpr, cell - 2 * dpr, cell - 2 * dpr);
      }
    }
    for (let i = 0; i < Math.round((w * h) / 9000); i++) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + rnd() * 0.6})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2 * dpr, 2 * dpr);
    }
  };
  let frame = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }).observe(nebula);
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
