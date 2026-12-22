import { exec } from "herdr";

/**
 * Herdr starts programs without your shell's PATH, so look opencode up once
 * (PATH, then the official installer's folder) and pass the full path.
 */
export async function findOpencode(): Promise<string> {
  const r = await exec("/bin/sh", ["-c", 'command -v opencode || ls "$HOME/.opencode/bin/opencode"']).catch((): null => null);
  return r?.stdout.trim().split("\n")[0] || "opencode";
}
