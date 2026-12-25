/**
 * Pure logic of the status page (scripts/human-status.mjs): what waits for release, what is in progress and which
 * hand-written items of human/estado.json still apply. No git, no network, no clock: everything comes as arguments.
 */

const TZ = "America/Mexico_City";

/**
 * @typedef {{ oid: string, date: string, subject: string }} Commit First-parent commit of dev that is not in main.
 * @typedef {{ number: number, title: string, state: "OPEN"|"MERGED"|"CLOSED", baseRefName: string, headRefName: string,
 *   headRefOid: string, mergeCommit: { oid: string } | null, isDraft?: boolean, isCrossRepository?: boolean,
 *   statusCheckRollup?: Check[] }} Pr
 * @typedef {{ status?: string, conclusion?: string, state?: string }} Check
 * @typedef {{ name: string, tip: string, date: string, ahead: number }} Branch `ahead`: commits whose change is not in dev.
 * @typedef {{ texto: string, detalle?: string, fecha: string, prs?: number[], issues?: number[] }} Note
 * @typedef {{ frase: string, grupo?: string }} Phrase
 * @typedef {{ prueba_hasta?: string, grupos: Record<string, string>, cambios: Record<string, Phrase>,
 *   ramas: Record<string, { frase: string, sobra?: string }>, antes_de_publicar?: Note[],
 *   decisiones: Note[], sin_probar: Note[], sigue: Note[] }} Estado
 * @typedef {{ commits: Commit[], prs: Pr[], inProduction: string[], openIssues: number[], knownIssues: number[],
 *   branches: Branch[] }} Facts
 */

/** Conventional types a contractor or their client never notices. */
const INTERNAL = /^(chore|ci|test|refactor|docs|build|style)(\([^)]*\))?!?[:/]/;

/** Works for a PR title ("test: …") and for a branch name ("test/…"). */
export const isInternal = (text) => INTERNAL.test(text);

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** Calendar day in Mexico. A date without time ("2026-12-25") is already one. */
const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayFmt.format(new Date(value)));

/** Calendar days from `since` to `now`, in Mexico. */
export function daysSince(since, now) {
  return Math.max(0, Math.round((Date.parse(day(now.toISOString())) - Date.parse(day(since))) / 86_400_000));
}

export const howLongAgo = (days) => (days <= 0 ? "hoy" : days === 1 ? "ayer" : `hace ${days} días`);

/** @param {Check[] | undefined} checks */
export function checkState(checks) {
  if (!checks?.length) return "none";
  // `gh pr view` answers in capitals and `gh run list` in lower case.
  const up = (value) => value?.toUpperCase();
  const results = checks.map((c) => (c.status && up(c.status) !== "COMPLETED" ? "PENDING" : up(c.conclusion || c.state) || "PENDING"));
  if (results.some((r) => ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(r))) return "failing";
  if (results.some((r) => ["PENDING", "EXPECTED", "STALE"].includes(r))) return "running";
  return results.includes("SUCCESS") ? "passing" : "none";
}

/**
 * The changes of dev that production does not have, one per PR. A commit without a PR is kept too: nothing is hidden.
 * @param {Commit[]} commits
 * @param {Pr[]} prs
 * @returns {{ number: number | null, title: string, oid: string, date: string }[]}
 */
export function pendingChanges(commits, prs) {
  const byMerge = new Map(prs.filter((p) => p.mergeCommit).map((p) => [p.mergeCommit.oid, p]));
  const byNumber = new Map(prs.map((p) => [p.number, p]));
  const seen = new Set();
  return commits.flatMap((c) => {
    const written = /^Merge pull request #(\d+) |\(#(\d+)\)$/.exec(c.subject);
    const pr = byMerge.get(c.oid) ?? (written ? byNumber.get(Number(written[1] ?? written[2])) : undefined);
    if (!pr) {
      // Bringing main back into dev adds nothing that production lacks.
      if (/^Merge (remote-tracking )?branch '?(origin\/)?main\b/.test(c.subject)) return [];
      return [{ number: null, title: c.subject, oid: c.oid, date: c.date }];
    }
    if (seen.has(pr.number)) return [];
    seen.add(pr.number);
    return [{ number: pr.number, title: pr.title, oid: c.oid, date: c.date }];
  });
}

/**
 * Pending changes by group, the biggest first. The ones without a phrase go in front, in a group of their own.
 * Internal changes without a phrase are only counted.
 * @param {ReturnType<typeof pendingChanges>} changes
 * @param {Pick<Estado, "grupos" | "cambios">} estado
 * @returns {{ groups: { id: string, name: string, changes: (ReturnType<typeof pendingChanges>[number] & { phrase: string | null })[] }[],
 *   internal: number }}
 */
export function groupChanges(changes, estado) {
  const groups = new Map();
  let internal = 0;
  for (const change of changes) {
    const phrase = change.number === null ? undefined : estado.cambios[change.number];
    if (!phrase?.frase && isInternal(change.title)) {
      internal++;
      continue;
    }
    const id = !phrase?.frase ? "missing" : estado.grupos[phrase.grupo] ? phrase.grupo : "other";
    const name = id === "missing" ? "Sin explicar todavía" : id === "other" ? "Otros" : estado.grupos[id];
    if (!groups.has(id)) groups.set(id, { id, name, changes: [] });
    groups.get(id).changes.push({ ...change, phrase: phrase?.frase || null });
  }
  const rank = (g) => (g.id === "missing" ? 1 : 0);
  return { groups: [...groups.values()].sort((a, b) => rank(b) - rank(a) || b.changes.length - a.changes.length), internal };
}

/**
 * Hand-written items that still apply, in the order they were written. One tied to PRs or issues goes away once all of them are
 * over: the PR reached production or was closed, the issue was closed. A number nobody knows keeps the item.
 * @param {Note[]} notes
 * @param {Pick<Facts, "prs" | "inProduction" | "openIssues" | "knownIssues">} facts
 * @param {Date} now
 */
export function activeNotes(notes, facts, now) {
  const production = new Set(facts.inProduction);
  const prOver = (n) => {
    const pr = facts.prs.find((p) => p.number === n);
    if (!pr) return false;
    return pr.state === "CLOSED" || (pr.state === "MERGED" && production.has(pr.mergeCommit?.oid));
  };
  const issueOver = (n) => facts.knownIssues.includes(n) && !facts.openIssues.includes(n);
  return notes
    .filter((note) => {
      const over = [...(note.prs ?? []).map(prOver), ...(note.issues ?? []).map(issueOver)];
      return !over.length || over.includes(false);
    })
    .map((note) => ({ ...note, days: daysSince(note.fecha, now) }));
}

/**
 * Pushed branches with work that is not in dev and that no open PR shows. A branch left where its PR was merged or
 * closed is done, also when the merge was a squash and git still sees its commits as missing.
 * @param {Branch[]} branches
 * @param {Pr[]} prs
 */
export function looseBranches(branches, prs) {
  const own = prs.filter((p) => !p.isCrossRepository);
  return branches.filter(
    (b) =>
      !["main", "dev", "HEAD"].includes(b.name) &&
      b.ahead > 0 &&
      !own.some((p) => p.headRefName === b.name && (p.state === "OPEN" || p.headRefOid === b.tip)),
  );
}

/**
 * Everything the page shows.
 * @param {Facts} facts
 * @param {Estado} estado
 * @param {Date} now
 */
export function buildStatus(facts, estado, now) {
  const changes = pendingChanges(facts.commits, facts.prs);
  const { groups, internal } = groupChanges(changes, estado);
  const open = facts.prs.filter((p) => p.state === "OPEN");
  const release = open.find((p) => p.baseRefName === "main" && p.headRefName === "dev" && !p.isCrossRepository);

  // `sobra` is the commit a branch had when someone wrote that it is no longer needed. A new commit brings it back.
  const isLeftover = (b) => {
    const tip = estado.ramas[b.name]?.sobra;
    return Boolean(tip) && b.tip.startsWith(tip);
  };
  const loose = looseBranches(facts.branches, facts.prs);

  const work = [
    ...open
      .filter((p) => p !== release)
      .map((p) => ({
        number: p.number,
        branch: p.headRefName,
        title: p.title,
        phrase: estado.cambios[p.number]?.frase || null,
        checks: checkState(p.statusCheckRollup),
        draft: Boolean(p.isDraft),
        days: null,
      })),
    ...loose.filter((b) => !isLeftover(b)).map((b) => ({
      number: null,
      branch: b.name,
      title: b.name,
      phrase: estado.ramas[b.name]?.frase || null,
      checks: null,
      draft: false,
      days: daysSince(b.date, now),
    })),
  ].map((w) => ({ ...w, internal: !w.phrase && isInternal(w.title) }));

  const oldest = changes.map((c) => c.date).sort((a, b) => Date.parse(a) - Date.parse(b))[0];
  const notes = (list) => activeNotes(list, facts, now);
  return {
    pending: { total: changes.length, groups, internal, days: oldest ? daysSince(oldest, now) : 0 },
    release: release ? { number: release.number, checks: checkState(release.statusCheckRollup), draft: Boolean(release.isDraft) } : null,
    work,
    leftover: loose.filter(isLeftover).map((b) => ({ branch: b.name, phrase: estado.ramas[b.name].frase || b.name })),
    /** Unfinished work that is already in dev: the owner has to know before saying yes to a release. */
    unfinished: notes(estado.antes_de_publicar ?? []),
    decisions: notes(estado.decisiones),
    untested: notes(estado.sin_probar),
    next: notes(estado.sigue),
  };
}

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isNumbers = (v) => v === undefined || (Array.isArray(v) && v.every(Number.isInteger));

/** What is wrong with human/estado.json, in words for whoever edits it. Empty if nothing. */
export function estadoProblems(estado) {
  const problems = [];
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObject(estado)) return ["el archivo debe ser un objeto"];
  for (const key of ["grupos", "cambios", "ramas"]) if (!isObject(estado[key])) problems.push(`falta el objeto "${key}"`);
  for (const [name, branch] of Object.entries(isObject(estado.ramas) ? estado.ramas : {})) {
    if (branch?.sobra !== undefined && !/^[0-9a-f]{7,40}$/.test(branch.sobra)) problems.push(`ramas["${name}"]: "sobra" es el commit de la rama`);
  }
  for (const key of ["antes_de_publicar", "decisiones", "sin_probar", "sigue"]) {
    if (key === "antes_de_publicar" && estado[key] === undefined) continue;
    if (!Array.isArray(estado[key])) {
      problems.push(`falta la lista "${key}"`);
      continue;
    }
    estado[key].forEach((note, i) => {
      const where = `${key}[${i}]`;
      if (!note?.texto) problems.push(`${where}: falta "texto"`);
      if (!isDate(note?.fecha)) problems.push(`${where}: "fecha" debe ser AAAA-MM-DD`);
      if (!isNumbers(note?.prs) || !isNumbers(note?.issues)) problems.push(`${where}: "prs" e "issues" son listas de números`);
    });
  }
  return problems;
}
