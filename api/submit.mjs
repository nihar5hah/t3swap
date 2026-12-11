// POST /api/submit  { github: "https://github.com/you/t3code[/tree/branch]", demo?: "https://x.com/…" }
// Checks the link (scripts/submissions.mjs). If it passes, the listing is saved and the site rebuilds;
// if not, the reasons come back for the form to show. Needs T3SWAP_GITHUB_TOKEN and VERCEL_DEPLOY_HOOK.
import { readFileSync } from "node:fs";
import { check, rebuild, save } from "../scripts/submissions.mjs";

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
      return Response.json({ error: "Send JSON with a github link." }, { status: 400 });
    }
    try {
      const result = await check({ github: input?.github, demo: input?.demo }, own);
      if (result.reasons) return Response.json({ ok: false, reasons: result.reasons });
      await save(result.listing, result.image);
      const rebuilding = await rebuild();
      return Response.json({ ok: true, updated: result.updated, rebuilding, title: result.listing.title, url: `/f/${result.listing.slug}/` });
    } catch (e) {
      console.error(e);
      return Response.json({ ok: false, reasons: ["The checker could not reach GitHub just now. Please try again in a minute."] }, { status: 502 });
    }
  },
};
