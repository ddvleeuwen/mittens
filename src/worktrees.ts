import { home, settings } from "herdr";
import { DEFAULT_BRANCHES, DEFAULT_WORKTREE_DIR } from "./config";
import { Git, GitError } from "./git";

export interface BranchList {
  repoName: string;
  /** The branch shown first and used as the base for new ones. */
  base: string;
  /** `base` first, then the rest alphabetically. */
  branches: string[];
  /** Branches that already have a checkout, with its folder. */
  checkedOut: Map<string, string>;
  /** Branches whose target worktree folder already exists (e.g. on another branch or detached). */
  existingWorktrees: Set<string>;
}

export type Target = { kind: "branch"; name: string } | { kind: "create"; name: string };

export type Cleanup = "stash" | "discard";

/** Reports progress while a checkout is being prepared. */
export type Progress = (message: string) => void;

/** Thrown when the checkout about to open has uncommitted changes. */
export class DirtyCheckout extends Error {
  constructor(readonly path: string, readonly files: number) {
    super(`${files} uncommitted change(s) in ${path}`);
  }
}

/**
 * Gets branches ready to open: reuses an existing checkout or adds a worktree,
 * fast-forwards it to origin and proves it matches before handing back the folder.
 */
export class Worktrees {
  private readonly git: Git;

  constructor(repoPath: string) {
    this.git = new Git(repoPath);
  }

  isRepo(): Promise<boolean> {
    return this.git.isRepo();
  }

  async list(): Promise<BranchList> {
    await this.git.fetch();
    const [{ main, byBranch, paths }, names] = await Promise.all([this.git.worktrees(), this.git.branches()]);
    const repoName = main.split("/").pop()!;
    const base = DEFAULT_BRANCHES.find((b) => names.includes(b)) ?? names[0] ?? DEFAULT_BRANCHES[0];
    return {
      repoName,
      base,
      branches: [base, ...names.filter((n) => n !== base).sort()],
      checkedOut: byBranch,
      existingWorktrees: new Set(names.filter((n) => paths.has(this.pathFor(repoName, n)))),
    };
  }

  /** Stashes or throws away the changes in a checkout. */
  async clean(path: string, how: Cleanup, label: string): Promise<void> {
    const git = this.git.at(path);
    if (how === "stash") {
      await git.run("stash", "push", "--include-untracked", "-m", `mittens: before updating ${label}`);
    } else {
      await git.run("reset", "--hard", "HEAD");
      await git.run("clean", "-fd");
    }
  }

  /** Returns the folder to open, on exactly `origin/<branch>` (or the base, for a new branch). */
  async prepare(target: Target, list: BranchList, progress: Progress): Promise<string> {
    progress("Fetching origin…");
    await this.git.fetch();
    const { byBranch, paths } = await this.git.worktrees();
    return target.kind === "create"
      ? this.create(target.name, list, paths, progress)
      : this.update(target.name, list, byBranch.get(target.name), paths, progress);
  }

  private async create(name: string, list: BranchList, paths: Set<string>, progress: Progress): Promise<string> {
    const from = `origin/${list.base}`;
    const path = this.pathFor(list.repoName, name);
    if (paths.has(path)) {
      const files = await this.git.at(path).changes();
      if (files) throw new DirtyCheckout(path, files);
      progress(`Creating ${name} from ${from}…`);
      await this.git.at(path).run("checkout", "--no-track", "-b", name, from);
    } else {
      progress(`Creating ${name} from ${from}…`);
      await this.git.run("worktree", "add", "--no-track", "-b", name, path, from);
    }
    await this.assertAt(path, from);
    return path;
  }

  private async update(
    name: string, list: BranchList, existing: string | undefined, paths: Set<string>, progress: Progress,
  ): Promise<string> {
    const remote = `origin/${name}`;
    const [hasRemote, hasLocal] = await Promise.all([
      this.git.hasRef(`refs/remotes/${remote}`),
      this.git.hasRef(`refs/heads/${name}`),
    ]);

    let path = existing;
    if (path) {
      const files = await this.git.at(path).changes();
      if (files) throw new DirtyCheckout(path, files);
    } else {
      path = this.pathFor(list.repoName, name);
      if (paths.has(path)) {
        const files = await this.git.at(path).changes();
        if (files) throw new DirtyCheckout(path, files);
        progress(`Checking out ${name}…`);
        if (hasLocal) await this.git.at(path).run("checkout", name);
        else await this.git.at(path).run("checkout", "--track", "-b", name, remote);
      } else {
        progress(`Creating worktree for ${name}…`);
        if (hasLocal) await this.git.run("worktree", "add", path, name);
        else await this.git.run("worktree", "add", "--track", "-b", name, path, remote);
      }
    }

    if (!hasRemote) return path; // never pushed: nothing to pull
    progress(`Pulling ${name}…`);
    await this.git.at(path).run("merge", "--ff-only", remote);
    await this.assertAt(path, remote);
    return path;
  }

  /** Proves the checkout is exactly at `ref`, or explains why not. */
  private async assertAt(path: string, ref: string): Promise<void> {
    const git = this.git.at(path);
    const [head, want] = await Promise.all([git.head(), git.revParse(ref)]);
    if (head === want) return;
    const ahead = await git.run("rev-list", "--count", `${ref}..HEAD`);
    throw new GitError(`${path} is not at ${ref} (${ahead} local commit(s) not on origin). Push or reset it first.`);
  }

  /** `<worktrees.directory>/<repo>/<branch>`, as Herdr's own New worktree does. */
  private pathFor(repoName: string, branch: string): string {
    const worktrees = settings().worktrees as { directory?: string } | undefined;
    const dir = (worktrees?.directory ?? DEFAULT_WORKTREE_DIR).replace(/^~(?=\/|$)/, home()).replace(/\/+$/, "");
    return `${dir}/${repoName}/${branch.replaceAll("/", "-")}`;
  }
}
