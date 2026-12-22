// Opens OpenCode in a split in the focused pane's folder (falling back to a new
// tab or space when none is focused), then closes itself.
import { View, div, type Context } from "gpui-kit";
import { checking, closeOverlay, focused, props, run, spaces } from "herdr";
import { SPLIT } from "./config";
import { findOpencode } from "./opencode";

export default class OpenCodeHere extends View {
  init(_props: unknown, cx: Context) {
    if (checking()) return;
    const f = focused();
    const activeSpace = spaces().find((s) => s.active);
    const folder = f?.cwd || activeSpace?.folder || undefined;
    cx.spawn(async () => {
      const opencode = await findOpencode();
      const argv = [opencode];
      closeOverlay(props().overlay);
      if (!activeSpace) run("space.new", { folder, argv });
      else if (!f?.pane) run("tab.new", { folder, argv });
      else run("terminal.open", { argv, folder, place: SPLIT });
    });
  }

  render() {
    return div();
  }
}
