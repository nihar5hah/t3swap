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

1. **Copy the prompt.** Search the shelf or pick a topic (sidebar, usage, looks, boards…), then paste the listing's prompt
   to an agent in T3 Code. If you have no `t3code` checkout yet, the prompt tells your agent to clone it.
2. **Let the agent apply it.** It makes a branch on your version, applies the change, checks the types and builds.
3. **Swap it in.** In T3 Code, choose **View → Use Custom Frontend…** and pick `apps/web/dist`.

You can also skip the prompt and give your agent one link:

```text
Read https://t3swap.vercel.app/llms.txt, pick the listing that adds recent models to the picker,
and apply it to my T3 Code checkout following its instructions.
```

Every listing has a plain Markdown page written for agents, at `/f/<slug>.md`. [`/llms.txt`](https://t3swap.vercel.app/llms.txt) lists them all.

## On the shelf

<!-- listings:start -->
The 31 listings below were added one by one, from 29 authors, as of 2026-12-23. New ones arrive through
[the form](https://t3swap.vercel.app/submit/) and go live on their own once they pass the checker, so the site may
show more than this table. Every listing was made after T3 Code added Use Custom Frontend (0.1.16-nightly.20261208.5927).

| Listing | Kind | By |
| --- | --- | --- |
| [One-click model and effort picker](https://t3swap.vercel.app/f/one-click-model-effort-picker/) | Whole UI | [@Deepusleepy](https://github.com/Deepusleepy) |
| [Recent models in the picker](https://t3swap.vercel.app/f/recent-models/) | Component | [@nihar5hah](https://github.com/nihar5hah) |
| [Speed and cache rate per thread](https://t3swap.vercel.app/f/speed-and-cache/) | Component | [@nihar5hah](https://github.com/nihar5hah) |
| [Ascend: run every agent from one workspace](https://t3swap.vercel.app/f/workspace-shell/) | Whole UI | [@thelaggingway](https://github.com/thelaggingway) |
| [Right-hand sidebar with activity bar](https://t3swap.vercel.app/f/right-sidebar-activity-bar/) | Component | [@abdurahmon27](https://github.com/abdurahmon27) |
| [Subscription quota cards in the sidebar](https://t3swap.vercel.app/f/quota-sidebar/) | Component | [@Nnnnobel](https://github.com/Nnnnobel) |
| [Dio Mode + Persian typography](https://t3swap.vercel.app/f/dio-mode/) | Whole UI | [@omid3098](https://github.com/omid3098) |
| [Thread details starts closed](https://t3swap.vercel.app/f/quiet-thread-details/) | Component | [@mateusfbsoares](https://github.com/mateusfbsoares) |
| [Usage rings in the sidebar](https://t3swap.vercel.app/f/usage-rings/) | Component | [@juliobsz](https://github.com/juliobsz) |
| [Liquid Glass: gliding selection, reasoning slider and graphite](https://t3swap.vercel.app/f/glide-and-graphite/) | Whole UI | [@AllenReder](https://github.com/AllenReder) |
| [owo: a raised, rounder reskin](https://t3swap.vercel.app/f/owo-ui/) | Whole UI | [@rowoldtw](https://github.com/rowoldtw) |
| [Export chosen messages as one long screenshot](https://t3swap.vercel.app/f/bubble-screenshot/) | Component | [@tomatofqy](https://github.com/tomatofqy) |
| [GraphView: a board of your sessions](https://t3swap.vercel.app/f/graphview/) | Component | [@HonorCodes](https://github.com/HonorCodes) |
| [TAKT Web UI inside T3 Code](https://t3swap.vercel.app/f/takt-web-ui/) | Component | [@eiei114](https://github.com/eiei114) |
| [Thread tags in the sidebar](https://t3swap.vercel.app/f/thread-tags/) | Component | [@Guria](https://github.com/Guria) |
| [t3+: pixel-art bots, dithered glow and usage widgets](https://t3swap.vercel.app/f/t3plus/) | Whole UI | [@arjundgupta](https://github.com/arjundgupta) |
| [Repo pages and Linear-style PRs](https://t3swap.vercel.app/f/repo-pages/) | Whole UI | [@reazndev](https://github.com/reazndev) |
| [T3 Grid (Fleet): one canvas for every agent and machine](https://t3swap.vercel.app/f/t3-grid/) | Component | [@Lxvi101](https://github.com/Lxvi101) |
| [Arabic, right to left](https://t3swap.vercel.app/f/arabic-rtl/) | Whole UI | [@3ssiri](https://github.com/3ssiri) |
| [Luna: a quieter T3 Code](https://t3swap.vercel.app/f/luna/) | Whole UI | [@masonxxyz](https://github.com/masonxxyz) |
| [Redesign, layer 1: shell, menus and dialogs](https://t3swap.vercel.app/f/redesign-shell/) | Whole UI | [@maria-rcks](https://github.com/maria-rcks) |
| [Aperture: edit a passage of a reply in place](https://t3swap.vercel.app/f/aperture/) | Component | [@RolandSherwin](https://github.com/RolandSherwin) |
| [Realms and virtual folders for the sidebar](https://t3swap.vercel.app/f/g3code-realms/) | Component | [@gsemet](https://github.com/gsemet) |
| [bot2bot inbox: bring a message from another bot into a thread](https://t3swap.vercel.app/f/bot2bot-inbox/) | Component | [@zabrodsk](https://github.com/zabrodsk) |
| [Live agent tokens per second chart in the sidebar](https://t3swap.vercel.app/f/agent-throughput/) | Component | [@paukraft](https://github.com/paukraft) |
| [Vim mode for the composer, and Vimium keys for the chat](https://t3swap.vercel.app/f/vim-mode/) | Component | [@radiantjade](https://github.com/radiantjade) |
| [OpenBot agents above your thread list](https://t3swap.vercel.app/f/t3-openbot/) | Component | [@MateuszJuszczyk](https://github.com/MateuszJuszczyk) |
| [Captains: permanent agents with pixel faces in the sidebar](https://t3swap.vercel.app/f/captains/) | Component | [@SoulSniper-V2](https://github.com/SoulSniper-V2) |
| [Composer HUD: live tok/s, quota bars and a context ring](https://t3swap.vercel.app/f/composer-hud/) | Component | [@Daizhdd](https://github.com/Daizhdd) |
| [Quota tanks and a strategy tab](https://t3swap.vercel.app/f/quota-tanks/) | Component | [@camsaudiovisual](https://github.com/camsaudiovisual) |
| [Live token counter in thread details](https://t3swap.vercel.app/f/live-token-counter/) | Component | [@camsaudiovisual](https://github.com/camsaudiovisual) |
<!-- listings:end -->

## Spotted in the wild

23 more builds people showed off on X, with no code to install. They are on the home page with the author's
screenshot, credit and a link to the post. Each one has a prompt too: your agent downloads the screenshot and
rebuilds something like it in T3 Code's web UI, crediting the author. The data is in `data/spotted.json`, the
images in `public/spotted/`, and every card has an agent page at `/s/<handle>.md`. Want yours taken down, or
moved to the shelf? [Open an issue](https://github.com/nihar5hah/t3swap/issues), or share the code through the form.

## How listings are checked

There are two ways onto the shelf, and each listing page says which one it took:

- **Added one by one.** Each listing in `data/listings.json` was checked against GitHub before it went on, mostly by AI
  agents working for the owner. Its page says what was checked and what wasn't.
- **Added automatically.** Someone pastes a GitHub link into the form, a program checks it (below), and it goes
  live if it passes. **No person reads it first.** Its page says "Added automatically … not reviewed by a person".
- **Auto-updated.** When the author of a listing pushes newer work, a scheduled check can move the listing to it
  ([below](#auto-updates)). The page then says "Auto-updated on … not reviewed by a person".

What every listing gets, either way:

- **Web UI only.** A listing must load in the stock T3 Code app. If part of one needs the server, or it runs its own
  background service, its card and page say so. For every branch listing, the changed files
  were compared against upstream on GitHub: none touches `apps/server` or `apps/desktop`.
- **Pinned to exact commits.** For a listing that lives in its author's repo, the prompt fetches one exact commit
  and cherry-picks an exact range of commits, not the author's branch. If the author pushes later, the pin moves
  only when the new code passes the automatic checks ([auto-updates](#auto-updates)); otherwise the page says
  "Newer version available, not reviewed" and keeps the old pin. The patches hosted here change only through
  this repo's own commits.
- **Strict listing data.** The build refuses a listing whose repo, branch, commit range or links do not match a
  strict shape, or whose text holds a line break or a hidden character, so a field cannot add its own step to a
  prompt. Free text (summaries, notes, steps) is still checked one listing at a time. `node check.mjs` tests the hostile cases.
- **Non-web files are named.** Some listings also change docs, a CI workflow or `AGENTS.md`. Each listing page
  says which, and the prompt tells your agent not to keep changes to `AGENTS.md`, `CLAUDE.md` or `.github/`.
- **Tried on the current T3 Code.** Where the install step is a cherry-pick or a patch, a script applies it to the latest
  stable T3 Code and the listing says "applies cleanly to 0.1.17" or "3 files conflict on 0.1.17"
  ([`scripts/compat.mjs`](scripts/compat.mjs)). That is a merge in git, not a build: clean doesn't mean it works. It
  runs again when a pin or T3 Code's version changes. Listings with their own installer have no such label.
- **Honest about what was run.** Each listing page says what was checked. No listing was built or run by T3 Swap
  unless its page says so.

What the automatic checker does ([`scripts/submissions.mjs`](scripts/submissions.mjs), run by
[`api/submit.mjs`](api/submit.mjs)). It runs once to show you a preview of your card, and again when you publish. Each
submission gets one outcome:

| Outcome | When | What happens |
| --- | --- | --- |
| **Accepted** | T3 Code with your changes on GitHub (a fork, or a copy that kept T3 Code's history), changing nothing in `apps/server` or `apps/desktop`, newer than Use Custom Frontend | Live in about a minute. Resubmitting the same branch updates it. |
| **Review** | There is code, but it also changes the server or desktop app, doesn't share T3 Code's history, or is too big to check | Saved for an AI agent on GitHub ([the queue](#the-queue)), which lists it or says why not. The form page shows the answer. |
| **Spotted** | Only a demo post or video, no code | Saved as a suggestion for Spotted, which is picked by hand. |
| **Rejected** | Broken link, older than 8 December 2026, a GitHub account under 7 days old, more than 5 listings per account, or already listed | Not listed; the form gives every reason, and links the listing or suggests a branch where it can. |

- For a copy that isn't a GitHub fork, the checker walks its history (up to 300 commits) to find the commit it
  shares with T3 Code, then reads the changes from there.
- A change that is mostly the same code as a listing on the shelf doesn't go live by itself, whoever committed it:
  [`scripts/prints.mjs`](scripts/prints.mjs) compares the lines, and a close match goes to [the queue](#the-queue).
- It pins the exact commits, like every other listing. The install prompt cherry-picks them and skips merge commits.
- The title, summary and list of changes come from the repo: its README (only if the author changed it), its
  description, its branch name and its commit messages. They must be short plain prose: no links, code, commands
  or instructions to an agent. This is a word list, so it stops the obvious attempts, not every possible one. The form
  offers up to three titles and descriptions found this way. It takes no free text, because anyone can send anyone's link.
- The cover is the repo's own social preview image, an image the author added to the README, or an image file
  the author added, in that order. Badges, SVGs and images from other sites are skipped. With none, the card
  shows the T3 dot loader. The image is copied, so it can't be swapped later.
- Accepted listings are not committed to this repo. They live in the `submissions` release of
  [nihar5hah/t3swap-submissions](https://github.com/nihar5hah/t3swap-submissions), which the site build downloads.
  Every attempt is also saved, as one small file, in its `inbox` release: what was pasted, the outcome and the
  reasons. No IP address or browser details. The checker's token can write only to that repo.

Looking after it (with `T3SWAP_GITHUB_TOKEN=$(gh auth token)` in front of each):

```bash
node scripts/submissions.mjs inbox           # counts by outcome, and what is waiting for review
node scripts/submissions.mjs done <entry>    # take an entry off the review queue
node scripts/submissions.mjs remove <slug>   # take an accepted listing down
```

### Auto-updates

Every 4 hours a GitHub Action ([`.github/workflows/auto-update.yml`](.github/workflows/auto-update.yml)) runs
[`scripts/auto-update.mjs`](scripts/auto-update.mjs) on each listing in `data/listings.json` that is pinned to a
commit in its author's repo. It follows the listing's branch, or the repo's default branch. (Listings added with the
form update when their author submits the same link again.) A newer commit goes live by itself only if:

- **Its changes stay in the web UI.** For T3 Code forks and copies, the author's whole change on top of T3 Code
  may touch `apps/web`, docs, CI and images, plus files the last hand check already covered. A branch rebased onto a
  newer T3 Code is fine, and so is a pull request merged with a merge commit that adds nothing; any other merge
  is not, because the prompt cherry-picks commits and skips merges. For a repo that isn't T3 Code (an installer, a patch and a script), only docs or a patch file whose new
  parts are `apps/web` changes may change: anything else is code the install runs. Agent instruction files
  (`AGENTS.md`, `CLAUDE.md`), a README the install steps follow and build code (`*.config.ts`, `apps/web/vite/`)
  count as code.
- **It adds no network code.** No new `fetch`, socket, event stream, beacon, Node network, file or process API,
  `curl` or `wget`, and no new URL outside this computer, compared with what was already there. A URL in a
  comment is fine; a call never is. This is a pattern scan, so it catches plain network code, not code written to
  hide.
- **It changes no dependencies** (`package.json` or a lockfile), and stays under 250 commits and 300 files.
- **The listing still passes the site's rules.** Title, summary and features don't change in an update.

If it passes, the pin, commit count, size, base version, date and "Checked" text move to the new commit, and the
page says "Auto-updated on … not reviewed by a person". If not, the old pin stays, the page says "Newer version
available, not reviewed", and an issue titled "Auto-update held: <slug>" says why. If the code itself is gone from
GitHub, the listing leaves the site and comes back by itself if the code does. Nothing it writes says reviewed or
tested.

What the script holds goes to [the queue](#the-queue).

- **Pause one:** set `"autoUpdate": false` on the listing in `data/listings.json`.
- **Authors can opt out:** add the topic `t3swap-no-auto-update` to the repo on GitHub.
- **After a hand check:** repin the listing and remove `autoUpdated`, `reviewedCommit` and `newer`.
- **See what it would do:** `GITHUB_TOKEN=$(gh auth token) node scripts/auto-update.mjs --dry`.

### The queue

Held updates, submissions that need a closer look, issues and pull requests are handled on GitHub by
[`.github/workflows/queue.yml`](.github/workflows/queue.yml) and [`scripts/queue.mjs`](scripts/queue.mjs), with no person
and no computer of ours involved. It wakes up when someone opens or answers an issue or a pull request, after every
auto-update run, and when the form gets something that needs a closer look. An answer usually takes minutes. A timer catches
what was missed; GitHub often starts it hours late.
Three jobs, so that nothing which reads strangers' text can also write:

1. **Collect** reads GitHub and puts each waiting item in a folder of plain text files. Nobody's code is run.
2. **Decide** asks Claude about each folder. It can read those files and nothing else: no shell, no network tools, no write
   access. For anything that would be published, a second Claude tries to prove the first one wrong, and a "no" stops it.
3. **Apply** has write access and no AI. It checks again who asked and what may change, runs the site checks, commits,
   pushes, and only then answers.

What it may do, and for whom:

| Item | Result |
| --- | --- |
| Held update | Moves the pin, or keeps it and says why |
| Submission, or a link to code in an issue | Lists it, or says what would make it listable. The form page shows the answer |
| Question or report | Answers it. A mistake in a listing's text is fixed when both checks find it true |
| "Take my listing down", "look at my newest commit" | Done if the listing's own author asks (or the owner of this repo) |
| An author's pull request to their own listing | Never merged. Their text, links, screenshot and new commit are checked and copied into the listing, with credit in the commit, and the pull request is closed. Anything else in it is left out, and the answer says so |
| A bug or wish about the site itself | Noted, and done once the owner of this repo says so on the issue, if it only takes styles, the page script, this README or `data/spotted.json` |
| A demo with no code | Not the queue's: Spotted is picked by hand (`node scripts/submissions.mjs inbox` lists them) |
| Anything else, or in doubt | Labelled `needs-nihar` and left alone until the owner writes there. A pull request with that label is handled by hand |

An entry it wrote says "Checked by an AI agent … not reviewed by a person". It takes 4 items per run and asks Claude about
at most 24 a day, 6 per person, and the form always leaves 8 of those for the rest. If Claude or GitHub is down, items wait. It needs one secret, `CLAUDE_CODE_OAUTH_TOKEN`
(from `claude setup-token`); a run ends red when that token stops working.

Please still read the diff before you build one: building a listing runs its author's code as you, and loading it
gives it your T3 Code permissions. The prompt tells your agent to read it first, too.

## Share yours

Built something for your T3 Code? Paste a link to your repo, branch or pull request into
[the form](https://t3swap.vercel.app/submit/). It shows your card first. Publish it and it is live about a minute later;
if the code needs a closer look, the page follows it until there is an answer. No fork needed if your repo kept T3 Code's
history. For a good card, give your repo a description and a social preview image. To update a listing
you added with the form, submit the same link again. Listings added by hand follow your newer commits by themselves
([auto-updates](#auto-updates)); add the topic `t3swap-no-auto-update` to your repo to keep yours on its pin.

## Run it locally

No dependencies. You need Node 22 or newer.

```bash
node build.mjs                          # builds dist/ from data/listings.json and accepted submissions
node check.mjs                          # the real listings build, hostile ones are refused, checker rules hold
node check-queue.mjs                    # the queue's rules hold: who may ask for what, and what may change
T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/serve.mjs   # http://localhost:4319, the form checks for real but saves nothing
```

| Path | What it is |
| --- | --- |
| `data/listings.json` | Every listing: what it changes, where it lives, the reviewed commit |
| `data/patches/` | Patch files for listings hosted here |
| `build.mjs` | Turns the listings into pages, agent Markdown and `llms.txt` |
| `data/spotted.json` | Builds spotted on X: post link, screenshot, caption |
| `listing-rules.mjs` | The rules every listing must pass, shared by the build and the checker |
| `api/submit.mjs`, `scripts/submissions.mjs` | The form's endpoint and the automatic checker it runs |
| `scripts/compat.mjs`, `data/compat.json` | Tries each listing on the current stable T3 Code; the results behind the labels |
| `scripts/prints.mjs`, `data/prints.json` | A fingerprint of each listing's code, to find copies |
| `scripts/auto-update.mjs`, `.github/workflows/auto-update.yml` | Moves pins to newer commits that pass the checks, every 4 hours |
| `scripts/queue.mjs`, `.github/workflows/queue.yml` | Answers held updates, submissions, issues and pull requests by itself |
| `data/answers.json` | What the queue answered to people who used the form |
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
