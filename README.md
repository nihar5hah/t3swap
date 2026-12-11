<h1 align="center">T3 Swap</h1>

<p align="center"><b>Frontends people actually swapped in.</b><br>
A community shelf of custom frontends and components for <a href="https://t3.codes">T3 Code</a>.<br>
Copy a prompt, or hand your agent the link.</p>

<p align="center">
  <a href="https://t3swap.vercel.app"><b>t3swap.vercel.app</b></a> ·
  <a href="https://t3swap.vercel.app/launch.mp4">Watch the launch video</a> ·
  <a href="https://t3swap.vercel.app/submit/">Share a frontend</a>
</p>

<p align="center">
  <a href="https://t3swap.vercel.app/launch.mp4"><img src="docs/launch.gif" alt="The T3 Swap launch video: listing cards fly past, then land on one shelf" width="720"></a><br>
  <sub>Click for the full 41-second video with sound.</sub>
</p>

<p align="center"><a href="https://t3swap.vercel.app"><img src="docs/hero.png" alt="The T3 Swap home page" width="900"></a></p>

## What it is

T3 Code's desktop app can load your own build of its web UI (**View → Use Custom Frontend…**). People have started
building their own: a faster model picker, a workspace sidebar, a quiet reading mode.

T3 Swap puts them on one shelf. Each listing is a change to T3 Code's web UI, packaged so a coding agent can apply
it to your checkout.

## How it works

1. **Copy the prompt.** Every listing has one. Paste it into any agent thread that has your `t3code` checkout open.
2. **Let the agent apply it.** It makes a branch on your version, applies the change, checks the types and builds.
3. **Swap it in.** In T3 Code, choose **View → Use Custom Frontend…** and pick `apps/web/dist`.

You can also skip the prompt and give your agent one link:

```text
Read https://t3swap.vercel.app/llms.txt, pick the listing that adds recent models to the picker,
and apply it to my T3 Code checkout following its instructions.
```

Every listing has a plain Markdown page written for agents, at `/f/<slug>.md`. [`/llms.txt`](https://t3swap.vercel.app/llms.txt) lists them all.

## On the shelf

17 listings from 16 authors, as of 2026-12-11.

| Listing | Kind | By |
| --- | --- | --- |
| [One-click model and effort picker](https://t3swap.vercel.app/f/one-click-model-effort-picker/) | Whole UI | [@Deepusleepy](https://github.com/Deepusleepy) |
| [Recent models in the picker](https://t3swap.vercel.app/f/recent-models/) | Component | [@nihar5hah](https://github.com/nihar5hah) |
| [Speed and cache rate per thread](https://t3swap.vercel.app/f/speed-and-cache/) | Component | [@nihar5hah](https://github.com/nihar5hah) |
| [Workspace shell with groups, tabs and Mission Control](https://t3swap.vercel.app/f/workspace-shell/) | Whole UI | [@thelaggingway](https://github.com/thelaggingway) |
| [Custom frontend starter (prod + frontend/* branches)](https://t3swap.vercel.app/f/custom-frontend-starter/) | Whole UI | [@Mariolegar](https://github.com/Mariolegar) |
| [Right-hand sidebar with activity bar](https://t3swap.vercel.app/f/right-sidebar-activity-bar/) | Component | [@abdurahmon27](https://github.com/abdurahmon27) |
| [Subscription quota cards in the sidebar](https://t3swap.vercel.app/f/quota-sidebar/) | Component | [@Nnnnobel](https://github.com/Nnnnobel) |
| [Visual research workspaces](https://t3swap.vercel.app/f/research-workspace/) | Component | [@luisrodolfo10](https://github.com/luisrodolfo10) |
| [Usage burn-rate meter](https://t3swap.vercel.app/f/burn-rate-meter/) | Component | [@jurilw](https://github.com/jurilw) |
| [Dio Mode + Persian typography](https://t3swap.vercel.app/f/dio-mode/) | Whole UI | [@omid3098](https://github.com/omid3098) |
| [Thread details starts closed](https://t3swap.vercel.app/f/quiet-thread-details/) | Component | [@mateusfbsoares](https://github.com/mateusfbsoares) |
| [Usage rings in the sidebar](https://t3swap.vercel.app/f/usage-rings/) | Component | [@juliobsz](https://github.com/juliobsz) |
| [Gliding selection, reasoning slider and graphite glass](https://t3swap.vercel.app/f/glide-and-graphite/) | Whole UI | [@AllenReder](https://github.com/AllenReder) |
| [owo: a raised, rounder reskin](https://t3swap.vercel.app/f/owo-ui/) | Whole UI | [@rowoldtw](https://github.com/rowoldtw) |
| [Export chosen messages as one long screenshot](https://t3swap.vercel.app/f/bubble-screenshot/) | Component | [@tomatofqy](https://github.com/tomatofqy) |
| [GraphView: a board of your sessions](https://t3swap.vercel.app/f/graphview/) | Component | [@HonorCodes](https://github.com/HonorCodes) |
| [TAKT Web UI inside T3 Code](https://t3swap.vercel.app/f/takt-web-ui/) | Component | [@eiei114](https://github.com/eiei114) |

## Spotted

24 builds people showed off on X, with no code to install yet. They are on the home page with the author's screenshot, credit and a link to the post (`data/spotted.json`, images in `public/spotted/`). They are not listings: no prompt, no agent page. Want yours taken down or moved to the shelf? Open an issue.

## How listings are checked

A custom frontend runs with your T3 Code permissions, so the shelf is checked by hand.

- **Web UI only.** A listing must run with the stock T3 Code server. For every branch listing, the changed files
  were compared against upstream on GitHub: none touches `apps/server` or `apps/desktop`.
- **Pinned to the reviewed commits.** For a listing that lives in its author's repo, the prompt fetches the exact
  commit that was reviewed and cherry-picks an exact range of commits, not the author's branch. If the author pushes
  later, the listing does not change until it is reviewed again. The two patches hosted here change only through
  this repo's own commits.
- **Strict listing data.** The build refuses a listing whose repo, branch, commit range or links do not match a
  strict shape, or whose text holds a line break or a hidden character, so a field cannot add its own step to a
  prompt. Free text (summaries, notes, steps) is still reviewed by hand. `node check.mjs` tests the hostile cases.
- **Non-web files are named.** Some listings also change docs, a CI workflow or `AGENTS.md`. Each listing page
  says which, and the prompt tells your agent not to keep changes to `AGENTS.md`, `CLAUDE.md` or `.github/`.
- **Honest about what was run.** Each listing page says what was checked. Most community listings were reviewed
  on GitHub but **not built or run** by T3 Swap.

Please still read the diff before you build one: building a listing runs its author's code as you, and loading it
gives it your T3 Code permissions. The prompt tells your agent to read it first, too.

## Share yours

Built something for your T3 Code? Fill in [the form](https://t3swap.vercel.app/submit/). It opens a GitHub issue
with your listing as JSON. Listings go up after a manual check: the change must be web UI only, and it must
apply on the T3 Code version it names.

## Run it locally

No dependencies. You need Node 22 or newer.

```bash
node build.mjs                          # builds dist/ from data/listings.json
node check.mjs                          # the real listings build, and hostile ones are refused
python3 -m http.server -d dist 4319     # then open http://localhost:4319
```

| Path | What it is |
| --- | --- |
| `data/listings.json` | Every listing: what it changes, where it lives, the reviewed commit |
| `data/spotted.json` | Builds spotted on X: post link, screenshot, caption |
| `data/patches/` | Patch files for listings hosted here |
| `build.mjs` | Turns the listings into pages, agent Markdown and `llms.txt` |
| `public/` | Styles, the one script, fonts, screenshots and the launch video |
| `og/og.html` | Source of the share image |
| `vercel.json` | Build settings and security headers |

## Credits

- **The builders.** Every listing links to its author's repo. The work is theirs.
- **Design references.** The header and the motion were designed after studying aisdkagents.com, transitions.dev,
  dotmatrix.zzzzshawn.cloud and componentry.dev. Only measured values and ideas were used. The code here was
  written for this site.
- **Fonts.** Mona Sans, Geist Mono and Geist Pixel Square, all under the SIL Open Font License
  (licence texts in `public/fonts/`).
- **Icons.** Phosphor (MIT). Agent logos belong to their owners and are shown to name the agents T3 Code runs.
  Notices are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- **Launch video music.** "Voxel Revolution" by Kevin MacLeod (incompetech.com), licensed under
  [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).

## Licence

The site's code is [MIT](LICENSE). Each listing keeps its author's own licence, shown on its page.

T3 Swap is a community project. It is not affiliated with T3 Tools.
