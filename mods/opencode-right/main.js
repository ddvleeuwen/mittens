// Built from src/ by 'npm run build'. Edit the TypeScript, not this file.

// src/opencode-here.ts
import { View, div } from "gpui-kit";
import { checking, closeOverlay, focused, props, run, spaces } from "herdr";

// src/config.ts
var SPLIT = "right";

// src/opencode.ts
import { exec } from "herdr";
async function findOpencode() {
  const r = await exec("/bin/sh", ["-c", 'command -v opencode || ls "$HOME/.opencode/bin/opencode"']).catch(() => null);
  return r?.stdout.trim().split("\n")[0] || "opencode";
}

// src/opencode-here.ts
var OpenCodeHere = class extends View {
  init(_props, cx) {
    if (checking()) return;
    const f = focused();
    const activeSpace = spaces().find((s) => s.active);
    const folder = f?.cwd || activeSpace?.folder || void 0;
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
};
export {
  OpenCodeHere as default
};
