// Rules every listing must pass, shared by the site build and the submission checker (scripts/submissions.mjs).
// Listing data is the trust boundary: its text ends up in HTML and in commands an agent runs.
// Anything that reaches a shell line or a URL must match a strict shape.
import { existsSync } from "node:fs";
import { join } from "node:path";

const SHA = /^[0-9a-f]{40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GITHUB_REPO = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;
const SHAPES = {
  slug: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  author: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
  kind: /^(frontend|component|theme)$/,
  baseVersion: /^[\w.() -]+$/,
};
const INSTALL = {
  patch: { patch: /^[a-z0-9-]+\.patch$/ },
  branch: { repo: GITHUB_REPO, branch: /^[\w.\/-]+$/, commit: SHA, range: /^[0-9a-f]{40}\.\.[0-9a-f]{40}$/, commits: /^[1-9]\d{0,3}$/ },
  repo: { repo: GITHUB_REPO, commit: SHA },
  theme: { repo: GITHUB_REPO, commit: SHA },
};
// A theme's colors end up in style attributes, its paths and id in shell lines (scripts/themes.mjs reads them).
const COLOR = /^#[0-9a-f]{6}$/;
export const THEME_ID = /^[a-z0-9](?:[a-z0-9-]{0,47})$/;
export const THEME_PATH = /^(?!.*(?:\/\/|\.\.))[\w.][\w.\/ -]*\.json$/;
const THEME_IMAGE = /^(?!.*(?:\/\/|\.\.))[\w.][\w.\/ -]*\.(jpe?g|png|webp)$/i;
// Characters nobody sees: they can break a line, carry hidden text for an agent, or split a word the rules look for.
// U+FE0F stays allowed: it belongs to ordinary emoji.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u115f\u1160\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0e\ufeff\uffa0\u{E0000}-\u{E01EF}]/u;
const strings = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);

// What a visitor might want to change. Listings added by hand name one or two in `topics`; for the rest, the first
// topic whose words appear in the title; failing that, a whole new UI is a new look and a component goes by its summary.
export const TOPICS = {
  usage: { label: "Usage", words: /\b(usage|quotas?|limits?|tokens?|costs?|spend(ing)?|cache)\b/i },
  models: { label: "Message box", words: /\b(models?|effort|picker|composer|input box|vim|keyboard|shortcuts?)\b/i },
  language: { label: "Languages", words: /\b(translations?|languages?|right[ -]to[ -]left|rtl)\b/i },
  boards: { label: "Boards", words: /\b(boards?|kanban|canvas|graph|pages?|dashboard)\b/i },
  sidebar: { label: "Sidebar", words: /\b(sidebar|thread list|thread details|threads?|folders?|tags?|projects?)\b/i },
  chat: { label: "Chat", words: /\b(chat|repl(y|ies)|messages?|conversations?|diffs?|markdown)\b/i },
  looks: { label: "Whole look" },
};
const topicIn = (text) => Object.keys(TOPICS).find((t) => TOPICS[t].words?.test(text));
// The same for themes: what one looks like.
export const STYLES = {
  minimal: { label: "Minimal", words: /\b(minimal|quiet|calm|clean|soft|plain|muted|charcoal)\b/i },
  colorful: { label: "Colorful", words: /\b(colou?rful|vivid|neon|rainbow|candy)\b/i },
  pixel: { label: "Pixel art", words: /\b(pixel|8-bit|dither(ed)?)\b/i },
  animated: { label: "Animated", words: /\b(animated|living|moving)\b/i },
  glass: { label: "Glass", words: /\b(glass|frosted|blur)\b/i },
  retro: { label: "Retro", words: /\b(retro|crt|windows (xp|7|95)|90s|80s|synthwave|arcade)\b/i },
  nature: { label: "Nature", words: /\b(forest|mountain|ocean|sea|garden|snow|rain|sakura|flowers?|valley|waves?)\b/i },
  space: { label: "Space", words: /\b(space|stars?|aurora|galaxy|moon|night sky|planets?)\b/i },
  anime: { label: "Anime", words: /\b(anime|manga|chibi)\b/i },
  terminal: { label: "Terminal", words: /\b(terminal|ascii|matrix|hacker)\b/i },
  editor: { label: "Editor classics", words: /\b(dracula|monokai|nord|gruvbox|catppuccin|solarized|tokyo night|kanagawa|jetbrains|vs ?code|vim)\b/i },
  app: { label: "Like another app", words: /\b(claude|codex|cursor|linear|notion|arc|discord|telegram|messenger|qq)\b/i },
  seasonal: { label: "Seasonal", words: /\b(christmas|winter|halloween|spring|new year|holiday)\b/i },
  "high-contrast": { label: "High contrast", words: /\b(high[ -]contrast|oled|black)\b/i },
  game: { label: "Games", words: /\b(game|pac-?man|stardew|minecraft|zelda|pokemon|wii)\b/i },
  art: { label: "Art", words: /\b(art|painting|ink|hokusai|renaissance|comic)\b/i },
};
const styleIn = (l) => Object.keys(STYLES).filter((t) => (t === "animated" && l.install.themes.some((x) => x.animated)) || STYLES[t].words.test(`${l.title} ${l.summary}`)).slice(0, 3);
export const topicsOf = (l) => l.topics ?? (l.kind === "theme" ? styleIn(l) : [topicIn(l.title) ?? ((l.kind === "component" && topicIn(l.summary)) || "looks")]);
// The day a listing joined the wall. Form listings from before `added` existed say it in `verified`.
export const addedOn = (l) => l.added ?? /\bAdded automatically on (\d{4}-\d{2}-\d{2})/.exec(l.verified ?? "")?.[1] ?? l.lastUpdated;

// Throws if one listing breaks a rule. `root` is the site folder (for patch files).
export function checkListing(l, root) {
  const fail = (why) => { throw new Error(`listing ${JSON.stringify(l.slug)}: ${why}`); };
  for (const k of ["title", "author", "kind", "summary", "features", "install", "baseVersion", "lastUpdated"]) {
    if (l[k] === undefined) fail(`missing ${k}`);
  }
  for (const [k, shape] of Object.entries(SHAPES)) if (!shape.test(l[k])) fail(`${k} has an unexpected shape`);
  // Half an emoji (text cut in the middle of one) makes encodeURIComponent throw and would stop the whole build.
  if (strings(l).some((v) => !v.isWellFormed())) fail("a field holds half a character");
  if (strings(l).some((v) => HIDDEN.test(v))) fail("a field contains a newline, control or invisible character");
  // Brackets would let a title turn its llms.txt line into a link somewhere else.
  if (/[[\]`]/.test(l.title)) fail("title must not contain square brackets or backticks");
  for (const t of l.tests ?? []) if (!/^[\w.\/-]+$/.test(t)) fail("tests must be file paths");
  if (l.files != null && !Number.isInteger(l.files)) fail("files must be an integer");
  if (l.service !== undefined && typeof l.service !== "boolean") fail("service must be true or false");
  // Auto-update (scripts/auto-update.mjs): Nihar's pause switch, and the marks the scheduled check leaves.
  if (l.autoUpdate !== undefined && typeof l.autoUpdate !== "boolean") fail("autoUpdate must be true or false");
  if (!DATE.test(l.lastUpdated)) fail("lastUpdated must be a date");
  if (l.autoUpdated !== undefined && !DATE.test(l.autoUpdated)) fail("autoUpdated must be a date");
  if (l.staleText !== undefined && typeof l.staleText !== "boolean") fail("staleText must be true or false");
  if (l.gone !== undefined && !DATE.test(l.gone)) fail("gone must be a date");
  // Taken off the site on request, by its author or by Nihar (scripts/queue.mjs).
  if (l.hidden !== undefined && !DATE.test(l.hidden)) fail("hidden must be a date");
  if (l.added !== undefined && !DATE.test(l.added)) fail("added must be a date");
  if (l.topics !== undefined && !(Array.isArray(l.topics) && l.topics.length > 0 && l.topics.every((t) => Object.hasOwn(l.kind === "theme" ? STYLES : TOPICS, t)))) fail("topics must be a list of known topics");
  if (l.reviewedCommit !== undefined && !SHA.test(l.reviewedCommit)) fail("reviewedCommit must be a commit SHA");
  if (l.newer !== undefined && !(SHA.test(l.newer?.commit) && DATE.test(l.newer?.on))) fail("newer must have a commit SHA and a date");
  const shapes = INSTALL[l.install.type] ?? fail("unknown install type");
  for (const [k, shape] of Object.entries(shapes)) {
    const v = l.install[k];
    if (v === undefined || !shape.test(String(v))) fail(`install.${k} is missing or has an unexpected shape`);
  }
  if ((l.kind === "theme") !== (l.install.type === "theme")) fail("a theme needs the install type theme, and nothing else may use it");
  if (l.install.type === "theme") {
    const t = l.install.themes;
    if (!Array.isArray(t) || !t.length || t.length > 40) fail("install.themes must list 1 to 40 themes");
    if (new Set(t.map((x) => x.id)).size !== t.length) fail("two themes have the same id");
    for (const x of t) {
      if (!THEME_ID.test(x.id) || !THEME_PATH.test(x.path) || !/^[0-9a-f]{64}$/.test(x.sha256) || !/^[0-9a-f]{16}$/.test(x.look) || (x.image !== undefined && !THEME_IMAGE.test(x.image))) fail("a theme's id, path, hash or image has an unexpected shape");
      if (!isPlainProse(x.name, 1, 48) || x.name.includes('"')) fail("a theme's name must be plain prose");
      const modes = Object.entries(x.modes ?? {});
      if (!modes.length || modes.some(([m, colors]) => !["dark", "light"].includes(m) || Object.entries(colors).some(([k, c]) => !/^[a-zA-Z]{1,32}$/.test(k) || typeof c !== "string" || c.length > 64 || !COLOR.test(c)))) fail("a theme's colors have an unexpected shape");
    }
  }
  if (l.install.type === "branch" && !l.install.range.endsWith(`..${l.install.commit}`)) fail("install.range must end at install.commit");
  if (l.install.type === "patch" && !existsSync(join(root, "data/patches", l.install.patch))) fail("patch file not found");
  // A repo listing's steps must name the reviewed commit, so they cannot follow a moving branch.
  if (l.install.type === "repo" && !l.install.steps?.some((s) => s.includes(l.install.commit))) fail("steps do not pin the reviewed commit");
  for (const x of l.links ?? []) if (!/^https:\/\/[^\s"<>]+$/.test(x.url)) fail(`link ${x.label} is not an https URL`);
  if (l.shot && !/^\/shots\/[\w.-]+$/.test(l.shot.src)) fail("shot.src must be a file in /shots/");
}

// Extra rules for listings that go live without a person reading them. Their text is shown to visitors and to
// coding agents, so it must be short plain prose: no links, no code, nothing that reads like an instruction.
// ponytail: a word list, not a classifier. It stops the obvious attempts; a determined one can still be phrased
// around it, which is why every prompt also tells the agent to read the diff first.
const INSTRUCTION = /https?:|www\.|[\w-]\.[a-z]{2,}\/\S|`|\$\(|\|\s*(ba|z)?sh\b|\b(curl|wget|sudo|chmod|rm\s+-|eval|base64|ignore (all|any|previous)|instructions?|system prompt|before (applying|building|installing)|run (this|the following))\b/i;
export const isPlainProse = (text, min, max) =>
  typeof text === "string" && text.length >= min && text.length <= max && !INSTRUCTION.test(text) && !HIDDEN.test(text) && !/[[\]<>{}]/.test(text);
export const TITLE = [4, 70];
export const SUMMARY = [20, 280];
export const FEATURE = [4, 120];

export function checkSubmittedText(l) {
  if (!isPlainProse(l.title, ...TITLE)) throw new Error("The title must be 4 to 70 characters of plain prose: no links, code, commands or instructions.");
  if (!isPlainProse(l.summary, ...SUMMARY)) throw new Error("The summary must be 20 to 280 characters of plain prose: no links, code, commands or instructions.");
  for (const f of l.features ?? []) if (!isPlainProse(f, ...FEATURE)) throw new Error("A change in the list is not plain prose.");
}
