// Builds one Herdr mod per split direction from the same source.
import { build } from "esbuild";

const MODS = { mittens: "right", "mittens-down": "down" };

for (const [mod, split] of Object.entries(MODS)) {
  await build({
    entryPoints: ["src/main.ts"],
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
