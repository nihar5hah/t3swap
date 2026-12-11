# T3 Swap

A community shelf of [T3 Code](https://t3.codes) custom frontends and UI components. Each listing changes only T3 Code's web UI and can be loaded with **View → Use Custom Frontend…** in the desktop app.

Live: https://t3swap.vercel.app · For agents: https://t3swap.vercel.app/llms.txt

Not affiliated with T3 Tools.

## Use a listing

Every listing has a copyable agent prompt and a Markdown page (`/f/<slug>.md`) with apply instructions written for coding agents. Paste the prompt, or the link, into an agent thread that has your `pingdotgg/t3code` checkout open. Then build `apps/web` and pick `apps/web/dist` in **View → Use Custom Frontend…**.

A custom frontend runs with your T3 Code permissions. Read each diff before you build it.

## Share yours

Use the form at https://t3swap.vercel.app/submit/ (it opens a prefilled issue here), or send a pull request that adds an entry to `data/listings.json`. A listing must:

- change only the web UI (`apps/web` and the client packages it uses), or say clearly what needs server changes;
- name the T3 Code version it was built on;
- point at a public branch or include a patch in `data/patches/`.

Listings are checked by hand before they go up.

## Develop

No dependencies. `node build.mjs` writes the static site to `dist/`. `SITE_URL` sets the absolute URL used in agent links.

## License

MIT for the site. Patches in `data/patches/` modify [pingdotgg/t3code](https://github.com/pingdotgg/t3code) and are MIT licensed like it. Each listing names its own source and license.

## Design references and credits

The motion and the header were designed after studying four sites: aisdkagents.com (floating nav island, glass that
arrives on scroll, rolling "Copied" label), transitions.dev (blur-settle entrances, sliding filter pill, view
transitions), dotmatrix.zzzzshawn.cloud (dot-matrix glyphs) and componentry.dev (card entrance and hover, turning
arrow). Only measured values and ideas were used; the code in `public/` was written for this site.

Fonts: Mona Sans (OFL), Geist Mono and Geist Pixel Square (OFL, see `public/fonts/GEIST-OFL.txt`). Icons: Phosphor (MIT).
