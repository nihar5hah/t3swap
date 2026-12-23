// Trying themes on, the wall's search and filters, a theme's page, copy buttons and the share form. No dependencies.
// public/wear.js runs first and holds `worn`, WEAR and dressUp.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const root = document.documentElement;
const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };

// --- Storage that may be blocked or empty: a remembered theme, wall and your submissions are conveniences.
const load = (store, key) => { try { return JSON.parse(store().getItem(key)); } catch { return null; } };
const keep = (store, key, value) => { try { store().setItem(key, JSON.stringify(value)); } catch {} };
const session = () => sessionStorage, local = () => localStorage;

// --- Trying a theme on: the whole site takes its colors and keeps them. `worn` is { t: listing, v: look, m: mode, c: colors,
// name, look: its name when the listing has several, other: whether it has the other mode too }. The closet has every theme's colors and comes when first needed.
let closet = null, tags = null;
const openCloset = async () => {
  if (!closet) ({ themes: closet, tags } = await fetch("/wear.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  return closet;
};

// A circle cut out of square pixels, as a polygon. Used frame by frame, so the edge moves in whole cells.
function pixelDisc(x, y, r, cell) {
  const right = [], left = [], rows = Math.ceil(r / cell);
  for (let j = -rows; j < rows; j++) {
    const dy = (j + 0.5) * cell, half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)) / cell) * cell, a = y + j * cell, b = a + cell;
    right.push([x + half, a], [x + half, b]);
    left.push([x - half, a], [x - half, b]);
  }
  return `polygon(${[...right, ...left.reverse()].map(([p, q]) => `${p}px ${q}px`).join(",")})`;
}
let dressing = null;
async function dress(next, from) {
  if (next) {
    let theme;
    try { theme = (await openCloset())[next.t]; if (!theme) throw new Error("gone"); } catch { return say("Could not load that theme. Please try again."); }
    const [v, look, modes] = theme.looks.find(([id]) => id === next.v) ?? theme.looks[0];
    const m = modes[next.m] ? next.m : Object.keys(modes)[0];
    next = { ...next, v, m, c: modes[m], name: theme.name, look: theme.looks.length > 1 && look !== theme.name ? look : "", other: Object.keys(modes).length > 1 };
  }
  const put = () => {
    worn = next;
    dressUp(worn);
    keep(local, "t3swap-wear", worn);
    showWorn();
    say(worn ? `Wearing ${[worn.name, worn.look].filter(Boolean).join(", ")}` : "Back in this site's own colors");
  };
  if (!document.startViewTransition || calm.matches || document.hidden) return put();
  const box = from?.getBoundingClientRect(), x = box ? box.left + box.width / 2 : innerWidth / 2, y = box ? box.top + box.height / 2 : innerHeight;
  root.classList.add("dressing");
  const change = (dressing = document.startViewTransition(put));
  try {
    await change.ready;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 80, cell = Math.max(28, Math.round(innerWidth / 26)), N = 20;
    root.animate({ clipPath: Array.from({ length: N }, (_, i) => pixelDisc(x, y, cell + far * (i / (N - 1)) ** 1.35, cell)) }, { duration: 560, easing: "linear", pseudoElement: "::view-transition-new(root)" });
    await change.finished;
  } catch {} finally { if (dressing === change) root.classList.remove("dressing"); } // else the next one is running already
}
// `step`: how far along the themes to go; without it, to any other one.
async function flip(step, from) {
  try { await openCloset(); } catch { return say("Could not load the themes. Please try again."); }
  const all = Object.keys(closet), i = all.indexOf(worn?.t), t = all[(i + (step ?? 1 + Math.floor(Math.random() * (all.length - 1))) + all.length) % all.length];
  if (!step) from = (await spin(t)) ?? from;
  dress({ t }, from);
}
// The strip runs past the themes like a slot machine and stops at the one it picked.
let spinning = 0;
function spin(t) {
  const strip = $(".strip"), pick = $(`.strip [data-try="${t}"]`), turn = ++spinning;
  if (calm.matches || document.hidden || !pick) return null;
  const start = performance.now(), a = strip.scrollLeft, b = Math.max(0, Math.min(strip.scrollWidth - strip.clientWidth, pick.offsetLeft - (strip.clientWidth - pick.offsetWidth) / 2));
  return new Promise((done) => {
    const step = (now) => {
      if (turn !== spinning) return done(pick);
      const k = Math.min(1, (now - start) / 1100);
      strip.scrollLeft = a + (b - a) * (1 - (1 - k) ** 4);
      if (k < 1) requestAnimationFrame(step);
      else done(pick);
    };
    requestAnimationFrame(step);
  });
}
const isWorn = (b) => worn?.t === b.dataset.try && (!b.dataset.v || worn.v === b.dataset.v) && (!b.dataset.m || worn.m === b.dataset.m);
// Null in a browser without popovers, which doesn't know the selector either.
const openDrawer = () => (HTMLElement.prototype.showPopover ? $(".wardrobe:popover-open") : null);
const button = (act, props, ...children) => { const b = make("button", { type: "button", className: "btn", ...props }, ...children); b.dataset.do = act; return b; };
const MINI = { c: 0, s: 1, r: 3, t: 5, m: 6, a: 7 }; // as mini() in look.mjs
const thumb = (c) => { const i = make("i", { className: "mini" }); for (const k in MINI) i.style.setProperty(`--${k}`, c[MINI[k]]); return i; };
function showWorn() {
  $('meta[name="theme-color"]').content = worn?.c[0] ?? "#090714";
  document.body.classList.toggle("dressed", !!worn);
  let bar = $(".wearing");
  if (!worn) bar?.remove();
  else {
    const focused = bar?.contains(document.activeElement) && document.activeElement.dataset.do;
    if (!bar) (openDrawer() ?? document.body).append(bar = make("section", { className: "wearing", ariaLabel: "The theme this site is wearing" }));
    const other = worn.m === "dark" ? "light" : "dark", page = `/f/${worn.t}/`;
    bar.replaceChildren(
      button("prev", { className: "btn ar", ariaLabel: "Previous theme" }, "\u2190"),
      button("wardrobe", { className: "btn now", ariaLabel: `Wearing ${worn.name}. Choose another theme`, ariaHasPopup: "dialog" }, thumb(worn.c), make("span", {}, make("small", { textContent: worn.look || "Wearing" }), make("b", { textContent: worn.name }))),
      button("next", { className: "btn ar", ariaLabel: "Next theme" }, "\u2192"), make("hr"),
      ...(worn.other ? [button(other, {}, other === "light" ? "Light" : "Dark")] : []),
      ...(location.pathname === page ? [] : [make("a", { className: "btn btn-p", href: page, textContent: "Get it" })]),
      button("off", {}, "Take off"),
    );
    // The Dark button is the Light button after a press.
    if (focused) ($(`[data-do="${focused}"]`, bar) ?? $(`[data-do="${{ dark: "light", light: "dark" }[focused]}"]`, bar) ?? $(".now", bar)).focus();
  }
  for (const b of $$("[data-try]")) {
    const on = isWorn(b);
    b.setAttribute("aria-pressed", on);
    if (b.matches(".pick")) continue;
    b.dataset.say ??= b.textContent;
    b.textContent = on ? "Wearing it" : b.dataset.say;
  }
  // Keep the worn one in sight, on the strip only when the pointer is elsewhere: another theme would slide under it.
  $('.picks [aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  const pick = $('.strip [aria-pressed="true"]'), strip = pick?.parentElement;
  if (pick && !strip.matches(":hover") && (pick.offsetLeft < strip.scrollLeft || pick.offsetLeft + pick.offsetWidth > strip.scrollLeft + strip.clientWidth)) strip.scrollTo({ left: pick.offsetLeft - (strip.clientWidth - pick.offsetWidth) / 2, behavior: calm.matches ? "auto" : "smooth" });
  mirror();
  dispatchEvent(new Event("dressed"));
}
const inMode = (m) => (b) => dress({ ...(worn ?? { t: $(".strip .pick").dataset.try }), m }, b);
const ACTS = {
  prev: (b) => flip(-1, b), next: (b) => flip(1, b), surprise: (b) => flip(undefined, b), dark: inMode("dark"), light: inMode("light"), wardrobe,
  off: (b) => { const home = b.closest("[data-mirror]"); dress(null, b); (home ? $(".strip .pick") : $(".pick", openDrawer() ?? make("i")) ?? $(".brand")).focus({ preventScroll: true }); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-try], [data-do]");
  if (!b) return;
  if (b.dataset.try && e.detail > 1) return; // a double click would put it on and take it off again
  if (b.dataset.try) return dress(isWorn(b) ? null : { t: b.dataset.try, v: b.dataset.v, m: b.dataset.m }, b);
  ACTS[b.dataset.do](b);
});

// The big picture on the home page: the theme you point at, else the one you are wearing, else the one it opened with.
const glass = $("[data-mirror]"), asOpened = glass && [...glass.cloneNode(true).children];
let peek = null;
async function mirror() {
  if (!glass) return;
  if (!worn && !peek) {
    if (!$(".pic", glass).dataset.key) return; // still as it opened
    const old = $(".pic img", glass);
    glass.replaceChildren(...asOpened.map((x) => x.cloneNode(true)));
    return dither($(".pic", glass), old);
  }
  try { await openCloset(); } catch { return; }
  // Another press may have changed these meanwhile.
  const t = peek ?? worn?.t, theme = closet[t];
  if (!theme) return;
  const on = worn?.t === t, [id, look, modes] = (on && theme.looks.find(([v]) => v === worn.v)) || theme.looks[0], first = Object.keys(theme.looks[0][2])[0], m = on ? worn.m : first;
  // A screenshot shows one look, so any other look or mode is drawn.
  const shot = id === theme.looks[0][0] && m === first && theme.pic, pic = $(".pic", glass);
  const key = `${t} ${id} ${m}`, old = $("img", pic), next = shot ? make("img", { src: shot[0], width: shot[1], height: shot[2], alt: shot[3] }) : $("#tw").content.cloneNode(true);
  if (pic.dataset.key !== key) {
    pic.dataset.key = key;
    // The old picture stays until the new one is ready, for a second at most.
    if (shot) await Promise.race([next.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
    if (pic.dataset.key !== key || !pic.isConnected) return;
    WEAR.forEach((name, i) => pic.style.setProperty(name, modes[m][i])); // the drawing takes its colors from here
    pic.replaceChildren(next);
    dither(pic, old);
  }
  $("figcaption b", glass).textContent = theme.name;
  $("small", glass).textContent = `${on && worn.look ? `${look}. ` : ""}By ${theme.by}${shot ? "" : ". Drawn from its colors, not a screenshot"}`;
  $(".modes", glass).hidden = Object.keys(modes).length < 2;
  for (const b of $$(".modes button", glass)) b.setAttribute("aria-pressed", on && b.dataset.do === m);
  $('[data-do="off"]', glass).hidden = !on;
  Object.assign($("a", glass), { href: `/f/${t}/`, className: on ? "btn btn-p" : "btn" });
}

// One stop for the Tab key, arrow keys inside: for the strip and the wardrobe.
function rove(box) {
  box.addEventListener("focusin", (e) => { const b = e.target.closest(".pick"); if (b) for (const x of $$(".pick", box)) x.tabIndex = x === b ? 0 : -1; });
  box.addEventListener("keydown", (e) => {
    const all = $$(".pick", box), i = all.indexOf(e.target.closest(".pick"));
    if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
    const perRow = Math.max(1, all.filter((x) => x.offsetTop === all[0].offsetTop).length), step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow, Home: -i, End: all.length - 1 - i }[e.key];
    if (step === undefined || (perRow === all.length && /Up|Down/.test(e.key))) return;
    e.preventDefault();
    all[i + step]?.focus();
  });
}
const strip = $(".strip");
if (strip) {
  rove(strip);
  let wait = 0;
  const look = (t, after) => { clearTimeout(wait); wait = setTimeout(() => { if (peek !== t) { peek = t; mirror(); } }, after); };
  strip.addEventListener("pointerover", (e) => { const b = e.pointerType === "mouse" && e.target.closest(".pick"); if (b) look(b.dataset.try, 90); });
  strip.addEventListener("pointerleave", () => look(null, 160));
  strip.addEventListener("focusin", (e) => { if (e.target.matches(".pick:focus-visible")) look(e.target.dataset.try, 90); });
  strip.addEventListener("focusout", () => look(null, 160));
  for (const b of $$("[data-slide]")) b.addEventListener("click", () => strip.scrollBy({ left: b.dataset.slide * strip.clientWidth * 0.85, behavior: calm.matches ? "auto" : "smooth" }));
  // The picture has its own switches, so the bar at the bottom waits until you scroll away from it.
  new IntersectionObserver(([e]) => document.body.classList.toggle("at-mirror", e.intersectionRatio > 0.3), { threshold: [0, 0.3, 0.6] }).observe(glass);
}

// The wardrobe: every theme, with a search and filters, in a drawer over the bottom of any page. The page stays in sight, so
// you see each one on the site as you press it.
async function wardrobe() {
  if (!HTMLElement.prototype.showPopover) return void (location.href = "/?kind=theme#wall");
  try { await openCloset(); } catch { return say("Could not load the themes. Please try again."); }
  let drawer = $(".wardrobe");
  if (!drawer) {
    const find = make("input", { type: "search", placeholder: "Find a theme", autocomplete: "off", spellcheck: false, ariaLabel: "Find a theme" }), count = make("p", { className: "sr", role: "status" }), grid = make("div", { className: "picks" });
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Themes. Arrow keys move between them.");
    let tag = "";
    const has = (theme, k) => (k === "dark" || k === "light" ? theme.looks.some(([, , modes]) => modes[k]) : theme.tags.includes(k));
    const chips = ["", ...Object.keys(tags)].filter((k) => !k || Object.values(closet).some((x) => has(x, k))).map((k) => { const b = make("button", { type: "button", className: "btn chip", textContent: k ? tags[k] : "All" }); b.onclick = () => { tag = k; fill(); }; b.dataset.only = k; return b; });
    const fill = () => {
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean), mode = tag === "dark" || tag === "light" ? tag : null;
      const hits = Object.entries(closet).filter(([, x]) => (!tag || has(x, tag)) && words.every((w) => [x.name, x.by, ...x.looks.map(([, name]) => name), ...x.tags.map((k) => tags[k])].join(" ").toLowerCase().includes(w)));
      for (const b of chips) b.setAttribute("aria-pressed", b.dataset.only === tag);
      grid.replaceChildren(...hits.map(([t, x], i) => {
        // Filtered to dark or light, a theme shows and puts on its first look that has it.
        const [v, , modes] = (mode && x.looks.find((l) => l[2][mode])) || x.looks[0], m = mode ?? Object.keys(modes)[0];
        const b = make("button", { type: "button", className: "pick", tabIndex: i ? -1 : 0 }, thumb(modes[m]), make("span", { textContent: x.name }));
        Object.assign(b.dataset, { try: t, ...(mode ? { v, m } : {}) });
        b.setAttribute("aria-pressed", isWorn(b));
        return b;
      }));
      if (!hits.length) grid.append(make("p", { textContent: "No theme like that. Try a shorter word." }));
      count.textContent = `${hits.length} themes`;
      grid.scrollTop = 0;
    };
    const close = make("button", { type: "button", className: "btn ar", ariaLabel: "Close", textContent: "\u00d7" });
    close.onclick = () => drawer.hidePopover();
    drawer = make("div", { className: "wardrobe", popover: "auto", role: "dialog", ariaLabel: "All themes" }, make("div", { className: "wardrobe-head" }, make("h2", { textContent: "All themes" }), find, close), make("div", { className: "chips" }, ...chips), count, grid);
    find.addEventListener("input", fill);
    rove(grid);
    fill();
    // The bar with the worn theme moves in while the drawer is open, and back when it closes.
    drawer.addEventListener("toggle", (e) => { const bar = $(".wearing"); if (bar) (e.newState === "open" ? drawer : document.body).append(bar);
      if (e.newState !== "open" && (document.activeElement === document.body || drawer.contains(document.activeElement))) (bar ? $(".now", bar) : $(".strip .pick") ?? $(".brand")).focus({ preventScroll: true }); });
    document.body.append(drawer);
  }
  drawer.showPopover();
  const now = $('.pick[aria-pressed="true"]', drawer) ?? $(".pick", drawer);
  now?.focus({ preventScroll: true });
  now?.scrollIntoView({ block: "nearest" });
}

// --- Effects, all in the same square pixels and in the colors the site is wearing. None of them under reduced motion, and
// none that runs while nothing happens.
const CELL = 8;
const hash = (x, y) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const accent = () => getComputedStyle(root).getPropertyValue("--accent-ink");

// The matrix behind every page: squares light up along the pointer's path and fade, and a press sends a ring through them.
let ring = () => {};
if (!calm.matches) {
  const canvas = make("canvas", { className: "matrix", ariaHidden: "true" }), ctx = canvas.getContext("2d");
  document.body.prepend(canvas);
  let cols = 0, rows = 0, heat = new Float32Array(0), rings = [], px = null, py = 0, raf = 0, last = 0, color = accent();
  const size = () => { canvas.width = innerWidth; canvas.height = innerHeight; cols = Math.ceil(innerWidth / CELL); rows = Math.ceil(innerHeight / CELL) + 1; heat = new Float32Array(cols * rows); };
  const warm = (x, y, reach, most) => {
    const c0 = Math.max(0, Math.floor((x - reach) / CELL)), c1 = Math.min(cols - 1, Math.floor((x + reach) / CELL)), r0 = Math.max(0, Math.floor((y - reach) / CELL)), r1 = Math.min(rows - 1, Math.floor((y + reach) / CELL));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const d = Math.hypot(c * CELL - x, r * CELL - y) / reach;
      // Uneven on purpose, so it reads as pixels and not as a spotlight.
      if (d < 1) heat[r * cols + c] = Math.max(heat[r * cols + c], most * (1 - d) ** 1.5 * (0.35 + 0.65 * hash(c, r)));
    }
  };
  const draw = (now) => {
    const fade = 0.93 ** Math.min(4, (now - last) / 16.7); // the same on a fast screen
    last = now;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    rings = rings.filter((x) => now - x.t < 900);
    for (const { x, y, t } of rings) {
      const age = (now - t) / 900, far = age * 420;
      for (let a = 0, n = Math.max(12, (far * 6.28) / CELL); a < n; a++) {
        const c = Math.floor((x + Math.cos((a / n) * 6.283) * far) / CELL), w = Math.floor((y + Math.sin((a / n) * 6.283) * far) / CELL);
        if (c >= 0 && c < cols && w >= 0 && w < rows) heat[w * cols + c] = Math.max(heat[w * cols + c], (1 - age) * (0.3 + 0.7 * hash(c, w)));
      }
    }
    // The squares belong to the page, so they keep to its grid while it scrolls.
    const off = -(scrollY % CELL);
    let live = rings.length > 0;
    for (let i = 0; i < heat.length; i++) {
      if (heat[i] < 0.02) continue;
      live = true;
      ctx.globalAlpha = heat[i] * 0.4;
      ctx.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL + off, CELL - 2, CELL - 2);
      heat[i] *= fade;
    }
    raf = live ? requestAnimationFrame(draw) : 0;
  };
  const wake = () => { raf ||= requestAnimationFrame(draw); };
  ring = (x, y) => { rings.push({ x, y, t: performance.now() }); wake(); };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const steps = px === null ? 1 : Math.min(12, Math.ceil(Math.hypot(e.clientX - px, e.clientY - py) / 24));
    for (let i = 1; i <= steps; i++) warm((px ?? e.clientX) + (e.clientX - (px ?? e.clientX)) * (i / steps), (px === null ? e.clientY : py) + (e.clientY - (px === null ? e.clientY : py)) * (i / steps), 72, 0.8);
    [px, py] = [e.clientX, e.clientY];
    wake();
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { px = null; });
  addEventListener("pointerdown", (e) => ring(e.clientX, e.clientY), { passive: true });
  addEventListener("resize", size);
  addEventListener("dressed", () => { color = accent(); });
  size();
}

// A picture comes in square by square, in the order of a dither pattern. `old`: what was there before, an image; without
// one it comes out of the plain ground.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function dither(pic, old) {
  if (calm.matches || document.hidden || !pic.clientWidth) return;
  $(".dither", pic)?.remove();
  const w = pic.clientWidth, h = pic.clientHeight, cell = Math.max(10, Math.round(w / 44)), cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
  const canvas = make("canvas", { className: "dither", width: w, height: h }), ctx = canvas.getContext("2d");
  if (old?.naturalWidth) {
    // As object-fit: cover from the top left shows it.
    const k = Math.max(w / old.naturalWidth, h / old.naturalHeight);
    ctx.drawImage(old, 0, 0, w / k, h / k, 0, 0, w, h);
  } else {
    ctx.fillStyle = getComputedStyle(pic).backgroundColor;
    ctx.fillRect(0, 0, w, h);
  }
  pic.append(canvas);
  const left = Array.from({ length: cols * rows }, (_, i) => { const c = i % cols, r = Math.floor(i / cols); return [((c + r) / (cols + rows)) * 0.6 + (BAYER[(r % 4) * 4 + (c % 4)] / 16) * 0.4, c * cell, r * cell]; }).sort((a, b) => b[0] - a[0]);
  const start = performance.now();
  const step = (now) => {
    const t = (now - start) / 460;
    while (left.length && left.at(-1)[0] <= t) { const [, x, y] = left.pop(); ctx.clearRect(x, y, cell, cell); }
    if (left.length && canvas.isConnected) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}
// On the wall, each one does so the first time you see it.
if (!calm.matches && "IntersectionObserver" in window) {
  const first = new IntersectionObserver((seen) => {
    for (const { isIntersecting, target: pic } of seen) {
      if (!isIntersecting) continue;
      first.unobserve(pic);
      const image = $("img", pic), show = () => { image.style.opacity = ""; dither(pic); };
      if (image.complete) show();
      else image.onload = image.onerror = show;
    }
  }, { threshold: 0.1 });
  for (const image of $$('.work .pic > img[loading="lazy"]')) { image.style.opacity = 0; first.observe(image.parentElement); }
}

// A few pixels fly off a button that did its job.
function burst(el) {
  if (calm.matches) return;
  const box = el.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.283 + Math.random() * 0.4, far = 34 + Math.random() * 46, bit = make("i", { className: "bit" });
    bit.style.cssText = `left:${x + Math.cos(a) * box.width * 0.4}px;top:${y + Math.sin(a) * box.height * 0.4}px`;
    (openDrawer() ?? document.body).append(bit);
    const to = `${Math.round((Math.cos(a) * far) / CELL) * CELL}px ${Math.round((Math.sin(a) * far) / CELL) * CELL}px`;
    bit.animate({ translate: ["0 0", to], opacity: [1, 0] }, { duration: 420 + Math.random() * 260, easing: "cubic-bezier(.16, 1, .3, 1)" }).finished.then(() => bit.remove(), () => bit.remove());
  }
}

// The sign at the end of every page: the name in pixels. They move out of the pointer's way and spring back.
{
  const canvas = $(".sign"), ctx = canvas.getContext("2d");
  let bits = [], cell = 8, mx = -999, my = -999, raf = 0, last = 0, seen = false;
  const lay = () => {
    const w = canvas.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2), probe = make("canvas", { width: 400, height: 40 }).getContext("2d", { willReadFrequently: true });
    probe.font = '500 32px "Geist Pixel"';
    probe.textBaseline = "top";
    probe.fillText("T3 Swap", 0, 4);
    const { data } = probe.getImageData(0, 0, 400, 40), on = [];
    for (let y = 0; y < 40; y++) for (let x = 0; x < 400; x++) if (data[(y * 400 + x) * 4 + 3] > 127) on.push([x, y]);
    if (!on.length || !w) return;
    const x0 = Math.min(...on.map((p) => p[0])), x1 = Math.max(...on.map((p) => p[0])), y0 = Math.min(...on.map((p) => p[1])), y1 = Math.max(...on.map((p) => p[1]));
    cell = w / (x1 - x0 + 1);
    const h = Math.ceil(cell * (y1 - y0 + 1));
    canvas.style.height = `${h}px`;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bits = on.map(([x, y]) => ({ hx: (x - x0) * cell, hy: (y - y0) * cell, x: 0, y: 0, vx: 0, vy: 0, a: 0.45 + 0.55 * hash(x, y) }));
    draw();
  };
  const draw = (now = 0) => {
    // At most 70 steps a second, so the springs feel the same on a fast screen.
    if (now && now - last < 14) return void (raf = requestAnimationFrame(draw));
    last = now;
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    ctx.fillStyle = accent();
    let live = false;
    for (const b of bits) {
      const dx = b.hx + b.x - mx, dy = b.hy + b.y - my, d = Math.hypot(dx, dy) || 1, reach = cell * 9;
      if (d < reach) { const push = (1 - d / reach) * cell * 0.9; b.vx += (dx / d) * push; b.vy += (dy / d) * push; }
      b.vx = (b.vx - b.x * 0.09) * 0.8;
      b.vy = (b.vy - b.y * 0.09) * 0.8;
      b.x += b.vx;
      b.y += b.vy;
      if (Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.vx) + Math.abs(b.vy) > 0.1) live = true;
      ctx.globalAlpha = b.a;
      ctx.fillRect(b.hx + b.x, b.hy + b.y, cell * 0.82, cell * 0.82);
    }
    raf = live && seen ? requestAnimationFrame(draw) : 0;
  };
  const wake = () => { raf ||= requestAnimationFrame(draw); };
  if (!calm.matches) {
    canvas.addEventListener("pointermove", (e) => { const box = canvas.getBoundingClientRect(); [mx, my] = [e.clientX - box.left, e.clientY - box.top]; wake(); }, { passive: true });
    for (const end of ["pointerleave", "pointercancel", "pointerup"]) canvas.addEventListener(end, () => { mx = my = -999; wake(); });
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas);
  document.fonts.load('500 32px "Geist Pixel"').then(lay, lay);
  addEventListener("resize", lay);
  addEventListener("dressed", wake);
}

// --- The pixel nebula, in whatever color the site is wearing. Still under reduced motion, paused offscreen.
for (const canvas of $$(".nebula")) {
  const ctx = canvas.getContext("2d"), cell = 8;
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (y - j) ** 2 * (3 - 2 * (y - j));
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a + (d - c - b + a) * u) * v;
  };
  let seen = false, last = 0, raf = 0;
  const draw = (t) => {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y * cell < h; y++) for (let x = 0; x * cell < w; x++) {
      const k = (noise(x * 0.045 + t * 0.05, y * 0.09) * 0.65 + noise(x * 0.13 - t * 0.04, y * 0.2 + 40) * 0.35 - 0.46) * 3.4;
      if (k <= 0) continue;
      ctx.globalAlpha = Math.min(0.95, k) * (0.72 + 0.28 * Math.sin(t * 1.4 + hash(x, y) * 6.28));
      ctx.fillRect(x * cell, y * cell, cell - 2, cell - 2);
    }
  };
  const tick = (ms) => { raf = requestAnimationFrame(tick); if (ms - last > 66) { last = ms; draw(ms / 1000); } };
  const run = () => {
    cancelAnimationFrame(raf);
    ctx.fillStyle = accent();
    draw(calm.matches ? 0 : performance.now() / 1000);
    if (seen && !calm.matches) raf = requestAnimationFrame(tick);
  };
  new ResizeObserver(() => { canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight; run(); }).observe(canvas);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(canvas);
  addEventListener("dressed", run);
}

// --- Headline: the pixel phrase swaps its letters in, once on load and again when the headline is hovered.
const GLYPHS = "abcdefghjkmnpqrstuvwxyz0123456789#/<>+=";
for (const el of $$("[data-scramble]")) {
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
  el.closest("h1").addEventListener("pointerenter", play);
}

// --- Copy buttons: the icon turns into a check and the label rolls up to "Copied".
const say = (text) => { $("[data-said]").textContent = text; };
const flash = (btn, text = "Copied") => {
  const done = $(".roll > span + span", btn);
  if (done) done.textContent = text;
  say(text);
  btn.classList.add("done");
  clearTimeout(btn.flashTimer);
  btn.flashTimer = setTimeout(() => btn.classList.remove("done"), 1600);
};
async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    flash(btn);
    burst(btn);
  } catch {
    // Clipboard blocked (insecure context or permissions): select the text for a manual copy.
    flash(btn, "Press ⌘C");
    const area = make("textarea", { value: text });
    document.body.append(area);
    area.select();
    setTimeout(() => area.remove(), 1600);
  }
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-copy], [data-copy-text]");
  if (btn) copy(btn.dataset.copyText ?? document.getElementById(btn.dataset.copy).textContent, btn);
});

// --- Dates: "22 Dec" reads "3 days ago" for two weeks.
for (const t of $$("[data-ago]")) {
  const n = Math.max(0, Math.floor((Date.now() - Date.parse(t.dateTime)) / 864e5));
  if (n < 14) t.textContent = n === 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
}

// --- Search is in the bar of every page. Away from the wall it takes you there.
const search = $("#q"), wall = $("[data-wall]");
addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]") || !search.offsetWidth) return;
  e.preventDefault();
  search.focus();
});
$("[data-search]").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!wall) location.href = `/?${new URLSearchParams({ q: search.value.trim() })}#wall`;
});

// --- The wall: one search over every kind, a kind, one part or look, and an order. They live in the address, so a view can
// be shared.
if (wall) {
  const STEP = 36, SKIP = new Set("a an the my me i for to of in on with and or some something want need find it t3 code better good best nice cool make change".split(" "));
  const cards = $$(".work[data-kind]", wall), empty = $(".empty-spot", wall), sort = $("[data-sort]"), sum = $("[data-sum]"), more = $("[data-more]"), clear = $("[data-clear]");
  const kinds = $$("[data-k]"), tagged = $$("#main [data-tag]"), rows = $$("[data-chips]");
  const state = { kind: "all", tag: "", shown: STEP };
  const quick = (card) => Number(card.dataset.quick);
  const orders = { mixed: () => 0, new: (a, b) => b.dataset.date.localeCompare(a.dataset.date), updated: (a, b) => b.dataset.updated.localeCompare(a.dataset.updated), easy: (a, b) => quick(a) - quick(b) };

  // New since the last day you were here.
  const today = new Date().toISOString().slice(0, 10), visits = load(local, "t3swap-seen");
  const since = visits?.now === today ? visits.last : visits?.now;
  keep(local, "t3swap-seen", { last: since, now: today });
  const fresh = since ? cards.filter((card) => card.dataset.date > since) : [];
  for (const card of fresh) $(".pic", card).append(make("span", { className: "new", textContent: "New" }));

  // For a word nothing has: the closest one on the wall, one slip away (two in a long word). A slip is a letter added, left
  // out, changed or swapped with its neighbour.
  const vocabulary = [...new Set(cards.flatMap((card) => card.dataset.text.split(/[^\p{L}]+/u)))].filter((w) => w.length > 3);
  const slips = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
      if (a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  };
  const nearest = (word) => {
    const most = word.length < 4 ? 0 : word.length < 7 ? 1 : 2;
    return vocabulary.filter((w) => Math.abs(w.length - word.length) <= most).map((w) => [slips(word, w), w]).filter(([n]) => n <= most).sort((a, b) => a[0] - b[0])[0]?.[1] ?? word;
  };

  const inKind = (card) => state.kind === "all" || card.dataset.kind === state.kind;
  const inTag = (card, tag = state.tag) => !tag || card.dataset.tags.split(" ").includes(tag);
  const hang = () => {
    const q = search.value.trim().toLowerCase();
    // A word counts from its start, and "sidebars" finds "sidebar".
    const typed = q.split(/[^\p{L}\p{N}+_-]+/u).filter((w) => w && !SKIP.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
    const has = (card, w) => new RegExp(`[^\\p{L}\\p{N}]${w.replace(/\+/g, "\\+")}`, "u").test(` ${card.dataset.text}`);
    const words = typed.map((w) => (cards.some((card) => has(card, w)) ? w : nearest(w)));
    const guessed = words.filter((w, i) => w !== typed[i]);
    const score = (card) => words.filter((w) => has(card, w)).length;
    const inTitle = (card) => { const title = $("h3", card).textContent.toLowerCase(); return words.filter((w) => title.includes(w)).length; };
    const all = cards.filter((card) => score(card) === words.length);
    // Nothing has every word: show what has most of them.
    const close = !all.length && words.length > 1, found = close ? cards.filter(score) : all;
    for (const b of kinds) {
      b.setAttribute("aria-pressed", b.dataset.k === state.kind);
      $(".n", b).textContent = found.filter((card) => (b.dataset.k === "all" || card.dataset.kind === b.dataset.k) && inTag(card)).length;
    }
    for (const b of tagged) {
      b.setAttribute("aria-pressed", b.dataset.tag === state.tag);
      if (!b.matches(".chip")) continue;
      const n = found.filter((card) => inKind(card) && inTag(card, b.dataset.tag)).length;
      $("i", b).textContent = n;
      b.hidden = !n && b.dataset.tag !== state.tag;
    }
    for (const row of rows) row.hidden = row.dataset.chips === "theme" ? state.kind !== "theme" : state.kind === "theme" || (state.kind === "all" && !state.tag);
    clear.hidden = !search.value;

    const hits = found.filter((card) => inKind(card) && inTag(card)).sort((a, b) => (words.length ? score(b) - score(a) || inTitle(b) - inTitle(a) : 0) || orders[sort.value](a, b));
    const shown = new Set(hits.slice(0, state.shown));
    wall.append(...hits);
    for (const card of cards) { card.hidden = !shown.has(card); card.removeAttribute("data-late"); }
    const plain = !words.length && !state.tag && state.kind === "all";
    empty.hidden = !plain;
    if (plain) hits[7]?.after(empty);
    more.hidden = hits.length <= shown.size;
    more.textContent = `Show ${Math.min(STEP, hits.length - shown.size)} more`;
    $("[data-none]").hidden = hits.length > 0;

    const n = (...of) => hits.filter((card) => of.includes(card.dataset.kind)).length;
    const parts = [[n("theme"), "in seconds"], [n("frontend", "component"), "with a build"], [n("spotted"), "from a picture"]].filter(([x]) => x).map((p) => p.join(" "));
    const what = plain ? "on the wall" : hits.length === 1 ? "match" : "matches";
    const means = !plain && !words.length && !state.tag ? { theme: "Colors and a look for all of T3 Code, in one file.", frontend: "Each one changes the whole window.", component: "Each one changes a single part.", spotted: "Only pictures, no code. Your agent rebuilds what it sees." }[state.kind] : "";
    sum.textContent = !hits.length ? "Nothing on the wall for that." : `${means ? `${means} ` : ""}${guessed.length ? `Showing ${guessed.join(" ")}. ` : ""}${close ? "Nothing has all those words. Closest: " : ""}${hits.length} ${what}${parts.length > 1 ? `: ${parts.join(", ")}` : ""}.${plain && fresh.length ? ` ${fresh.length} new since your last visit.` : ""}`;
  };
  const remember = () => {
    const at = new URLSearchParams();
    if (search.value.trim()) at.set("q", search.value.trim());
    if (state.kind !== "all") at.set("kind", state.kind);
    if (state.tag) at.set("tag", state.tag);
    if (sort.value !== "mixed") at.set("sort", sort.value);
    const query = String(at) ? `?${at}` : ""; // not .size: Safari 16 has none
    history.replaceState({ shown: state.shown }, "", `${location.pathname}${query}${query && "#wall"}`);
    keep(session, "wall", query);
  };
  // One pill slides to the chosen kind.
  const box = $(".kinds");
  const slide = () => {
    const b = $('[aria-pressed="true"]', box);
    box.style.setProperty("--w", `${b.offsetWidth}px`);
    box.style.setProperty("--x", `${b.offsetLeft}px`);
    box.scrollTo({ left: b.offsetLeft - 60, behavior: calm.matches ? "auto" : "smooth" });
    const chip = $('.chips:not([hidden]) [aria-pressed="true"]');
    chip?.parentElement.scrollTo({ left: chip.offsetLeft - 60 });
  };
  // Brings the wall up under the bar when a choice was made above it or far down it.
  const top = $("#wall");
  const toWall = () => { const y = top.getBoundingClientRect().top - $(".bar").offsetHeight; if (Math.abs(y) > 4) scrollBy({ top: y, behavior: "instant" }); };
  const again = () => { state.shown = STEP; hang(); slide(); };
  const choose = (change) => { Object.assign(state, change); again(); remember(); };

  for (const b of kinds) b.addEventListener("click", () => {
    // A look belongs to themes and a part to the rest, so it doesn't carry over.
    const across = b.dataset.k === "theme" || state.kind === "theme";
    choose({ kind: b.dataset.k, tag: across ? "" : state.tag });
    requestAnimationFrame(toWall); // after the browser has settled the new cards
  });
  for (const b of tagged) b.addEventListener("click", () => {
    const off = b.dataset.tag === state.tag;
    // Pointing at the drawing asks about every kind.
    choose({ tag: off ? "" : b.dataset.tag, ...(b.matches(".chip") ? {} : { kind: "all" }) });
    if (!off) requestAnimationFrame(toWall);
  });
  sort.addEventListener("change", () => choose({}));
  more.addEventListener("click", () => {
    const next = [...wall.children].find((card) => card.hidden && card !== empty);
    state.shown += STEP;
    hang();
    remember();
    $("h3 a", next)?.focus({ preventScroll: true });
  });
  let wait = 0;
  search.addEventListener("input", () => { again(); if (search.value) toWall(); clearTimeout(wait); wait = setTimeout(remember, 300); });
  $("[data-search]").addEventListener("submit", () => { search.blur(); toWall(); });
  clear.addEventListener("click", () => { search.value = ""; choose({}); search.focus(); });
  $("[data-everything]").addEventListener("click", () => { search.value = ""; choose({ kind: "all", tag: "" }); kinds[0].focus({ preventScroll: true }); });

  // The view the address describes: on load, and when the back button changes the address. Old links say ?topic= and #spotted.
  const restore = () => {
    const at = new URLSearchParams(location.search), kind = location.hash === "#spotted" ? "spotted" : at.get("kind"), tag = at.get("tag") ?? at.get("topic");
    search.value = at.get("q") ?? "";
    sort.value = Object.hasOwn(orders, at.get("sort") ?? "") ? at.get("sort") : "mixed";
    state.kind = kinds.some((b) => b.dataset.k === kind) ? kind : "all";
    state.tag = tagged.some((b) => b.dataset.tag === tag) ? tag : "";
    state.shown = history.state?.shown ?? STEP;
    hang();
    slide();
    keep(session, "wall", location.search);
    if (/^#(shelf|spotted)$/.test(location.hash)) top.scrollIntoView({ behavior: "instant" });
  };
  restore();
  addEventListener("popstate", restore);
  new ResizeObserver(slide).observe(box);
  document.fonts.ready.then(slide);

  // The share box says what a link will become, then hands it to the share page.
  const ask = $("[data-share-box]"), link = $("input", ask), says = $("[data-share-says]");
  const read = () => {
    const text = link.value.trim(), kind = /^(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/[\w.-]+/i.test(text) ? "github" : /^(https?:\/\/)?([\w-]+\.)?(x|twitter|reddit|youtube|loom|youtu)\.(com|be)\/\w/i.test(text) ? "demo" : null;
    says.textContent = kind === "github" ? "That is code. A theme file hangs as a Theme, anything else as a Frontend or a Component." : kind ? "That is a post. It is a suggestion for Spotted, picked by hand." : text ? "Paste a GitHub repository, or a post on X or Reddit." : "";
    return kind;
  };
  link.addEventListener("input", read);
  ask.addEventListener("submit", (e) => {
    e.preventDefault();
    const kind = read();
    if (!kind) { says.textContent = "Paste a GitHub repository, or a post on X or Reddit."; return link.focus(); }
    keep(session, "ask", true);
    location.href = `/submit/?${new URLSearchParams({ [kind]: link.value.trim() })}`;
  });
}
// A picture grows into its own page.
document.addEventListener("click", (e) => { const work = e.target.closest(".work h3 a")?.closest(".work"); if (work) $(".pic", work).style.viewTransitionName = "piece"; });
// "Back to the wall" goes back to it as you left it.
{
  const back = $("[data-back]"), left = load(session, "wall");
  if (back && typeof left === "string" && left.startsWith("?")) back.href = `/${left}#wall`;
}

// --- A theme's page: switches between its looks, and between the screenshot and the drawings.
if ($("#looks")) {
  const looks = JSON.parse($("#looks").textContent), stage = $("[data-stage]"), tw = $('[data-face="drawn"] .tw', stage), first = $("[data-caption]").textContent, hasShot = !!$('[data-show="shot"]');
  let n = 0, face = hasShot ? "shot" : Object.keys(looks[0].paint)[0];
  const show = () => {
    const look = looks[n], modes = Object.keys(look.paint);
    if (face === "shot" ? n || !hasShot : !look.paint[face]) face = modes[0];
    const mode = face === "shot" ? modes[0] : face;
    for (const el of $$("[data-face]", stage)) el.hidden = (el.dataset.face === "shot") !== (face === "shot");
    tw.style.cssText = look.paint[mode];
    tw.setAttribute("aria-label", `A small T3 Code window drawn from the ${mode} colors of ${look.name}`);
    $("[data-caption]").textContent = face === "shot" ? first : `${look.name}, drawn from its ${mode} colors`;
    for (const b of $$("[data-show]")) { b.hidden = b.dataset.show === "shot" ? !!n : !look.paint[b.dataset.show]; b.setAttribute("aria-pressed", b.dataset.show === face); }
    for (const b of $$("[data-look]")) b.setAttribute("aria-pressed", Number(b.dataset.look) === n);
    for (const el of $$("[data-name]")) el.textContent = look.name;
    $("#line").textContent = look.line;
    $("#prompt").textContent = look.prompt;
    $("[data-file]").href = look.file;
    $("[data-saveas]").textContent = look.as;
    $("[data-picture]").hidden = !look.image;
    if (look.image) $("[data-image]").href = look.image;
    $("[data-colors]").replaceChildren(...look.colors[mode].map(([name, c]) => { const i = make("i"); i.style.background = c; return make("li", {}, i, make("b", { textContent: name }), make("code", { textContent: c })); }));
    const on = $(".act [data-try]");
    on.dataset.v = look.id;
    on.dataset.m = mode;
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-look], [data-show]");
    if (!b) return;
    const was = worn?.t === $(".act [data-try]").dataset.try;
    if (b.dataset.look) n = Number(b.dataset.look);
    else face = b.dataset.show;
    show();
    // Wearing it already? Then the site follows your pick.
    if (was) dress({ t: worn.t, v: looks[n].id, m: $(".act [data-try]").dataset.m }, b);
    else showWorn();
  });
  // The wearing bar's light and dark button moves this page along.
  addEventListener("dressed", () => {
    if (worn?.t !== $(".act [data-try]").dataset.try) return;
    const look = looks.findIndex((x) => x.id === worn.v);
    if (look < 0 || (look === n && (face === "shot" ? Object.keys(looks[n].paint)[0] : face) === worn.m)) return;
    [n, face] = [look, worn.m];
    show();
  });
}

// Phones can pass the page on to a computer.
for (const button of $$("[data-share]")) {
  button.hidden = !navigator.share;
  button.addEventListener("click", () => navigator.share({ title: document.title, url: location.href }).catch(() => {}));
}
showWorn();

// --- Share yours: check the link, show the card, publish it, then follow it until it is live or answered.
const form = $("[data-submit-form]");
if (form) {
  const status = document.querySelector("[data-form-status]");
  const draft = document.querySelector("[data-draft]");
  const part = (name) => draft.querySelector(`[data-draft-${name}]`);
  const reach = (el) => { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest", behavior: calm.matches ? "instant" : "smooth" }); };
  // A message with reasons and buttons. An action is a link ({ text, href }) or a button ({ text, run }). It takes the focus
  // when there is something to do, so nobody is left on a button that is gone.
  const say = (state, title, lines = [], actions = []) => {
    status.dataset.state = state;
    status.replaceChildren(make("p", { className: "result-title", textContent: title }));
    if (lines.length) status.append(make("ul", {}, ...lines.map((textContent) => make("li", { textContent }))));
    if (actions.length) status.append(make("div", { className: "row" }, ...actions.map(({ text, href, run }, i) => (href ? make("a", { href, className: `btn${i ? "" : " btn-p"}`, textContent: text }) : make("button", { type: "button", className: `btn${i ? "" : " btn-p"}`, textContent: text, onclick: run })))));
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
      return say("ok", "Thanks! It's on the list for Spotted.", ["When the code is on GitHub, paste that link and it can go on the wall."]);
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
    // The picture, or a drawing: of the theme in its own colors, or of T3 Code in this site's.
    const pic = part("cover");
    if (image) pic.replaceChildren(make("img", { src: `data:image/${image.type};base64,${image.data}`, alt: "" }));
    else {
      const window = $("#tw").content.firstElementChild.cloneNode(true);
      if (l.themes) window.style.cssText = l.themes[0].paint;
      pic.replaceChildren(...(l.themes || !l.credit ? [window] : []), make("span", { className: "tag", textContent: l.credit ? "Your picture shows after publishing" : l.themes ? "Drawn from its colors" : "No picture found" }));
    }
    part("by").textContent = `${{ theme: "Theme", frontend: "Frontend", component: "Component" }[l.kind]} by ${l.author}`;
    for (const [name, texts] of [["title", l.titles], ["summary", l.summaries]]) {
      const set = draft.querySelector(`[data-pick="${name}"]`);
      set.querySelectorAll("label").forEach((x) => x.remove());
      set.append(...texts.map((text) => make("label", { className: "radio" }, make("input", { type: "radio", name, value: text, checked: text === l[name] }), make("span", { textContent: text }))));
      part(name).textContent = l[name];
    }
    part("facts").textContent = `${moved ? "You pushed something newer since you checked, so this is the new card. " : ""}${l.themes ? `${l.themes.length === 1 ? "One theme" : `${l.themes.length} themes`}: ${l.themes.map((t) => t.name).join(", ")}. People will install exactly this version (${l.commit.slice(0, 10)}).` : `${l.commits} commit${l.commits === 1 ? "" : "s"} and ${l.files} file${l.files === 1 ? "" : "s"} on ${l.branch}, ${l.webOnly ? "all in the web UI" : "in the web UI and shared code"}. The prompt will install exactly this version (${l.commit.slice(0, 10)}).`}${image || l.credit ? "" : " For a picture, set a social preview on your repo or add a screenshot to your README, then check again."}`;
    draft.querySelector("button[type=submit]").textContent = outcome === "updated" ? "Update the listing" : "Put it on the wall";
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
  // The box on the home page asked for the check already.
  if (load(session, "ask")) { keep(session, "ask", false); check(); }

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
        const share = `https://x.com/intent/post?${new URLSearchParams({ text: `${m.title}, for T3 Code:`, url: page })}`;
        const link = make("button", { type: "button", className: "btn copy" }, make("span", { className: "roll" }, make("span", { textContent: "Copy link" }), make("span", { textContent: "Copied" })));
        link.dataset.copyText = page;
        row.append(make("div", { className: "row" }, make("a", { href: live, className: "btn btn-p", textContent: "Open its page" }), link, make("a", { href: share, className: "btn", textContent: "Post it on X", rel: "noopener noreferrer", target: "_blank" })));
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
        if (a?.outcome === "listed") put({ ...m, slug: a.slug, done: "On the wall." });
        else if (a) put({ ...m, done: a.reason || "Not listed." });
      // The page an agent reads names the commit it installs, so this is the new version and not the old one.
      } else if ((await read(`${m.url.slice(0, -1)}.md`)).includes(m.commit)) put({ ...m, done: m.kind === "updated" ? "Updated." : "Live on the wall." });
    }
    paint();
    timer = setTimeout(watch, mine.some((m) => !m.done && Date.now() - m.at < 15 * 60e3) ? 8000 : 60000);
  };
  addEventListener("storage", () => { mine = saved(); paint(); });
  paint();
  watch();
}
