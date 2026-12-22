/** Folders under your home that are searched for git repos. Missing ones are skipped. */
export const ROOTS = [
  "IdeaProjects",
  "RiderProjects",
  "Projects",
  "Developer",
  "dev",
  "code",
  "src",
  "repos",
  "workspace",
  "git",
  "GitHub",
];

/** How deep under a root a repo may sit (`~/IdeaProjects/team/repo` is 2). */
export const DEPTH = 3;

/** Where Herdr puts worktrees unless settings.json says otherwise. */
export const DEFAULT_WORKTREE_DIR = "~/.herdr/worktrees";

/** Branches tried, in order, as the default to show first and to branch from. */
export const DEFAULT_BRANCHES = ["master", "main"];

export const GIT_TIMEOUT_MS = 120_000;

/** Where Enter opens the OpenCode split: `mittens` goes right, `mittens-down` below. */
export const SPLIT = __SPLIT__;
