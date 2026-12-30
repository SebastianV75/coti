// Decides whether a PR to dev needs the smoke E2E (.github/workflows/e2e-smoke.yml). Run it on the PR's merge
// commit, with both parents fetched. It prints `needed=true` or `needed=false`; when in doubt, true.
import { execFileSync } from "node:child_process";

// Files the app never loads: these directories and any .md.
const IGNORED_DIRS = [".agents/", ".claude/", "docs/", "evals/", "scripts/", "tests/unit/"];
const ignored = (file) => file.endsWith(".md") || IGNORED_DIRS.some((dir) => file.startsWith(dir));

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

let needed = true;
try {
  // Only on a merge commit is the first parent the base of the PR.
  git("rev-parse", "--verify", "--quiet", "HEAD^2");
  // All the files, however many. --no-renames: a file moved out of the app counts with its old path too.
  // -z: names as they are, without quotes.
  const files = git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD").split("\0").filter(Boolean);
  const loaded = files.filter((file) => !ignored(file));
  // No files at all means the list is not what we think it is.
  needed = files.length === 0 || loaded.length > 0;
  console.error(`${files.length} changed file(s), ${loaded.length} that the app may load`);
  for (const file of loaded.slice(0, 20)) console.error(`  ${file}`);
} catch (error) {
  console.error(`Cannot read the changed files: ${error.message}`);
}
console.log(`needed=${needed}`);
