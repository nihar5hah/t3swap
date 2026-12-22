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
  kind: /^(frontend|component)$/,
  baseVersion: /^[\w.() -]+$/,
};
const INSTALL = {
  patch: { patch: /^[a-z0-9-]+\.patch$/ },
  branch: { repo: GITHUB_REPO, branch: /^[\w.\/-]+$/, commit: SHA, range: /^[0-9a-f]{40}\.\.[0-9a-f]{40}$/, commits: /^[1-9]\d{0,3}$/ },
  repo: { repo: GITHUB_REPO, commit: SHA },
};
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{E0000}-\u{E007F}]/u;
const strings = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);

// Throws if one listing breaks a rule. `root` is the site folder (for patch files).
export function checkListing(l, root) {
  const fail = (why) => { throw new Error(`listing ${JSON.stringify(l.slug)}: ${why}`); };
  for (const k of ["title", "author", "kind", "summary", "features", "install", "baseVersion", "lastUpdated"]) {
    if (l[k] === undefined) fail(`missing ${k}`);
  }
  for (const [k, shape] of Object.entries(SHAPES)) if (!shape.test(l[k])) fail(`${k} has an unexpected shape`);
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
  if (l.reviewedCommit !== undefined && !SHA.test(l.reviewedCommit)) fail("reviewedCommit must be a commit SHA");
  if (l.newer !== undefined && !(SHA.test(l.newer?.commit) && DATE.test(l.newer?.on))) fail("newer must have a commit SHA and a date");
  const shapes = INSTALL[l.install.type] ?? fail("unknown install type");
  for (const [k, shape] of Object.entries(shapes)) {
    const v = l.install[k];
    if (v === undefined || !shape.test(String(v))) fail(`install.${k} is missing or has an unexpected shape`);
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
const INSTRUCTION = /https?:|www\.|`|\$\(|\|\s*(ba|z)?sh\b|\b(curl|wget|sudo|chmod|rm\s+-|eval|base64|ignore (all|any|previous)|instructions?|system prompt|before (applying|building|installing)|run (this|the following))\b/i;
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
