// Decides whether a PR needs the money mutation tests (.github/workflows/ci.yml). Run it on the PR's merge
// commit, with both parents fetched. It prints `needed=true` or `needed=false`; when in doubt, true.
import { execFileSync } from "node:child_process";
import { WATCHED_FILES } from "../../scripts/mutation/faults.mjs";

const WATCHED = new Set(WATCHED_FILES);
const isWatched = (file) => WATCHED.has(file) || file.startsWith("scripts/mutation/");

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

let needed = true;
try {
  // Only on a merge commit is the first parent the base of the PR.
  git("rev-parse", "--verify", "--quiet", "HEAD^2");
  // All changed files, however many. --no-renames: a file moved out of the watched list counts with its old path too.
  // -z: names as they are, without quotes.
  const files = git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD").split("\0").filter(Boolean);
  const matched = files.filter(isWatched);
  // No files at all means the list is not what we think it is.
  needed = files.length === 0 || matched.length > 0;
  console.error(`${files.length} changed file(s), ${matched.length} watched by mutation tests`);
  for (const file of matched.slice(0, 20)) console.error(`  ${file}`);
} catch (error) {
  console.error(`Cannot read the changed files: ${error.message}`);
}
console.log(`needed=${needed}`);
