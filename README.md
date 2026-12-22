# :cat: Mittens

A [Herdr](https://herdr.dev) mod that gets you from "I want to work on X" to
[OpenCode](https://opencode.ai) running on the latest version of the right
branch, in about three keystrokes.

Press **⌘⌥O**, type a few letters of a repo, pick a branch (or type a new one),
hit Enter. Mittens fetches, makes a git worktree if needed, fast-forwards it to
`origin`, double-checks it, and opens OpenCode there.

![Mittens](preview.png)

> Named after Mittens, the cat who was honorary mayor of Omarama, New Zealand.
> Small, harmless, somehow runs the place.

## :sparkles: What it does

1. :mag: **Pick a repo.** Mittens finds every git repo in your usual project folders.
   Type to filter; an exact name or the start of a name jumps to the top.
2. :twisted_rightwards_arrows: **Pick a branch.** It fetches `origin` and lists every local and remote
   branch, with `master` (or `main`) at the top and preselected.
   Type a name that doesn't exist yet to get **+ Create &lt;name&gt;**, a new
   branch from the latest `origin/master`.
3. :construction: **It gets the branch ready, without touching your main checkout:**
   - A branch that's already checked out (your repo folder, or an existing
     worktree) is reused.
   - Any other branch gets a git worktree in
     `~/.herdr/worktrees/<repo>/<branch>`, the same place Herdr's own
     *New worktree* uses, so the sidebar groups them under the repo.
   - It fast-forwards to `origin/<branch>` (`--ff-only`: never a merge commit,
     never throws your commits away) and checks the result is **exactly**
     `origin/<branch>`. If not, OpenCode doesn't open and you get the reason.
4. :rocket: **OpenCode opens** in a split to the right (**Enter**; below with
   **⌘⌥⇧O**) or in a new tab
   (**⌘Enter**).

If the folder that's about to open has uncommitted changes, Mittens asks first:

- :package: **Stash changes and continue** (`git stash -u`; get them back with `git stash pop`)
- :fire: **Discard changes and continue** (`git reset --hard` + `git clean -fd`; gone for good)
- :see_no_evil: **Open as-is** (no pull)

Folders that aren't git repos skip the branch step and open straight away.

## :keyboard: Keys

| Key | What it does |
|---|---|
| **⌘⌥O** | Open Mittens (OpenCode opens in a split to the right) |
| **⌘⌥⇧O** | Open Mittens (OpenCode opens in a split below) |
| type | Filter repos / branches, or type a new branch name |
| **↑ / ↓** | Move |
| **Enter** | Next step, or open OpenCode in a split (right or below) |
| **⌘Enter** | Open OpenCode in a new tab |
| **Esc** | Back to the repo list, or close |

It's also in the command palette (**⌘⇧P**) as *Mittens: open OpenCode in a repo…*.

## :inbox_tray: Install

Needs [Herdr](https://herdr.dev), [OpenCode](https://opencode.ai) and git.

:robot: **With an agent:** ask it to add `github.com/ddvleeuwen/mittens` to Herdr.

:hammer: **By hand:**

```sh
git clone https://github.com/ddvleeuwen/mittens /tmp/mittens
cp -R /tmp/mittens/mods/mittens /tmp/mittens/mods/mittens-down ~/.config/herdr-app/mods/
```

Then add the keys to the `"global"` section of `~/.config/herdr-app/keys.json`:

```json
"cmd-alt-o": "mod.open:mittens",
"cmd-alt-shift-o": "mod.open:mittens-down",
```

Herdr picks them up straight away, no restart needed.
Check it with `herdr-app check ~/.config/herdr-app/mods/mittens`.

## :wrench: Configure

In `src/config.ts` (then `npm run build`), or near the top of the built `mods/mittens/main.js`:

```js
// Where to look for git repos, relative to your home folder. Missing ones are skipped.
const ROOTS = ["IdeaProjects", "RiderProjects", "Projects", "Developer", "dev", "code", "src", "repos", "workspace", "git", "GitHub"];
// How many folders deep under a root a repo can be (~/IdeaProjects/team/repo is 2).
const DEPTH = 3;
```

Worktrees go where Herdr puts them. To change that, set this in
`~/.config/herdr-app/settings.json`:

```json
"worktrees": { "directory": "~/Developer/worktrees" }
```

OpenCode is found on your `PATH`, falling back to `~/.opencode/bin/opencode`.

## :technologist: Development

Mittens is written in TypeScript in `src/` and bundled with esbuild into
`mods/mittens/main.js` and `mods/mittens-down/main.js` (Herdr loads one
`main.js` per mod, and `mod.open` takes no arguments, so each split direction
is its own mod). The built file is committed,
so installing needs no build step.

```
src/
  main.ts       the popup: screens, rows, keys
  worktrees.ts  reuse or add a worktree, fast-forward, prove it's at origin
  git.ts        a small typed wrapper around git
  repos.ts      finding repos and ranking search results
  opencode.ts   locating the opencode binary
  config.ts     search roots, depth, defaults
scripts/build.mjs  builds mods/mittens (split right) and mods/mittens-down (split below)
```

```sh
nvm use               # Node 24
npm install
npm run types         # copy Herdr's type definitions from ~/.config/herdr-app
npm run check         # typecheck, build, herdr-app check
npm run install-local # build and copy into your Herdr
```

## :bulb: Good to know

- Mittens runs `git` in your repos: `fetch`, `worktree add`, `merge --ff-only`,
  and, only when you choose them, `stash` or `reset --hard` + `clean -fd`.
- A branch that only exists locally (never pushed) is opened without pulling.
- Old worktrees aren't cleaned up for you. Use Herdr's *Remove worktree* or
  `git worktree remove <path>`.
- :alarm_clock: Each git command times out after 2 minutes.
