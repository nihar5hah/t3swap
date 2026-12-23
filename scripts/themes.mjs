// Reads T3 Code themes from an author's repo at one commit. A theme is a JSON file T3 Code loads as it is
// (docs/user/appearance.md in pingdotgg/t3code): colors, optional CSS, and an optional background image with the same
// name next to it. Nothing is built, and T3 Code refuses CSS that loads anything from outside, so a theme that passes the
// same rules here can go live without anyone reading it.
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { THEME_ID as ID, THEME_PATH } from "../listing-rules.mjs";
import { raw } from "./auto-update.mjs";
import { gh } from "./submissions.mjs";

// T3 Code's own limits (packages/contracts/src/server.ts, apps/server/src/environmentTheme.ts).
const CSS_MAX = 100_000, FILE_MAX = 616_384, IMAGE_MAX = 16 * 1024 * 1024;
const RESERVED = new Set(["system", "light", "dark", "t3-chat", "grove", "ocean", "ember", "iris", "t3-chat-dark", "t3-grove", "t3-ocean", "t3-ember", "t3-iris", "t3-code"]);
const MOST = 40; // themes in one listing
// The colors the site draws a preview from; a theme may leave any of them out.
const ROLES = ["canvas", "sidebar", "sidebarForeground", "sidebarMutedForeground", "surface", "surfaceRaised", "text", "textMuted", "border", "accent", "accentForeground", "messageSurface", "messageForeground", "codeBackground", "codeForeground", "error", "warning"];

// Whether CSS can load a file from outside. T3 Code's own test (packages/shared/src/themeCss.ts, MIT): strings are skipped
// the way a browser reads them, so an SVG inside a data: URL may point at its own parts.
const ESCAPE = String.raw`\\(?:(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{1,5}(?![0-9a-fA-F]))(?:\r\n|[\n\r\f])?|\r\n|[^0-9a-fA-F])`;
const STRING = String.raw`"(?:${ESCAPE}|[^"\\\n\r\f])*"|'(?:${ESCAPE}|[^'\\\n\r\f])*'`;
const TOKENS = new RegExp(String.raw`\/\*[\s\S]*?\*\/|url\((?![ \t\n\f\r]*["'])([^)]*)|url\([ \t\n\f\r]*(${STRING})|${STRING}|${ESCAPE}`, "gi");
export const loadsFiles = (css) => {
  const code = css.replace(TOKENS, (token, address, quoted) => {
    const url = address ?? quoted;
    if (url !== undefined) return /^[ \t\n\f\r]*["']?(?:data:|#)/i.test(url) ? "" : "url(";
    return token.startsWith("/*") || /^["']/.test(token) ? "" : token;
  });
  return /@import|image-set\(|\bsrc\(/i.test(code) || /url\((?![ \t\n\f\r]*["']?(?:data:|#))/i.test(code);
};
// Any color a theme file may use, as #rrggbb; null for one this doesn't know. Transparency is dropped: the site only draws.
export function toHex(color) {
  const c = String(color).trim().toLowerCase();
  const out = (rgb) => rgb.every(Number.isFinite) ? `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}` : null;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(c)?.[1];
  if (hex) return hex.length < 5 ? `#${[...hex.slice(0, 3)].map((x) => x + x).join("")}` : `#${hex.slice(0, 6)}`;
  const [, name, args] = /^(rgba?|hsla?|oklch|oklab)\(([^()]*)\)$/.exec(c) ?? [];
  if (!name) return null;
  const parts = args.split(/[\s,/]+/).filter(Boolean).slice(0, 3);
  if (parts.length < 3) return null;
  const num = (v, full) => (v === "none" ? 0 : v.endsWith("%") ? (parseFloat(v) / 100) * full : parseFloat(v) * (v.endsWith("turn") ? 360 : 1));
  if (name.startsWith("rgb")) return out(parts.map((v) => num(v, 255)));
  if (name.startsWith("hsl")) {
    const h = num(parts[0], 360), s = num(parts[1], 1), l = num(parts[2], 1), a = s * Math.min(l, 1 - l);
    return out([0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }));
  }
  const L = num(parts[0], 1), [a, b] = name === "oklab" ? [num(parts[1], 0.4), num(parts[2], 0.4)] : [num(parts[1], 0.4) * Math.cos((num(parts[2], 360) * Math.PI) / 180), num(parts[1], 0.4) * Math.sin((num(parts[2], 360) * Math.PI) / 180)];
  const [x, y, z] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
  return out([4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z].map((v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
}
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isMap = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

// One theme file's text: { name, modes: { dark?, light? }, css, animated }. Throws with a reason its author can act on.
export function readTheme(text) {
  if (Buffer.byteLength(text) > FILE_MAX) throw new Error("the file is larger than T3 Code accepts (616 KB)");
  let t;
  try { t = JSON.parse(text.replace(/^\ufeff/, "")); } catch { throw new Error("it is not valid JSON"); }
  if (!isMap(t)) throw new Error("it is not a theme object");
  if (t.version !== undefined && t.version !== 1) throw new Error("its version is not 1");
  if (typeof t.name !== "string" || !t.name.trim() || t.name.trim().length > 48) throw new Error("it needs a name of at most 48 characters");
  if (t.appearance !== "light" && t.appearance !== "dark") throw new Error('its appearance must be "light" or "dark"');
  if (t.css !== undefined && (typeof t.css !== "string" || t.css.length > CSS_MAX)) throw new Error("its css is longer than T3 Code accepts (100,000 characters)");
  if (t.css && loadsFiles(t.css)) throw new Error("its css loads files from outside, which T3 Code refuses");
  if (["canvas", "accent"].some((k) => t[k] !== undefined && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t[k]))) throw new Error('its canvas and accent must look like "#1a1b26"');
  const some = (c) => isMap(c) && Object.keys(c).length > 0;
  if (!(t.canvas && t.accent) && !some(t.colors)) throw new Error("it needs a canvas and an accent, or colors");
  if ([t.colors, t.variants?.light, t.variants?.dark].some((c) => isMap(c) && Object.keys(c).some((k) => !/^[a-z][a-z0-9]{0,63}$/i.test(k)))) throw new Error("a color's name may hold only letters and digits");
  const palette = (colors, seeds = {}) => {
    const all = { ...seeds, ...(isMap(colors) ? colors : {}) };
    if (Object.values(all).some((c) => typeof c !== "string" || c.length > 64)) throw new Error("a color is not text");
    return Object.fromEntries(ROLES.map((r) => [r, all[r] === undefined ? null : toHex(all[r])]).filter(([, c]) => c));
  };
  const modes = { [t.appearance]: palette(t.colors, Object.fromEntries(["canvas", "accent"].filter((k) => t[k] !== undefined).map((k) => [k, t[k]]))) };
  const other = t.appearance === "dark" ? "light" : "dark";
  if (isMap(t.variants?.[other])) modes[other] = palette(t.variants[other]);
  if (!modes[t.appearance].canvas && !modes[t.appearance].accent && !modes[t.appearance].sidebar) throw new Error("it has no colors the site can read");
  return { name: t.name.trim(), ...(typeof t.author === "string" ? { author: t.author.trim() } : {}), modes, css: !!t.css, animated: /@keyframes/i.test(t.css ?? ""), wantsImage: /--theme-background-image/.test(t.css ?? ""), look: hash(JSON.stringify([modes.dark, modes.light, (t.css ?? "").replace(/\s+/g, "")])).slice(0, 16) };
}

// "Night Fall_v2.json" to the id T3 Code will know it by.
const slug = (text) => text.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-$/, "");
// A file called theme.json would clash with the next author's theme.json, so those go by the theme's name.
const GENERIC = /^(t3-?(code-?)?)?(theme|palette(-base)?|colou?rs|base|full|lite|main|default|dark|light|dist|output|t3|t3code|t3-code)$/;
export const idOf = (path, name = "") => {
  const id = slug(posix.basename(path, ".json"));
  return !id || GENERIC.test(id) || RESERVED.has(id) ? slug(name) || id : id;
};

// Who the files say made them. More than one name: a gallery, which can't be listed under its owner's name.
export const makers = (themes) => new Set(themes.map((t) => t.author?.toLowerCase()).filter(Boolean)).size;
// The same theme again: the same file, or the same colors and CSS under any name. Colors alone may be a well-known palette
// that two people brought to T3 Code, so without CSS the name has to match too.
export const isCopy = (a, b) => a.sha256 === b.sha256 || (!!a.look && a.look === b.look && (!!a.css || a.name.toLowerCase() === b.name.toLowerCase()));

// Every theme in a repo at `commit`; `only` are paths to look at instead of all JSON files. `patches`: the repo also has
// T3 Code changes in it.
// { themes: [{ id, path, sha256, look, name, author?, modes, css, animated, image? }], refused: [{ path, why }], patches }
export async function themesIn(owner, name, commit, { only } = {}) {
  const tree = ((await gh(`repos/${owner}/${name}/git/trees/${commit}?recursive=1`))?.tree ?? []).filter((x) => x.type === "blob");
  const skip = /(^|\/)(node_modules|\.git|\.vscode|\.github|vendor|fixtures|__tests__|tests?)\/|(^|\/)(package(-lock)?|tsconfig[\w.-]*|manifest|vercel|components|biome|renovate|deno|bunfig|composer|pyproject|settings|config|index|schema|versions?|metadata|previews?|screenshots?)\.json$/i;
  const paths = tree.filter((x) => (only ? only.includes(x.path) : THEME_PATH.test(x.path) && !skip.test(x.path)) && x.size <= FILE_MAX).slice(0, 150);
  const themes = [], refused = [];
  const read = await Promise.all(paths.map(async (x) => [x.path, await raw(owner, name, commit, x.path)]));
  for (const [path, bytes] of read) {
    // Other JSON files are no business of ours: only one that says it has an appearance and colors is a theme.
    if (!bytes || (!only && !(/"appearance"\s*:/.test(bytes) && /"(colors|accent)"\s*:/.test(bytes)))) continue;
    try {
      const t = readTheme(String(bytes));
      const id = idOf(path, t.name);
      if (!ID.test(id) || RESERVED.has(id)) throw new Error("neither its file name nor its name makes a T3 Code theme id");
      // The background image has the theme's file name and sits next to it; some repos keep the images in a folder of their own.
      const base = posix.basename(path, ".json");
      const pictures = tree.filter((y) => /\.(jpe?g|png|webp)$/i.test(y.path) && posix.basename(y.path).replace(/\.\w+$/, "") === base && y.size <= IMAGE_MAX && !/screenshots?|previews?|docs/i.test(posix.dirname(y.path)));
      const image = pictures.find((y) => posix.dirname(y.path) === posix.dirname(path)) ?? (t.wantsImage && pictures.length === 1 ? pictures[0] : null);
      themes.push({ id, path, sha256: hash(bytes), ...t, ...(image ? { image: image.path } : {}), bytes: bytes.length });
    } catch (e) { refused.push({ path, why: e.message }); }
  }
  // Authors keep the same theme more than once: a palette it is made from, an older or lighter build. Of those with one name,
  // the fullest wins: with CSS, then with its image, then the biggest.
  const rank = (t) => (t.css ? 4 : 0) + (t.image ? 2 : 0) + (/(^|\/)(src|source|templates?|examples?|old|archive|backup)\//.test(t.path) ? 0 : 1);
  themes.sort((a, b) => rank(b) - rank(a) || b.bytes - a.bytes || a.path.length - b.path.length);
  const seen = new Set(), kept = [];
  for (const t of themes) {
    if ([t.sha256, `name ${t.name.toLowerCase()}`].some((k) => seen.has(k))) continue;
    if (seen.has(t.id)) t.id = slug(t.name);
    if (!ID.test(t.id) || RESERVED.has(t.id) || seen.has(t.id)) continue;
    for (const k of [t.id, t.sha256, `name ${t.name.toLowerCase()}`]) seen.add(k);
    kept.push(t);
  }
  kept.sort((a, b) => a.path.localeCompare(b.path));
  return { themes: kept.slice(0, MOST), refused, patches: tree.some((x) => x.path.endsWith(".patch") || x.path.startsWith("apps/web/")) };
}

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const themeChecked = (themes, commit, today) =>
  `Checked automatically on ${today}, not reviewed by a person: ${count(themes.length, "theme file")} at commit ${commit.slice(0, 10)}, read with T3 Code's own rules. ${themes.some((t) => t.css) ? "It has custom CSS, which T3 Code only accepts when it loads nothing from outside." : "Colors only, no custom CSS."} Not tried in the app by T3 Swap.`;
// What the site keeps of a theme: enough to install it and to draw it.
const slim = ({ id, path, sha256, look, name, modes, css, animated, image }) => ({ id, path, sha256, look, name, modes, ...(css ? { css } : {}), ...(animated ? { animated } : {}), ...(image ? { image } : {}) });

// The parts of a theme listing that come from the files, for a new listing and for a new commit.
export const themeParts = ({ owner, name, branch, commit, date, themes, picked }, today) => ({
  install: { type: "theme", repo: `https://github.com/${owner}/${name}`, ...(branch ? { branch } : {}), commit, themes: themes.map(slim), ...(picked ? { picked } : {}) },
  baseVersion: "T3 Code 0.1.15 or newer",
  lastUpdated: [date.slice(0, 10), today].sort()[0],
  files: themes.length + themes.filter((t) => t.image).length,
  webOnly: true,
  needsServer: false,
  verified: themeChecked(themes, commit, today),
});

// A theme listing at its author's newest commit, or why it stays where it is: { same } | { skip } | { bump }. A theme can't
// run code, so a file that passes the rules needs nobody's look. New themes in the same folders join
// the listing, unless it is a pick from a bigger collection (install.picked).
export async function followThemes(l, { owner, name, head, date, today }) {
  const had = l.install.themes;
  const folder = (p) => posix.dirname(p);
  const { themes: found } = await themesIn(owner, name, head);
  const now = had.map((t) => found.find((x) => x.path === t.path)).filter(Boolean);
  if (now.length < had.length) return { skip: "a theme file is gone or no longer valid at the newest commit, so it keeps the pinned ones" };
  // Somebody else's themes would hang under this author's name.
  const fresh = l.install.picked || makers(found) > 1 ? [] : found.filter((x) => !had.some((t) => t.path === x.path || t.id === x.id) && had.some((t) => folder(t.path) === folder(x.path)));
  const themes = [...now, ...fresh].slice(0, MOST);
  if (themes.length === had.length && themes.every((t, i) => t.sha256 === had[i].sha256 && t.image === had[i].image)) return { same: true };
  const { newer, staleText, ...rest } = l;
  return { bump: { ...rest, ...themeParts({ owner, name, branch: l.install.branch, commit: head, date, themes, picked: l.install.picked }, today), autoUpdated: today } };
}
