import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = path.resolve(import.meta.dirname, "../../.github/scripts/smoke-needed.mjs");
const env = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

let repo = "";
afterEach(() => rmSync(repo, { recursive: true, force: true }));

const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env, stdio: "pipe" });

function write(...files: string[]) {
  for (const file of files) {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    writeFileSync(path.join(repo, file), `${file}\n`);
  }
}

function commit(message: string) {
  git("add", "-A");
  git("commit", "--allow-empty", "-m", message);
}

/** The merge commit GitHub checks out for a PR, after the base also moved with a change to the app. */
function pullRequest(change: () => void) {
  repo = mkdtempSync(path.join(tmpdir(), "smoke-needed-"));
  git("init", "-b", "dev");
  // Two files in lib: moving the only one would look to git like a renamed folder.
  write("lib/pricing.ts", "lib/format.ts", "docs/old.md", "scripts/tool.sh");
  commit("base");
  git("switch", "-c", "pr");
  change();
  commit("pr");
  git("switch", "dev");
  write("lib/moved-meanwhile.ts");
  commit("dev moved");
  git("merge", "--no-ff", "-m", "merge", "pr");
}

const decide = () => spawnSync("node", [SCRIPT], { cwd: repo, env, encoding: "utf8" }).stdout.trim();

describe("smoke-needed", () => {
  it.each([
    ["docs only", ["README.md", "docs/ci.md", "app/notes.md"], "needed=false"],
    ["only files the app never loads", [".agents/a", ".claude/b", "evals/c.ts", "scripts/d.sh", "tests/unit/e.test.ts"], "needed=false"],
    ["code only", ["lib/new.ts"], "needed=true"],
    ["docs and code", ["docs/ci.md", "e2e/quote.spec.ts"], "needed=true"],
    ["a folder with an ignored name inside the app", ["app/docs/page.tsx"], "needed=true"],
    ["one code file after more than 300 docs", [...Array.from({ length: 350 }, (_, i) => `docs/${i}.md`), "proxy.ts"], "needed=true"],
  ])("%s", (_, files, expected) => {
    pullRequest(() => write(...files));
    expect(decide()).toBe(expected);
  });

  it("counts the old path of a file moved out of the app", () => {
    pullRequest(() => git("mv", "lib/pricing.ts", "docs/pricing.ts"));
    expect(decide()).toBe("needed=true");
  });

  it("skips a file renamed between ignored folders", () => {
    pullRequest(() => git("mv", "scripts/tool.sh", "docs/tool.sh"));
    expect(decide()).toBe("needed=false");
  });

  it("runs the tests when the list is empty", () => {
    pullRequest(() => {});
    expect(decide()).toBe("needed=true");
  });

  it("runs the tests when the list cannot be read", () => {
    repo = mkdtempSync(path.join(tmpdir(), "smoke-needed-"));
    git("init", "-b", "dev");
    write("lib/a.ts");
    commit("first");
    // Not a merge commit: its parent is not the base of the PR, so this docs-only diff proves nothing.
    write("docs/a.md");
    commit("second");
    expect(decide()).toBe("needed=true");
  });
});
