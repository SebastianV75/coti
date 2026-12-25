import { describe, expect, it } from "vitest";
import {
  activeNotes,
  buildStatus,
  checkState,
  daysSince,
  estadoProblems,
  groupChanges,
  looseBranches,
  pendingChanges,
} from "../../scripts/human-status/model.mjs";
import { renderPage } from "../../scripts/human-status/page.mjs";

const NOW = new Date("2026-12-25T12:00:00-06:00");

type Pr = Parameters<typeof buildStatus>[0]["prs"][number];
const pr = (number: number, over: Partial<Pr> = {}): Pr => ({
  number,
  title: `feat: change ${number}`,
  state: "MERGED",
  baseRefName: "dev",
  headRefName: `feat/change-${number}`,
  headRefOid: `head${number}`,
  mergeCommit: { oid: `merge${number}` },
  ...over,
});
const commit = (oid: string, subject: string) => ({ oid, date: "2026-12-23T10:00:00-06:00", subject });
const branch = (name: string, tip = "abc1234", ahead = 1) => ({ name, tip, date: "2026-12-23T10:00:00-06:00", ahead });
const estado = (over = {}) => ({ grupos: {}, cambios: {}, ramas: {}, decisiones: [], sin_probar: [], sigue: [], ...over });
const facts = (over: Partial<Parameters<typeof buildStatus>[0]> = {}) => ({
  commits: [],
  prs: [],
  inProduction: [],
  openIssues: [],
  knownIssues: [],
  branches: [],
  ...over,
});

describe("what dev has and production does not", () => {
  it("counts one change per PR, also the squashed ones", () => {
    const changes = pendingChanges(
      [commit("merge1", "Merge pull request #1 from someone/feat/a"), commit("x2", "feat: squashed (#2)"), commit("merge1", "again")],
      [pr(1), pr(2, { mergeCommit: null })],
    );
    expect(changes.map((c) => c.number)).toEqual([1, 2]);
  });

  it("keeps a commit without a PR and skips bringing main back", () => {
    const changes = pendingChanges([commit("a", "fix: pushed by hand"), commit("b", "Merge branch 'main' into dev")], []);
    expect(changes).toEqual([{ number: null, title: "fix: pushed by hand", oid: "a", date: "2026-12-23T10:00:00-06:00" }]);
  });

  it("shows a change without a phrase first and only counts the internal ones", () => {
    const changes = pendingChanges(
      [commit("merge1", ""), commit("merge2", ""), commit("merge3", ""), commit("merge4", "")],
      [pr(1), pr(2), pr(3), pr(4, { title: "test(e2e): faster" })],
    );
    const { groups, internal } = groupChanges(changes, {
      grupos: { pdf: "PDF" },
      cambios: { 1: { grupo: "pdf", frase: "Uno" }, 2: { grupo: "nope", frase: "Dos" } },
    });
    expect(groups.map((g) => [g.id, g.changes.map((c) => c.number)])).toEqual([
      ["missing", [3]],
      ["pdf", [1]],
      ["other", [2]],
    ]);
    expect(internal).toBe(1);
  });
});

describe("hand-written items", () => {
  const note = { texto: "x", fecha: "2026-12-23" };
  const known = {
    prs: [pr(1), pr(2), pr(3, { state: "CLOSED", mergeCommit: null }), pr(4, { state: "OPEN", mergeCommit: null })],
    inProduction: ["merge1"],
    openIssues: [10],
    knownIssues: [10, 11],
  };
  const stays = (over: object) => activeNotes([{ ...note, ...over }], known, NOW).length === 1;

  it("stays while its PR is only in dev or open, and goes when it reaches production or closes", () => {
    expect(stays({})).toBe(true);
    expect(stays({ prs: [2] })).toBe(true);
    expect(stays({ prs: [4] })).toBe(true);
    expect(stays({ prs: [1] })).toBe(false);
    expect(stays({ prs: [3] })).toBe(false);
    expect(stays({ issues: [10] })).toBe(true);
    expect(stays({ issues: [11] })).toBe(false);
  });

  it("goes only when everything it is tied to is over, and stays if a number is unknown", () => {
    expect(stays({ prs: [1, 2] })).toBe(true);
    expect(stays({ prs: [1], issues: [11] })).toBe(false);
    expect(stays({ prs: [999] })).toBe(true);
  });

  it("says how old it is in Mexican calendar days", () => {
    expect(activeNotes([note], known, NOW)[0].days).toBe(2);
    // 23:30 in Mexico is already the next day in UTC.
    expect(daysSince("2026-12-24T23:30:00-06:00", NOW)).toBe(1);
  });

  it("explains what is wrong with a badly written file", () => {
    expect(estadoProblems(estado())).toEqual([]);
    const problems = estadoProblems(estado({ sigue: [{ texto: "x", fecha: "ayer", prs: "1" }], ramas: { a: { sobra: "" } } }));
    expect(problems).toHaveLength(3);
    expect(estadoProblems(null)).toHaveLength(1);
  });
});

describe("work in progress", () => {
  it("reads the checks of a PR and of a publication run", () => {
    expect(checkState([])).toBe("none");
    expect(checkState([{ status: "COMPLETED", conclusion: "SUCCESS" }, { state: "FAILURE" }])).toBe("failing");
    expect(checkState([{ status: "IN_PROGRESS", conclusion: "" }])).toBe("running");
    expect(checkState([{ status: "COMPLETED", conclusion: "SKIPPED" }])).toBe("none");
    // `gh run list` answers in lower case.
    expect(checkState([{ status: "completed", conclusion: "success" }])).toBe("passing");
    expect(checkState([{ status: "completed", conclusion: "failure" }])).toBe("failing");
  });

  it("shows pushed branches that no PR shows", () => {
    const prs = [pr(1, { headRefName: "squashed", headRefOid: "t1" }), pr(2, { headRefName: "open", state: "OPEN" })];
    const shown = looseBranches(
      [branch("squashed", "t1"), branch("open"), branch("dev"), branch("empty", "t", 0), branch("alone")],
      prs,
    );
    expect(shown.map((b) => b.name)).toEqual(["alone"]);
    expect(looseBranches([branch("squashed", "new-commit")], prs)).toHaveLength(1);
  });

  it("sets apart a branch marked as no longer needed until it gets a new commit", () => {
    const ramas = { old: { frase: "Copia vieja", sobra: "abc1234" } };
    const at = (tip: string) => buildStatus(facts({ branches: [branch("old", tip)] }), estado({ ramas }), NOW);
    expect(at("abc1234def")).toMatchObject({ work: [], leftover: [{ branch: "old", phrase: "Copia vieja" }] });
    expect(at("fff9999").work).toHaveLength(1);
    expect(at("fff9999").leftover).toEqual([]);
  });
});

describe("the page", () => {
  const render = (input: ReturnType<typeof facts>, over = {}) =>
    renderPage(buildStatus(input, estado(over), NOW), {
      repo: "https://github.com/o/r",
      now: NOW,
      production: { date: "2026-12-23", days: 2, url: "https://github.com/o/r/pull/9", deploy: "passing" },
    });

  it("marks a change without a phrase and escapes its title", () => {
    const html = render(facts({ commits: [commit("merge1", "")], prs: [pr(1, { title: "feat: <b>new</b>" })] }));
    expect(html).toContain("feat: &lt;b&gt;new&lt;/b&gt;");
    expect(html).toContain("falta frase");
  });

  it("does not call the changes finished while part of the work is missing", () => {
    const input = facts({ commits: [commit("merge1", "")], prs: [pr(1)] });
    expect(render(input)).toContain("Están terminados");
    const html = render(input, { antes_de_publicar: [{ texto: "Falta la parte 3", detalle: "Van juntas.", fecha: "2026-12-25" }] });
    expect(html).toContain("Falta la parte 3");
    expect(html).toContain("o esperamos?");
    expect(html).not.toMatch(/terminados|listo/i);
  });

  it("says so when there is nothing open, and names a failing PR in words", () => {
    expect(render(facts())).toContain("No hay nada a medias.");
    const failing = pr(5, { state: "OPEN", mergeCommit: null, statusCheckRollup: [{ status: "COMPLETED", conclusion: "FAILURE" }] });
    expect(render(facts({ prs: [failing] }))).toContain("falla una revisión");
  });
});
