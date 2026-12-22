// Mittens: pick a repo, pick (or create) a branch, and open OpenCode on a clean
// checkout that is exactly at origin. See README.md.
import { View, div, type Context, type NativeElement } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { checking, closeOverlay, focused, props, run, spaces, theme } from "herdr";
import { SPLIT } from "./config";
import { findOpencode } from "./opencode";
import { findRepos, matchesAll, searchRepos, type Repo } from "./repos";
import { DirtyCheckout, Worktrees, type BranchList, type Cleanup, type Progress, type Target } from "./worktrees";

type Screen =
  | { kind: "repos" }
  | { kind: "branches"; repo: Repo; worktrees: Worktrees; list: BranchList | null }
  | { kind: "dirty"; repo: Repo; worktrees: Worktrees; list: BranchList; target: Target; path: string; files: number };

type Row =
  | { kind: "repo"; repo: Repo }
  | { kind: "branch"; name: string }
  | { kind: "create"; name: string }
  | { kind: "cleanup"; how: Cleanup | "keep"; label: string; hint: string };

/** Theme colors by name; Herdr always hands them out as hex. */
type Colors = Record<string, `#${string}`>;

const CLEANUP_ROWS: Row[] = [
  { kind: "cleanup", how: "stash", label: "Stash changes and continue", hint: "git stash -u · get them back with git stash pop" },
  { kind: "cleanup", how: "discard", label: "Discard changes and continue", hint: "git reset --hard + git clean -fd" },
  { kind: "cleanup", how: "keep", label: "Open as-is", hint: "no pull" },
];

export default class Mittens extends View {
  private screen: Screen = { kind: "repos" };
  private repos: Repo[] = [];
  private query = "";
  private selected = 0;
  private busy: string | null = null;
  private error: string | null = null;
  private opencode = "opencode";
  private input: InputState;
  private focus: ReturnType<Context["focus_handle"]>;
  private scroll: ReturnType<typeof ScrollHandle.new>;

  init(_props: unknown, cx: Context) {
    this.scroll = ScrollHandle.new();
    this.focus = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Type to filter, or a new branch name…" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      this.selected = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.choose(this.rows()[this.selected], false, cx));
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    if (checking()) return;

    cx.spawn(async (cx) => {
      [this.repos, this.opencode] = await Promise.all([findRepos(), findOpencode()]);
      cx.notify();
    });
  }

  // ── State ────────────────────────────────────────────────────────────────

  private rows(): Row[] {
    const s = this.screen;
    if (s.kind === "repos") return searchRepos(this.repos, this.query).map((repo) => ({ kind: "repo", repo }));
    if (s.kind === "dirty") return CLEANUP_ROWS;
    if (!s.list) return [];
    const rows: Row[] = s.list.branches.filter((b) => matchesAll(b, this.query)).map((name) => ({ kind: "branch", name }));
    const name = this.query.trim();
    if (name && !s.list.branches.includes(name)) rows.push({ kind: "create", name });
    return rows;
  }

  private show(screen: Screen, cx: Context, { clearQuery = true } = {}) {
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
  private task(cx: Context, work: (progress: Progress, cx: Context) => Promise<void>) {
    cx.spawn(async (cx) => {
      const progress = (msg: string) => {
        this.busy = msg;
        this.error = null;
        cx.notify();
      };
      try {
        await work(progress, cx);
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e);
      } finally {
        this.busy = null;
        cx.notify();
      }
    });
  }

  // ── Actions ──────────────────────────────────────────────────────────────

  private choose(row: Row | undefined, inTab: boolean, cx: Context) {
    if (!row || this.busy) return;
    const s = this.screen;
    switch (row.kind) {
      case "repo":
        return this.openRepo(row.repo, cx);
      case "branch":
      case "create":
        if (s.kind === "branches" && s.list) {
          const { repo, worktrees, list } = s;
          this.task(cx, (progress, cx) => this.openBranch(repo, worktrees, list, row, inTab, progress, cx));
        }
        return;
      case "cleanup":
        if (s.kind === "dirty") this.cleanUp(s, row.how, inTab, cx);
        return;
    }
  }

  private openRepo(repo: Repo, cx: Context) {
    const worktrees = new Worktrees(repo.path);
    this.task(cx, async (progress, cx) => {
      if (!(await worktrees.isRepo())) return this.launch(repo.path, repo.name, false);
      this.show({ kind: "branches", repo, worktrees, list: null }, cx);
      progress("Fetching branches…");
      const list = await worktrees.list();
      if (this.screen.kind === "branches" && this.screen.repo === repo) this.screen.list = list;
    });
  }

  private async openBranch(
    repo: Repo, worktrees: Worktrees, list: BranchList, target: Target, inTab: boolean, progress: Progress, cx: Context,
  ): Promise<void> {
    try {
      const path = await worktrees.prepare(target, list, progress);
      this.launch(path, this.tabName(list, repo, path), inTab);
    } catch (e) {
      if (!(e instanceof DirtyCheckout)) throw e;
      this.show({ kind: "dirty", repo, worktrees, list, target, path: e.path, files: e.files }, cx, { clearQuery: false });
    }
  }

  private cleanUp(s: Extract<Screen, { kind: "dirty" }>, how: Cleanup | "keep", inTab: boolean, cx: Context) {
    if (how === "keep") return this.launch(s.path, this.tabName(s.list, s.repo, s.path), inTab);
    this.task(cx, async (progress, cx) => {
      progress(how === "stash" ? "Stashing changes…" : "Discarding changes…");
      await s.worktrees.clean(s.path, how, s.target.name);
      this.show({ kind: "branches", repo: s.repo, worktrees: s.worktrees, list: s.list }, cx, { clearQuery: false });
      await this.openBranch(s.repo, s.worktrees, s.list, s.target, inTab, progress, cx);
    });
  }

  private back(cx: Context) {
    const s = this.screen;
    if (this.busy) return;
    if (s.kind === "repos") return closeOverlay(props().overlay);
    if (s.kind === "dirty") return this.show({ kind: "branches", repo: s.repo, worktrees: s.worktrees, list: s.list }, cx, { clearQuery: false });
    this.show({ kind: "repos" }, cx);
  }

  private launch(folder: string, name: string, inTab: boolean) {
    const hasSpace = spaces().some((s) => s.active);
    const hasPane = !!focused()?.pane;
    closeOverlay(props().overlay);
    const argv = [this.opencode];
    if (!hasSpace) run("space.new", { folder, tab: name, argv });
    else if (inTab || !hasPane) run("tab.new", { name, folder, argv });
    else run("terminal.open", { argv, folder, place: SPLIT });
  }

  private tabName(list: BranchList, repo: Repo, path: string): string {
    return path === repo.path ? repo.name : `${list.repoName}: ${path.split("/").pop()}`;
  }

  // ── View ─────────────────────────────────────────────────────────────────

  render() {
    const t = theme() as Colors;
    const rows = this.rows();
    this.selected = Math.max(0, Math.min(this.selected, rows.length - 1));
    const s = this.screen;

    return v_flex()
      .id("mittens")
      .track_focus(this.focus)
      .size_full()
      .min_h(0)
      .p(14)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") this.back(cx);
        else if (e.key === "down") this.selected = Math.min(this.selected + 1, rows.length - 1);
        else if (e.key === "up") this.selected = Math.max(this.selected - 1, 0);
        else if (e.key === "enter" && e.modifiers.platform) this.choose(rows[this.selected], true, cx);
        else return;
        this.scroll.scroll_to_item(this.selected);
        cx.stop_propagation();
        cx.notify();
      })
      .child(this.header(t))
      .child(
        h_flex().h(36).flex_none().px(10).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
          .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)),
      )
      .when(!!this.busy, (el) => el.child(div().text_size(12).text_color(t.working).child(this.busy!)))
      .when(s.kind === "dirty", (el) =>
        el.child(div().text_size(12).text_color(t.blocked).child(s.kind === "dirty" ? `${s.files} uncommitted change(s). What now?` : "")))
      .when(!!this.error, (el) =>
        el.child(div().p(8).rounded(7).bg(t.raised).text_size(12).text_color(t.blocked).child(this.error!)))
      .child(
        v_flex().id("mittens-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
          .children(this.busy ? [] : rows.map((row, i) => this.row(row, i, t))),
      );
  }

  private header(t: Colors): NativeElement {
    const s = this.screen;
    const title = s.kind === "repos" ? "Open OpenCode in…" : `Branch for ${s.repo.name}`;
    const openHint = focused()?.pane ? `↵ split ${SPLIT === "down" ? "↓" : "→"} · ⌘↵ tab` : "↵ open";
    const hint = s.kind === "repos" ? "↵ next · Esc" : `${openHint} · Esc back`;
    return h_flex().items_center()
      .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(title))
      .child(div().text_size(11).text_color(t.dim).child(hint));
  }

  private row(row: Row, i: number, t: Colors): NativeElement {
    const base = h_flex()
      .id(`mittens-${i}`)
      .h(30).flex_none().px(10).gap(8).rounded(7).items_center().cursor_pointer()
      .when(i === this.selected, (el) => el.bg(t.hover))
      .hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => this.choose(row, false, cx));
    const label = (text: string, color = t.foreground) => div().flex_1().truncate().text_color(color).child(text);
    const note = (text: string) => div().text_size(11).text_color(t.dim).child(text);

    switch (row.kind) {
      case "repo":
        return base.child(label(row.repo.name)).child(note(row.repo.parent));
      case "create":
        return base
          .child(div().w(12).text_color(t.accent).child("+"))
          .child(label(`Create ${row.name}`))
          .child(note(`from latest origin/${this.branchList()?.base ?? "master"}`));
      case "cleanup":
        return base.child(label(row.label, row.how === "discard" ? t.blocked : t.foreground)).child(note(row.hint));
      case "branch": {
        const list = this.branchList();
        const isBase = row.name === list?.base;
        const status = list?.checkedOut.has(row.name)
          ? "checked out"
          : list?.existingWorktrees.has(row.name)
            ? "existing worktree"
            : "new worktree";
        const notes = [isBase && "default", status].filter(Boolean);
        return base
          .child(label(row.name).when(isBase, (d) => d.font_semibold()))
          .child(note(notes.join(" · ")));
      }
    }
  }

  private branchList(): BranchList | null {
    const s = this.screen;
    return s.kind === "repos" ? null : s.list;
  }
}
