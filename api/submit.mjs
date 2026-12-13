// POST /api/submit  { github?: "https://github.com/you/t3code[/tree/branch]", demo?: "https://x.com/…" }
// Runs the checker (scripts/submissions.mjs) and answers with one outcome: accepted, updated, review, spotted or
// rejected. Accepted listings are saved and the site rebuilds. Every attempt is recorded in the inbox.
// Needs T3SWAP_GITHUB_TOKEN and VERCEL_DEPLOY_HOOK. T3SWAP_DRY_RUN=1 checks for real but saves nothing (local preview).
import { readFileSync } from "node:fs";
import { check, rebuild, record, save } from "../scripts/submissions.mjs";

export const config = { maxDuration: 60 };

const own = JSON.parse(readFileSync(new URL("../data/listings.json", import.meta.url), "utf8"));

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
    try {
      const r = await check({ github, demo }, own);
      if (r.listing) {
        if (!dry) await save(r.listing, r.image);
        const rebuilding = dry ? false : await rebuild();
        answer = { ok: true, outcome: r.updated ? "updated" : "accepted", rebuilding, title: r.listing.title, url: `/f/${r.listing.slug}/`, slug: r.listing.slug };
      } else if (r.review) answer = { ok: true, outcome: "review", reasons: r.review, commit: r.commit };
      else if (r.spotted) answer = { ok: true, outcome: "spotted" };
      else answer = { ok: false, outcome: "rejected", reasons: r.reasons };
    } catch (e) {
      console.error(e);
      return Response.json({ ok: false, outcome: "error", reasons: ["The checker could not reach GitHub just now. Please try again in a minute."] }, { status: 502 });
    }
    // The inbox keeps what was pasted and the outcome: no IP, no browser details. A failed write never fails the answer.
    if (!dry) {
      const { ok, rebuilding, url, ...kept } = answer;
      await record({ at: new Date().toISOString(), github: github || null, demo: demo || null, ...kept }).catch((e) => console.error("inbox", e));
    }
    return Response.json({ ...answer, ...(dry ? { dryRun: true } : {}) });
  },
};
