import { exec } from "herdr";
import { GIT_TIMEOUT_MS } from "./config";

export class GitError extends Error {}

/** A git repository (or one of its worktrees) at a fixed folder. */
export class Git {
  constructor(readonly cwd: string) {}

  /** Runs git and returns trimmed stdout, or throws a GitError with git's own message. */
  async run(...args: string[]): Promise<string> {
    const r = await exec("git", args, { cwd: this.cwd, timeout: GIT_TIMEOUT_MS });
    if (r.code !== 0) throw new GitError(`git ${args.join(" ")}\n${(r.stderr || r.stdout).trim()}`);
    return r.stdout.trim();
  }

  /** Runs git and reports only whether it succeeded. */
  async test(...args: string[]): Promise<boolean> {
    const r = await exec("git", args, { cwd: this.cwd, timeout: GIT_TIMEOUT_MS });
    return r.code === 0;
  }

  at(cwd: string): Git {
    return new Git(cwd);
  }

  isRepo(): Promise<boolean> {
    return this.test("rev-parse", "--is-inside-work-tree").catch(() => false);
  }

  fetch(): Promise<string> {
    return this.run("fetch", "--prune", "origin");
  }

  head(): Promise<string> {
    return this.run("rev-parse", "HEAD");
  }

  revParse(ref: string): Promise<string> {
    return this.run("rev-parse", ref);
  }

  hasRef(ref: string): Promise<boolean> {
    return this.test("rev-parse", "--verify", "--quiet", ref);
  }

  /** Number of changed or untracked files. */
  async changes(): Promise<number> {
    const out = await this.run("status", "--porcelain");
    return out ? out.split("\n").length : 0;
  }

  /** Local and `origin/*` branch names, deduplicated. */
  async branches(): Promise<string[]> {
    const out = await this.run("for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin");
    const names = out
      .split("\n")
      .filter(Boolean)
      .map((ref) => ref.replace(/^refs\/(heads|remotes\/origin)\//, ""))
      .filter((name) => name !== "HEAD" && name !== "origin");
    return [...new Set(names)];
  }

  /** Every checkout of this repo: the main one first, then its worktrees. */
  async worktrees(): Promise<{ main: string; byBranch: Map<string, string>; paths: Set<string> }> {
    const out = await this.run("worktree", "list", "--porcelain");
    const byBranch = new Map<string, string>();
    const paths = new Set<string>();
    let main: string | null = null;
    for (const block of out.split("\n\n")) {
      const path = /^worktree (.+)$/m.exec(block)?.[1];
      if (!path) continue;
      main ??= path;
      if (/^prunable/m.test(block)) continue;
      paths.add(path);
      const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
      if (branch) byBranch.set(branch, path);
    }
    return { main: main ?? this.cwd, byBranch, paths };
  }
}
