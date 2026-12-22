// Builds one Herdr mod per entry point and split direction.
import { build } from "esbuild";

const MODS = [
  { mod: "mittens", entry: "src/main.ts", split: "right" },
  { mod: "mittens-down", entry: "src/main.ts", split: "down" },
  { mod: "opencode-right", entry: "src/opencode-here.ts", split: "right" },
  { mod: "opencode-down", entry: "src/opencode-here.ts", split: "down" },
];

for (const { mod, entry, split } of MODS) {
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    target: "es2022",
    external: ["herdr", "gpui-kit", "gpui-base"],
    define: { __SPLIT__: JSON.stringify(split) },
    banner: { js: "// Built from src/ by 'npm run build'. Edit the TypeScript, not this file." },
    outfile: `mods/${mod}/main.js`,
    logLevel: "info",
  });
}
