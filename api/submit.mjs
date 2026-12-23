// POST /api/submit  { github?: "https://github.com/you/t3code[/tree/branch]", demo?: "https://x.com/…", preview?: true,
//                     title?, summary?, commit? }
// Runs the checker (scripts/submissions.mjs) and answers with one outcome: accepted, updated, review, spotted or
// rejected. With `preview` nothing is saved: the share page shows the card first. Publishing checks everything again and
// takes the title and summary picked from the ones found in the repo; `commit` is the one they saw, so a push in between shows them a new preview.
// Accepted listings are saved and the site rebuilds. Every attempt is recorded in the inbox.
// One that needs a closer look wakes the queue on GitHub (scripts/queue.mjs).
// Needs T3SWAP_GITHUB_TOKEN, T3SWAP_QUEUE_TOKEN and VERCEL_DEPLOY_HOOK. T3SWAP_DRY_RUN=1 checks for real but saves nothing (local preview).
import { readFileSync } from "node:fs";
import { paint } from "../look.mjs";
import { fillLines } from "../scripts/auto-update.mjs";
import { linesOf, printOf, printsFor, twinOf } from "../scripts/prints.mjs";
import { check, loadAccepted, rebuild, record, save, wake } from "../scripts/submissions.mjs";

export const config = { maxDuration: 60 };

const own = JSON.parse(readFileSync(new URL("../data/listings.json", import.meta.url), "utf8"));
const prints = JSON.parse(readFileSync(new URL("../data/prints.json", import.meta.url), "utf8"));
const answers = Object.values(JSON.parse(readFileSync(new URL("../data/answers.json", import.meta.url), "utf8")));
// The picked text first, and at most two others.
const choices = (found, picked) => [picked, ...found.filter((t) => t !== picked)].slice(0, 3);
const MAX_COVER = 3e6; // the reply carries the cover as text, and Vercel stops at 4.5 MB

// The listing on the wall that this change is mostly a copy of, or null. Prints of listings newer than the last updater run
// are made here, a few at most. A file or a listing GitHub won't show just now is left out of the comparison.
async function copyOf(r) {
  const [, owner, name] = /github\.com\/([^/]+)\/([^/]+)$/.exec(r.listing.install.repo);
  await fillLines(r.changes, owner, name, r.listing.install.commit).catch((e) => console.error("copies:", e.message));
  const shelf = [...own.filter((l) => l.install.commit), ...(await loadAccepted())].filter((l) => l.slug !== r.listing.slug);
  const known = { ...prints, ...(await printsFor(shelf, prints, 4)) };
  const slug = twinOf(printOf(linesOf(r.changes.files)), known, r.listing.slug);
  return slug && ([...own, ...shelf].find((l) => l.slug === slug) ?? null);
}

export default {
  async fetch(request) {
    if (request.method !== "POST") return Response.json({ error: "Use POST." }, { status: 405, headers: { allow: "POST" } });
    // Only the site's own form, not other pages posting on a visitor's behalf.
    if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Submit from the T3 Swap form." }, { status: 403 });
    let input;
    try {
      const text = await request.text();
      if (text.length > 2000) throw new Error();
      input = JSON.parse(text);
    } catch {
      return Response.json({ error: "Send JSON with a github or demo link." }, { status: 400 });
    }
    const dry = !!process.env.T3SWAP_DRY_RUN;
    const github = typeof input?.github === "string" ? input.github.slice(0, 300) : "";
    const demo = typeof input?.demo === "string" ? input.demo.slice(0, 300) : "";
    let answer;
    let preview = input?.preview === true;
    try {
      const r = await check({ github, demo, title: input?.title, summary: input?.summary }, own);
      const twin = r.changes && (await copyOf(r)); // themes have none: their files are compared by hash
      if (twin) {
        r.review = [twin.hidden || twin.gone ? "Much of its code is the same as a listing that was taken down." : `Much of its code is the same as "${twin.title}" by ${twin.author}, which is on the wall already.`];
        [r.github, r.commit, r.listing] = [github, r.listing.install.commit, undefined];
      }
      const l = r.listing;
      // Pushed since the preview: show it again instead of publishing something its author hasn't seen.
      const moved = !!l && !preview && typeof input?.commit === "string" && input.commit !== l.install.commit;
      preview ||= moved;
      const answered = r.review && answers.find((a) => a.commit === r.commit && a.outcome !== "suggested");
      if (l && preview) {
        const { title, author, summary, files, install, webOnly, shot, kind } = l;
        const cover = r.image && r.image.bytes.length <= MAX_COVER ? { type: r.image.type === "jpg" ? "jpeg" : r.image.type, data: r.image.bytes.toString("base64") } : null;
        answer = { ok: true, outcome: r.updated ? "updated" : "accepted", moved, listing: { title, author, summary, files, webOnly, kind, themes: kind === "theme" ? install.themes.map(({ name, modes }) => ({ name, paint: paint(...Object.entries(modes)[0].reverse()) })) : undefined, titles: choices(r.titles, title), summaries: choices(r.summaries, summary), commits: install.commits, branch: install.branch, commit: install.commit, credit: shot?.credit ?? null }, cover };
      } else if (l) {
        if (!dry) {
          await save(l, r.image);
          if (!(await rebuild())) console.error("the deploy hook did not start a build");
        }
        answer = { ok: true, outcome: r.updated ? "updated" : "accepted", title: l.title, url: `/f/${l.slug}/`, slug: l.slug, commit: l.install.commit };
      } else if (answered?.outcome === "listed") answer = { ok: false, outcome: "rejected", reasons: ["This is already on the wall."], url: `/f/${answered.slug}/` };
      else if (answered) answer = { ok: false, outcome: "rejected", reasons: [answered.reason] };
      else if (r.review) answer = { ok: true, outcome: "review", reasons: r.review, commit: r.commit };
      else if (r.spotted) answer = { ok: true, outcome: "spotted" };
      else answer = { ok: false, outcome: "rejected", reasons: r.reasons, ...(r.url ? { url: r.url } : {}), ...(r.branches?.length ? { branches: r.branches } : {}) };
    } catch (e) {
      console.error(e);
      return Response.json({ ok: false, outcome: "error", reasons: ["The checker could not reach GitHub just now. Please try again in a minute."] }, { status: 502 });
    }
    // The inbox keeps what was pasted and the outcome: no IP, no browser details. A failed write only fails the two outcomes that need it.
    // A preview is kept only when the answer was no, so the reasons people get turned down can be seen.
    if (!dry && (!preview || !answer.ok)) {
      const { ok, url, branches, ...kept } = answer;
      answer.id = await record({ at: new Date().toISOString(), github: github || null, demo: demo || null, ...kept }).catch((e) => console.error("inbox", e));
      // The inbox is the only thing that carries these two to the queue, so losing one must not look like success.
      if (!answer.id && (answer.outcome === "review" || answer.outcome === "spotted")) return Response.json({ ok: false, outcome: "error", reasons: ["It could not be saved just now. Please try again in a minute."] }, { status: 502 });
      // It is saved, so if this fails the queue still finds it the next time anything wakes it.
      if (answer.outcome === "review") await wake().catch((e) => console.error("the queue was not woken:", e.message));
    }
    return Response.json({ ...answer, ...(preview ? { preview } : {}), ...(dry ? { dryRun: true } : {}) });
  },
};
