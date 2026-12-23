// What a theme looks like, from its colors alone: a small T3 Code window to draw it with, and the same colors made
// readable for this site, which wears a theme when you try it on. Shared by the build and the form's preview.
// Every color comes in as #rrggbb (listing-rules.mjs checks that), so it is safe inside a style attribute.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mix = (a, b, k) => { const p = rgb(a), q = rgb(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, "0")).join("")}`; };
// The color itself if it reads on every ground given; otherwise the nearest step toward white or black that does.
function readable(color, grounds) {
  const min = 4.5;
  const worst = (c) => Math.min(...grounds.map((g) => ratio(c, g)));
  if (worst(color) >= min) return color;
  const end = worst("#ffffff") > worst("#000000") ? "#ffffff" : "#000000";
  for (let k = 0.05; k < 1; k += 0.05) if (worst(mix(color, end, k)) >= min) return mix(color, end, k);
  return end;
}

// A theme may leave colors out and T3 Code fills them in. These are stand-ins for the drawing, not T3 Code's own.
function full(p, mode) {
  const c = p.canvas ?? p.surface ?? p.sidebar ?? (mode === "light" ? "#ffffff" : "#111113");
  const t = p.text ?? (lum(c) < 0.2 ? "#f1f1f4" : "#1b1b1f"), sf = p.surface ?? mix(c, t, 0.05), a = p.accent ?? t;
  return {
    c, t, sf, a, s: p.sidebar ?? c, ra: p.surfaceRaised ?? mix(c, t, 0.09), b: p.border ?? mix(c, t, 0.15), m: p.textMuted ?? mix(t, c, 0.35),
    ao: p.accentForeground ?? c, mb: p.messageSurface ?? mix(c, t, 0.1), mt: p.messageForeground ?? t, k: p.codeBackground ?? sf, kt: p.codeForeground ?? t,
    st: p.sidebarForeground ?? t, sm: p.sidebarMutedForeground ?? mix(t, c, 0.35), w: p.warning ?? a, e: p.error ?? a,
  };
}
export const paint = (colors, mode) => Object.entries(full(colors, mode)).map(([k, v]) => `--${k}:${v}`).join(";");

// The site's own twelve colors in a theme, in the order public/wear.js sets them.
export function wear(colors, mode) {
  const f = full(colors, mode), [ink, back] = ratio("#ffffff", f.c) > ratio("#000000", f.c) ? ["#ffffff", "#000000"] : ["#000000", "#ffffff"];
  // A panel that no text could be read on together with the page (a light card on a dark theme) becomes a shade of the page.
  const grounds = [f.c, f.s, f.sf, f.ra].map((g) => (ratio(ink, g) >= 5.5 ? g : mix(f.c, back, 0.06)));
  return [...grounds, f.b, readable(f.t, grounds), readable(f.m, grounds), f.a, readable(f.ao, [f.a]), readable(f.a, grounds), f.k, readable(f.kt, [f.k])];
}
// A button that is a sample of the theme.
export const swatch = (colors, mode) => { const f = full(colors, mode); return `--c:${f.c};--a:${f.a};--t:${readable(f.t, [f.c])}`; };
// A thumbnail of T3 Code in the theme, one element painted by .mini in the CSS. public/app.js makes the same from wear.json.
export const mini = (colors, mode) => { const [c, s, , r, , t, m, a] = wear(colors, mode); return `--c:${c};--s:${s};--r:${r};--t:${t};--m:${m};--a:${a}`; };

// The same window in the colors the site is wearing.
export const SITE_PAINT = "--c:var(--ground);--s:var(--rail);--sf:var(--surface);--ra:var(--raised);--b:var(--line);--t:var(--ink);--m:var(--soft);--a:var(--accent-ink);--ao:var(--ground);--mb:var(--raised);--mt:var(--ink);--k:var(--code);--kt:var(--code-ink);--st:var(--ink);--sm:var(--soft);--w:var(--soft);--e:var(--accent-ink)";
const ROWS = [["Fix the login test", "Working"], ["Rename billing page", "Done"], ["Plan the search index", "Waiting on you"], ["Update the changelog", "Done"], ["Speed up the build", "Yesterday"]];
// `lit`: the part of the window a listing changes; the rest is dimmed.
export const drawn = (style, label, lit) => `<span class="tw" role="img" aria-label="${esc(label)}" style="${style}"${lit ? ` data-lit="${lit}"` : ""}>
<span class="s"><b>T3 Code</b>${ROWS.map(([a, b], i) => `<span${i ? "" : ' class="on"'} style="top:${(8.6 + i * 7).toFixed(1)}cqi"><u>${a}</u><em>${b}</em>${i ? "" : "<s></s>"}</span>`).join("")}</span>
<span class="hd"><u>Fix the login test</u><em>Changes</em></span><q class="me">The login test fails on Fridays. Why?</q>
<span class="tx">It compares dates in two time zones.</span><span class="tx">I moved both to UTC and ran it again.</span>
<span class="cd"><u style="top:2.4cqi"><i>const</i> now = <i class="w">utc</i>(clock);</u><u style="top:5.6cqi"><i>const</i> end = <i class="w">utc</i>(session);</u><u style="top:8.8cqi"><i>if</i> (now &gt; end) {</u><u style="top:12cqi">&nbsp;&nbsp;<i class="e">throw</i> expired;</u></span>
<span class="us"><u>Usage</u><em style="top:5.4cqi">Session</em><s style="top:8.4cqi;--v:46%"></s><em style="top:11.4cqi">Week</em><s style="top:14.4cqi;--v:71%"></s><em style="top:17.4cqi">Context</em><s style="top:20.4cqi;--v:28%"></s></span>
<span class="in"><u>Ask anything</u><em>Model · Medium</em><s></s></span></span>`.replace(/\n/g, "");

// Width and height of a PNG, JPEG, GIF or WebP, so a page can keep the picture's place while it loads. Null when it can't tell.
export function imageSize(b) {
  try { return measure(b); } catch { return null; } // cut short
}
function measure(b) {
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString("latin1", 0, 3) === "GIF") return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.toString("latin1", 8, 12) === "WEBP") {
    const type = b.toString("latin1", 12, 16);
    if (type === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (type === "VP8L") { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  }
  for (let i = 2; b[0] === 0xff && i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  return null;
}
