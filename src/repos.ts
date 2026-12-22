import { exec, home } from "herdr";
import { DEPTH, ROOTS } from "./config";

export interface Repo {
  path: string;
  /** Folder name, e.g. `checkout-service`. */
  name: string;
  /** Parent folders relative to home, e.g. `Projects/acme`. */
  parent: string;
}

/** Finds git repos (folders holding a `.git`) under the configured roots. */
export async function findRepos(): Promise<Repo[]> {
  const h = home();
  const found = await Promise.all(
    ROOTS.map(async (root) => {
      const r = await exec("find", [
        `${h}/${root}`,
        "-mindepth", "2",
        "-maxdepth", String(DEPTH + 1),
        "-name", ".git",
        "-not", "-path", "*/node_modules/*",
      ]).catch((): null => null);
      return r?.stdout.split("\n").filter(Boolean) ?? [];
    }),
  );
  return found
    .flat()
    .map((git) => git.slice(0, -"/.git".length))
    .sort((a, b) => a.localeCompare(b))
    .map((path) => {
      const rel = path.slice(h.length + 1).split("/");
      return { path, name: rel.pop()!, parent: rel.join("/") };
    });
}

/** Every word must appear somewhere in the text. */
export function matchesAll(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => haystack.includes(w));
}

/** Lower is better: exact name, name prefix, name contains, path only. */
function rank(repo: Repo, query: string): number {
  const name = repo.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  return 3;
}

/** Repos matching the query, best first. Without a query, alphabetical. */
export function searchRepos(repos: Repo[], query: string): Repo[] {
  const hits = repos.filter((r) => matchesAll(`${r.parent}/${r.name}`, query));
  const q = query.trim().toLowerCase();
  if (!q) return hits;
  return hits
    .map((repo) => ({ repo, rank: rank(repo, q) }))
    .sort((a, b) => a.rank - b.rank || a.repo.name.length - b.repo.name.length || a.repo.path.localeCompare(b.repo.path))
    .map(({ repo }) => repo);
}
