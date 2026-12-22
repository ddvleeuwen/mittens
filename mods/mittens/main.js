// Built from src/ by 'npm run build'. Edit the TypeScript, not this file.

// src/main.ts
import { View, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { checking, closeOverlay, focused, props, run, spaces, theme } from "herdr";

// src/config.ts
var ROOTS = [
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
  "GitHub"
];
var DEPTH = 3;
var DEFAULT_WORKTREE_DIR = "~/.herdr/worktrees";
var DEFAULT_BRANCHES = ["master", "main"];
var GIT_TIMEOUT_MS = 12e4;
var SPLIT = "right";

// src/opencode.ts
import { exec } from "herdr";
async function findOpencode() {
  const r = await exec("/bin/sh", ["-c", 'command -v opencode || ls "$HOME/.opencode/bin/opencode"']).catch(() => null);
  return r?.stdout.trim().split("\n")[0] || "opencode";
}

// src/repos.ts
import { exec as exec2, home } from "herdr";
async function findRepos() {
  const h = home();
  const found = await Promise.all(
    ROOTS.map(async (root) => {
      const r = await exec2("find", [
        `${h}/${root}`,
        "-mindepth",
        "2",
        "-maxdepth",
        String(DEPTH + 1),
        "-name",
        ".git",
        "-not",
        "-path",
        "*/node_modules/*"
      ]).catch(() => null);
      return r?.stdout.split("\n").filter(Boolean) ?? [];
    })
  );
  return found.flat().map((git) => git.slice(0, -"/.git".length)).sort((a, b) => a.localeCompare(b)).map((path) => {
    const rel = path.slice(h.length + 1).split("/");
    return { path, name: rel.pop(), parent: rel.join("/") };
  });
}
function matchesAll(text, query) {
  const haystack = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => haystack.includes(w));
}
function rank(repo, query) {
  const name = repo.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  return 3;
}
function searchRepos(repos, query) {
  const hits = repos.filter((r) => matchesAll(`${r.parent}/${r.name}`, query));
  const q = query.trim().toLowerCase();
  if (!q) return hits;
  return hits.map((repo) => ({ repo, rank: rank(repo, q) })).sort((a, b) => a.rank - b.rank || a.repo.name.length - b.repo.name.length || a.repo.path.localeCompare(b.repo.path)).map(({ repo }) => repo);
}

// src/worktrees.ts
import { home as home2, settings } from "herdr";

// src/git.ts
import { exec as exec3 } from "herdr";
var GitError = class extends Error {
};
var Git = class _Git {
  constructor(cwd) {
    this.cwd = cwd;
  }
  /** Runs git and returns trimmed stdout, or throws a GitError with git's own message. */
  async run(...args) {
    const r = await exec3("git", args, { cwd: this.cwd, timeout: GIT_TIMEOUT_MS });
    if (r.code !== 0) throw new GitError(`git ${args.join(" ")}
${(r.stderr || r.stdout).trim()}`);
    return r.stdout.trim();
  }
  /** Runs git and reports only whether it succeeded. */
  async test(...args) {
    const r = await exec3("git", args, { cwd: this.cwd, timeout: GIT_TIMEOUT_MS });
    return r.code === 0;
  }
  at(cwd) {
    return new _Git(cwd);
  }
  isRepo() {
    return this.test("rev-parse", "--is-inside-work-tree").catch(() => false);
  }
  fetch() {
    return this.run("fetch", "--prune", "origin");
  }
  head() {
    return this.run("rev-parse", "HEAD");
  }
  revParse(ref) {
    return this.run("rev-parse", ref);
  }
  hasRef(ref) {
    return this.test("rev-parse", "--verify", "--quiet", ref);
  }
  /** Number of changed or untracked files. */
  async changes() {
    const out = await this.run("status", "--porcelain");
    return out ? out.split("\n").length : 0;
  }
  /** Local and `origin/*` branch names, deduplicated. */
  async branches() {
    const out = await this.run("for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin");
    const names = out.split("\n").filter(Boolean).map((ref) => ref.replace(/^refs\/(heads|remotes\/origin)\//, "")).filter((name) => name !== "HEAD" && name !== "origin");
    return [...new Set(names)];
  }
  /** Every checkout of this repo: the main one first, then its worktrees. */
  async worktrees() {
    const out = await this.run("worktree", "list", "--porcelain");
    const byBranch = /* @__PURE__ */ new Map();
    const paths = /* @__PURE__ */ new Set();
    let main = null;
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
};

// src/worktrees.ts
var DirtyCheckout = class extends Error {
  constructor(path, files) {
    super(`${files} uncommitted change(s) in ${path}`);
    this.path = path;
    this.files = files;
  }
};
var Worktrees = class {
  git;
  constructor(repoPath) {
    this.git = new Git(repoPath);
  }
  isRepo() {
    return this.git.isRepo();
  }
  async list() {
    await this.git.fetch();
    const [{ main, byBranch, paths }, names] = await Promise.all([this.git.worktrees(), this.git.branches()]);
    const repoName = main.split("/").pop();
    const base = DEFAULT_BRANCHES.find((b) => names.includes(b)) ?? names[0] ?? DEFAULT_BRANCHES[0];
    return {
      repoName,
      base,
      branches: [base, ...names.filter((n) => n !== base).sort()],
      checkedOut: byBranch,
      existingWorktrees: new Set(names.filter((n) => paths.has(this.pathFor(repoName, n))))
    };
  }
  /** Stashes or throws away the changes in a checkout. */
  async clean(path, how, label) {
    const git = this.git.at(path);
    if (how === "stash") {
      await git.run("stash", "push", "--include-untracked", "-m", `mittens: before updating ${label}`);
    } else {
      await git.run("reset", "--hard", "HEAD");
      await git.run("clean", "-fd");
    }
  }
  /** Returns the folder to open, on exactly `origin/<branch>` (or the base, for a new branch). */
  async prepare(target, list, progress) {
    progress("Fetching origin\u2026");
    await this.git.fetch();
    const { byBranch, paths } = await this.git.worktrees();
    return target.kind === "create" ? this.create(target.name, list, paths, progress) : this.update(target.name, list, byBranch.get(target.name), paths, progress);
  }
  async create(name, list, paths, progress) {
    const from = `origin/${list.base}`;
    const path = this.pathFor(list.repoName, name);
    if (paths.has(path)) {
      const files = await this.git.at(path).changes();
      if (files) throw new DirtyCheckout(path, files);
      progress(`Creating ${name} from ${from}\u2026`);
      await this.git.at(path).run("checkout", "--no-track", "-b", name, from);
    } else {
      progress(`Creating ${name} from ${from}\u2026`);
      await this.git.run("worktree", "add", "--no-track", "-b", name, path, from);
    }
    await this.assertAt(path, from);
    return path;
  }
  async update(name, list, existing, paths, progress) {
    const remote = `origin/${name}`;
    const [hasRemote, hasLocal] = await Promise.all([
      this.git.hasRef(`refs/remotes/${remote}`),
      this.git.hasRef(`refs/heads/${name}`)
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
        progress(`Checking out ${name}\u2026`);
        if (hasLocal) await this.git.at(path).run("checkout", name);
        else await this.git.at(path).run("checkout", "--track", "-b", name, remote);
      } else {
        progress(`Creating worktree for ${name}\u2026`);
        if (hasLocal) await this.git.run("worktree", "add", path, name);
        else await this.git.run("worktree", "add", "--track", "-b", name, path, remote);
      }
    }
    if (!hasRemote) return path;
    progress(`Pulling ${name}\u2026`);
    await this.git.at(path).run("merge", "--ff-only", remote);
    await this.assertAt(path, remote);
    return path;
  }
  /** Proves the checkout is exactly at `ref`, or explains why not. */
  async assertAt(path, ref) {
    const git = this.git.at(path);
    const [head, want] = await Promise.all([git.head(), git.revParse(ref)]);
    if (head === want) return;
    const ahead = await git.run("rev-list", "--count", `${ref}..HEAD`);
    throw new GitError(`${path} is not at ${ref} (${ahead} local commit(s) not on origin). Push or reset it first.`);
  }
  /** `<worktrees.directory>/<repo>/<branch>`, as Herdr's own New worktree does. */
  pathFor(repoName, branch) {
    const worktrees = settings().worktrees;
    const dir = (worktrees?.directory ?? DEFAULT_WORKTREE_DIR).replace(/^~(?=\/|$)/, home2()).replace(/\/+$/, "");
    return `${dir}/${repoName}/${branch.replaceAll("/", "-")}`;
  }
};

// src/main.ts
var CLEANUP_ROWS = [
  { kind: "cleanup", how: "stash", label: "Stash changes and continue", hint: "git stash -u \xB7 get them back with git stash pop" },
  { kind: "cleanup", how: "discard", label: "Discard changes and continue", hint: "git reset --hard + git clean -fd" },
  { kind: "cleanup", how: "keep", label: "Open as-is", hint: "no pull" }
];
var Mittens = class extends View {
  screen = { kind: "repos" };
  repos = [];
  query = "";
  selected = 0;
  busy = null;
  error = null;
  opencode = "opencode";
  input;
  focus;
  scroll;
  init(_props, cx) {
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Type to filter, or a new branch name\u2026" });
    this.input.on("change", (_e, cx2) => {
      this.query = this.input.value();
      this.selected = 0;
      cx2.notify();
    });
    this.input.on("submit", (_e, cx2) => this.choose(this.rows()[this.selected], false, cx2));
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    if (checking()) return;
    cx.spawn(async (cx2) => {
      [this.repos, this.opencode] = await Promise.all([findRepos(), findOpencode()]);
      cx2.notify();
    });
  }
  // ── State ────────────────────────────────────────────────────────────────
  rows() {
    const s = this.screen;
    if (s.kind === "repos") return searchRepos(this.repos, this.query).map((repo) => ({ kind: "repo", repo }));
    if (s.kind === "dirty") return CLEANUP_ROWS;
    if (!s.list) return [];
    const rows = s.list.branches.filter((b) => matchesAll(b, this.query)).map((name2) => ({ kind: "branch", name: name2 }));
    const name = this.query.trim();
    if (name && !s.list.branches.includes(name)) rows.push({ kind: "create", name });
    return rows;
  }
  show(screen, cx, { clearQuery = true } = {}) {
    this.screen = screen;
    this.selected = 0;
    this.error = null;
    if (clearQuery) {
      this.input.set_value("");
      this.query = "";
    }
    this.input.focus();
    cx.notify();
  }
  /**
   * Runs a step, showing progress and turning failures into a message instead of closing.
   * `work` gets the task's own context: the one passed in is only valid until this call returns.
   */
  task(cx, work) {
    cx.spawn(async (cx2) => {
      const progress = (msg) => {
        this.busy = msg;
        this.error = null;
        cx2.notify();
      };
      try {
        await work(progress, cx2);
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e);
      } finally {
        this.busy = null;
        cx2.notify();
      }
    });
  }
  // ── Actions ──────────────────────────────────────────────────────────────
  choose(row, inTab, cx) {
    if (!row || this.busy) return;
    const s = this.screen;
    switch (row.kind) {
      case "repo":
        return this.openRepo(row.repo, cx);
      case "branch":
      case "create":
        if (s.kind === "branches" && s.list) {
          const { repo, worktrees, list } = s;
          this.task(cx, (progress, cx2) => this.openBranch(repo, worktrees, list, row, inTab, progress, cx2));
        }
        return;
      case "cleanup":
        if (s.kind === "dirty") this.cleanUp(s, row.how, inTab, cx);
        return;
    }
  }
  openRepo(repo, cx) {
    const worktrees = new Worktrees(repo.path);
    this.task(cx, async (progress, cx2) => {
      if (!await worktrees.isRepo()) return this.launch(repo.path, repo.name, false);
      this.show({ kind: "branches", repo, worktrees, list: null }, cx2);
      progress("Fetching branches\u2026");
      const list = await worktrees.list();
      if (this.screen.kind === "branches" && this.screen.repo === repo) this.screen.list = list;
    });
  }
  async openBranch(repo, worktrees, list, target, inTab, progress, cx) {
    try {
      const path = await worktrees.prepare(target, list, progress);
      this.launch(path, this.tabName(list, repo, path), inTab);
    } catch (e) {
      if (!(e instanceof DirtyCheckout)) throw e;
      this.show({ kind: "dirty", repo, worktrees, list, target, path: e.path, files: e.files }, cx, { clearQuery: false });
    }
  }
  cleanUp(s, how, inTab, cx) {
    if (how === "keep") return this.launch(s.path, this.tabName(s.list, s.repo, s.path), inTab);
    this.task(cx, async (progress, cx2) => {
      progress(how === "stash" ? "Stashing changes\u2026" : "Discarding changes\u2026");
      await s.worktrees.clean(s.path, how, s.target.name);
      this.show({ kind: "branches", repo: s.repo, worktrees: s.worktrees, list: s.list }, cx2, { clearQuery: false });
      await this.openBranch(s.repo, s.worktrees, s.list, s.target, inTab, progress, cx2);
    });
  }
  back(cx) {
    const s = this.screen;
    if (this.busy) return;
    if (s.kind === "repos") return closeOverlay(props().overlay);
    if (s.kind === "dirty") return this.show({ kind: "branches", repo: s.repo, worktrees: s.worktrees, list: s.list }, cx, { clearQuery: false });
    this.show({ kind: "repos" }, cx);
  }
  launch(folder, name, inTab) {
    const hasSpace = spaces().some((s) => s.active);
    const hasPane = !!focused()?.pane;
    closeOverlay(props().overlay);
    const argv = [this.opencode];
    if (!hasSpace) run("space.new", { folder, tab: name, argv });
    else if (inTab || !hasPane) run("tab.new", { name, folder, argv });
    else run("terminal.open", { argv, folder, place: SPLIT });
  }
  tabName(list, repo, path) {
    return path === repo.path ? repo.name : `${list.repoName}: ${path.split("/").pop()}`;
  }
  // ── View ─────────────────────────────────────────────────────────────────
  render() {
    const t = theme();
    const rows = this.rows();
    this.selected = Math.max(0, Math.min(this.selected, rows.length - 1));
    const s = this.screen;
    return v_flex().id("mittens").track_focus(this.focus).size_full().min_h(0).p(14).gap(10).bg(t.popover).text_size(13).on_key_down((e, cx) => {
      if (e.key === "escape") this.back(cx);
      else if (e.key === "down") this.selected = Math.min(this.selected + 1, rows.length - 1);
      else if (e.key === "up") this.selected = Math.max(this.selected - 1, 0);
      else if (e.key === "enter" && e.modifiers.platform) this.choose(rows[this.selected], true, cx);
      else return;
      this.scroll.scroll_to_item(this.selected);
      cx.stop_propagation();
      cx.notify();
    }).child(this.header(t)).child(
      h_flex().h(36).flex_none().px(10).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background).child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground))
    ).when(!!this.busy, (el) => el.child(div().text_size(12).text_color(t.working).child(this.busy))).when(s.kind === "dirty", (el) => el.child(div().text_size(12).text_color(t.blocked).child(s.kind === "dirty" ? `${s.files} uncommitted change(s). What now?` : ""))).when(!!this.error, (el) => el.child(div().p(8).rounded(7).bg(t.raised).text_size(12).text_color(t.blocked).child(this.error))).child(
      v_flex().id("mittens-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).children(this.busy ? [] : rows.map((row, i) => this.row(row, i, t)))
    );
  }
  header(t) {
    const s = this.screen;
    const title = s.kind === "repos" ? "Open OpenCode in\u2026" : `Branch for ${s.repo.name}`;
    const openHint = focused()?.pane ? `\u21B5 split ${SPLIT === "down" ? "\u2193" : "\u2192"} \xB7 \u2318\u21B5 tab` : "\u21B5 open";
    const hint = s.kind === "repos" ? "\u21B5 next \xB7 Esc" : `${openHint} \xB7 Esc back`;
    return h_flex().items_center().child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(title)).child(div().text_size(11).text_color(t.dim).child(hint));
  }
  row(row, i, t) {
    const base = h_flex().id(`mittens-${i}`).h(30).flex_none().px(10).gap(8).rounded(7).items_center().cursor_pointer().when(i === this.selected, (el) => el.bg(t.hover)).hover((st) => st.bg(t.hover)).on_click((_e, cx) => this.choose(row, false, cx));
    const label = (text, color = t.foreground) => div().flex_1().truncate().text_color(color).child(text);
    const note = (text) => div().text_size(11).text_color(t.dim).child(text);
    switch (row.kind) {
      case "repo":
        return base.child(label(row.repo.name)).child(note(row.repo.parent));
      case "create":
        return base.child(div().w(12).text_color(t.accent).child("+")).child(label(`Create ${row.name}`)).child(note(`from latest origin/${this.branchList()?.base ?? "master"}`));
      case "cleanup":
        return base.child(label(row.label, row.how === "discard" ? t.blocked : t.foreground)).child(note(row.hint));
      case "branch": {
        const list = this.branchList();
        const isBase = row.name === list?.base;
        const status = list?.checkedOut.has(row.name) ? "checked out" : list?.existingWorktrees.has(row.name) ? "existing worktree" : "new worktree";
        const notes = [isBase && "default", status].filter(Boolean);
        return base.child(label(row.name).when(isBase, (d) => d.font_semibold())).child(note(notes.join(" \xB7 ")));
      }
    }
  }
  branchList() {
    const s = this.screen;
    return s.kind === "repos" ? null : s.list;
  }
};
export {
  Mittens as default
};
