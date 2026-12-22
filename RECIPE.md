# Mittens

A popup that opens OpenCode on the latest version of a chosen repo and branch.
The person picks a git repo, then a branch (or types a new one); the branch gets
a clean, verified-up-to-date checkout (a git worktree when needed), and OpenCode
opens there in a split or a new tab.

![Mittens](preview.png)

## What you see

- A popup at the top of the window, 640 px wide, 70% of the window high, `popover` background, 14 px padding.
- Header row: title (15 px, semibold, `foreground`) "Open OpenCode in…" or "Branch for <repo>", and a hint on the right (11 px, `dim`): "↵ next · Esc" on step 1, "↵ split · ⌘↵ tab · Esc back" on step 2.
- A 36 px search field with a 1 px `accent` border, 9 px radius, `background` fill.
- A status line while git works (12 px, `working` color: "Fetching origin…", "Pulling master…").
- Errors in a `raised` box with `blocked` text, showing the failing git command and its output.
- A scrolling list of 30 px rows, 7 px radius, `hover` background on the selected row.
  - Repo rows: repo name on the left, parent path relative to home on the right (11 px, `dim`).
  - Branch rows: branch name (semibold for the default), and "default", "checked out" or "new worktree" on the right.
  - A "+ Create <name>" row (accent "+") with "from latest origin/master".
  - With uncommitted changes: a red line "<n> uncommitted change(s). What now?" and three rows: Stash, Discard (in `blocked`), Open as-is.

## How it behaves

- Step 1 lists git repos (folders with a `.git`) up to 3 levels under `~/IdeaProjects`, `~/RiderProjects`, `~/Projects`, `~/Developer`, `~/dev`, `~/code`, `~/src`, `~/repos`, `~/workspace`, `~/git`, `~/GitHub`.
  Typing filters on all words. Ranking: exact repo name, then names starting with the query, then names containing it, then path-only matches; shorter names first within a rank. Empty query: alphabetical.
- Enter on a repo: if it isn't a git repo, open OpenCode right there. Otherwise `git fetch --prune origin`, list local and `origin/*` branches, default (`master`, else `main`) first and selected.
- A typed name matching no branch adds "+ Create <name>".
- Choosing a branch:
  - Branch already checked out (main repo or a worktree, from `git worktree list --porcelain`): use that folder.
    If it has uncommitted changes, ask: stash (`git stash push -u`), discard (`git reset --hard HEAD` + `git clean -fd`) or open as-is.
  - Otherwise `git worktree add` at `<worktrees.directory>/<repo>/<branch with / → ->` (Herdr's settings, default `~/.herdr/worktrees`), tracking `origin/<branch>` when it is only remote.
  - Then `git merge --ff-only origin/<branch>` and verify `HEAD == origin/<branch>`; otherwise show how many local commits are ahead and stop.
  - Create: `git worktree add --no-track -b <name> <path> origin/<default>`, verify it equals `origin/<default>`.
- Enter opens OpenCode in a split to the right (`terminal.open {argv, folder, place}`, `place` `"right"` for `mittens`, `"down"` for `mittens-down`); Cmd+Enter in a new tab (`tab.new {name, folder, argv}`), named `<repo>: <branch folder>` for worktrees.
- Esc goes back from step 2 (or from the uncommitted-changes question) and closes from step 1. It does nothing while git runs.

## Built from

- TypeScript in `src/` (`main.ts` view, `worktrees.ts`, `git.ts`, `repos.ts`, `opencode.ts`, `config.ts`), bundled by esbuild into `mods/mittens/main.js` with `herdr`, `gpui-kit` and `gpui-base` external.
- One mod, `mods/mittens/` (`main.js`, `mod.json` with `place: "none"`, a popup overlay at the top, and a palette entry running `mod.open {name: "mittens"}`).
- Keys: `"cmd-alt-o": "mod.open:mittens"` and `"cmd-alt-shift-o": "mod.open:mittens-down"` in `keys.json`'s `global` section.
- `mods/mittens-down/` is the same bundle built with `__SPLIT__ = "down"` (esbuild `define`, `scripts/build.mjs`): `mod.open` takes only a name, so each split direction is its own mod.
- gpui-base `InputState` + `Input`, `ScrollHandle` for keeping the selection in view.
- herdr: `exec` (`find`, `git`, `/bin/sh -c 'command -v opencode'`), `home`, `settings().worktrees`, `run` (`terminal.open`, `tab.new`), `props`, `closeOverlay`, `theme`, `checking`.

## Watch out

- Herdr only loads `main.js`: TypeScript has to be bundled to it. Types come from `herdr.d.ts` and `gpui-kit.d.ts` in `~/.config/herdr-app`; don't commit them (Herdr regenerates them per version). Theme colors need a cast to `` `#${string}` ``.

- Herdr starts programs without the login shell's PATH: resolve `opencode` with `exec` first (fallback `~/.opencode/bin/opencode`) and pass the full path in `argv`.
- `pane.split` has no folder argument and splits with `argv` start in the space's folder; use `terminal.open` with `folder` and `place`.
- `InputState` has no placeholder setter; keep one placeholder for both steps.
- Git commands can be slow on big repos; give `exec` a long timeout (120 s).
- A branch can only be checked out in one worktree: reuse the existing one instead of adding another.
- Guard `init` with `checking()` so `herdr-app check` doesn't run `find` or git.

## Done when

- ⌘⌥O opens the popup with the person's repos, and typing an exact repo name puts it first.
- Enter on a repo shows its branches with master first and selected.
- Picking master opens OpenCode in the repo folder at exactly `origin/master`.
- Picking another branch creates `~/.herdr/worktrees/<repo>/<branch>` and opens OpenCode there.
- Typing a new name and choosing "+ Create" makes a worktree on a new branch at `origin/master`.
- With uncommitted changes, Stash, Discard and Open as-is each do what they say.
- A branch with unpushed local commits stops with an error instead of opening.
