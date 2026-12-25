#!/usr/bin/env node
/**
 * Writes the status page Sebastián reads (in Spanish) from git, GitHub and human/estado.json.
 * The logic is in scripts/human-status/; this file only reads and writes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildStatus, checkState, daysSince, estadoProblems } from "./human-status/model.mjs";
import { renderPage } from "./human-status/page.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const ESTADO = "human/estado.json";
/** Far above what the repo has. Reaching it means GitHub may have left items out. */
const LIMIT = 1000;

const HELP = `Uso: node scripts/human-status.mjs --out <archivo.html> [--estado <archivo.json>]

Arma la página de estado de Coti con git (hace "git fetch"), gh y human/estado.json.
El HTML no se sube al repo: escríbelo fuera de él.

  --out <archivo>     dónde escribir la página (obligatorio)
  --estado <archivo>  otro archivo en lugar de human/estado.json
  --help              esta ayuda

Ejemplo:
  node scripts/human-status.mjs --out ~/.cache/agent-scratch/coti-estado.html

Sale con 0 si escribió la página, con 1 si git o GitHub fallan (no escribe nada) y con 2 si el comando está mal.`;

class Failure extends Error {}

function run(command, args) {
  try {
    return execFileSync(command, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
  } catch (error) {
    const detail = String(error.stderr || error.message).trim().split("\n").slice(0, 3).join(" ");
    throw new Failure(`Falló "${command} ${args.slice(0, 3).join(" ")}": ${detail}`);
  }
}
const git = (...args) => run("git", args);
const lines = (text) => text.split("\n").filter(Boolean);

function gh(...args) {
  const out = run("gh", args);
  try {
    return JSON.parse(out);
  } catch {
    throw new Failure(`"gh ${args.slice(0, 2).join(" ")}" no contestó JSON.`);
  }
}

function ghList(...args) {
  const list = gh(...args, "--limit", String(LIMIT));
  if (!Array.isArray(list)) throw new Failure(`"gh ${args.slice(0, 2).join(" ")}" no contestó una lista.`);
  if (list.length >= LIMIT) throw new Failure(`GitHub devolvió ${LIMIT} elementos o más: la lista puede estar cortada. Sube LIMIT en scripts/human-status.mjs.`);
  return list;
}

/** The hand-written file. A checkout that is behind dev reads the one of dev, so old phrases are not shown. */
function readEstado(file) {
  let text;
  let from = file ?? ESTADO;
  if (!file && lines(git("log", "--format=%h", "HEAD..origin/dev", "--", ESTADO)).length) {
    text = git("show", `origin/dev:${ESTADO}`);
    from = `origin/dev:${ESTADO}`;
    console.error(`Aviso: esta copia va atrás de dev; uso ${from}.`);
  }
  let estado;
  try {
    estado = JSON.parse(text ?? readFileSync(path.resolve(file ? process.cwd() : ROOT, from), "utf8"));
  } catch (error) {
    throw new Failure(`No pude leer ${from}: ${error.message}`);
  }
  const problems = estadoProblems(estado);
  if (problems.length) throw new Failure(`${from} está mal: ${problems.join("; ")}.`);
  return estado;
}

function readFacts() {
  const commits = lines(git("log", "--first-parent", "--format=%H%x09%cI%x09%s", "origin/main..origin/dev")).map((line) => {
    const [oid, date, ...subject] = line.split("\t");
    return { oid, date, subject: subject.join("\t") };
  });
  // Same files in both: nothing is missing in production, however the history looks.
  const same = git("rev-parse", "origin/main^{tree}") === git("rev-parse", "origin/dev^{tree}");

  const repo = gh("repo", "view", "--json", "url").url;
  const prs = ghList("pr", "list", "--state", "all", "--json", "number,title,state,baseRefName,headRefName,headRefOid,mergeCommit,isDraft,isCrossRepository");
  const open = ghList("pr", "list", "--state", "open", "--json", "number,statusCheckRollup");
  for (const pr of prs) if (pr.state === "OPEN") pr.statusCheckRollup = open.find((o) => o.number === pr.number)?.statusCheckRollup;
  const issues = ghList("issue", "list", "--state", "all", "--json", "number,state");

  const branches = lines(git("for-each-ref", "--format=%(refname)%09%(objectname)%09%(committerdate:iso-strict)", "refs/remotes/origin"))
    .map((line) => {
      const [ref, tip, date] = line.split("\t");
      return { name: ref.replace("refs/remotes/origin/", ""), tip, date };
    })
    .filter((b) => !["main", "dev", "HEAD"].includes(b.name))
    .map((b) => ({ ...b, ahead: lines(git("cherry", "origin/dev", b.tip)).filter((l) => l.startsWith("+")).length }));

  const mainTip = git("rev-parse", "origin/main").trim();
  const [deployRun] = gh("run", "list", "--workflow", "image.yml", "--branch", "main", "--commit", mainTip, "--limit", "1", "--json", "status,conclusion");
  const release = prs.find((p) => p.mergeCommit?.oid === mainTip);
  const date = git("log", "-1", "--format=%cI", "origin/main").trim();

  return {
    repo,
    facts: {
      commits: same ? [] : commits,
      prs,
      inProduction: lines(git("rev-list", "origin/main")),
      openIssues: issues.filter((i) => i.state === "OPEN").map((i) => i.number),
      knownIssues: issues.map((i) => i.number),
      branches,
    },
    production: {
      date,
      url: release ? `${repo}/pull/${release.number}` : `${repo}/commit/${mainTip}`,
      deploy: deployRun ? checkState([deployRun]) : "none",
    },
  };
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const [name, inline] = argv[i].split(/=(.*)/s);
    if (name === "--help" || name === "-h") return { help: true };
    if (name !== "--out" && name !== "--estado") return { error: `No conozco "${argv[i]}".` };
    const value = inline ?? argv[++i];
    if (!value) return { error: `Falta el archivo después de ${name}.` };
    options[name.slice(2)] = value;
  }
  return options.out ? options : { error: "Falta --out <archivo.html>." };
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  console.log(HELP);
} else if (options.error) {
  console.error(`${options.error}\n\n${HELP}`);
  process.exitCode = 2;
} else {
  try {
    git("fetch", "--quiet", "--prune", "origin");
    const estado = readEstado(options.estado);
    const { repo, facts, production } = readFacts();
    const now = new Date();
    const model = buildStatus(facts, estado, now);
    const html = renderPage(model, { repo, now, trialEnd: estado.prueba_hasta, production: { ...production, days: daysSince(production.date, now) } });
    const out = path.resolve(options.out);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, html);
    const unexplained = [...model.pending.groups.flatMap((g) => g.changes), ...model.work.filter((w) => !w.internal)].filter((c) => !c.phrase);
    console.log(
      `${out}\nsin publicar: ${model.pending.total} (${model.pending.internal} internos) · en curso: ${model.work.length} · decisiones anotadas: ${model.decisions.length}`,
    );
    if (unexplained.length) console.log(`sin frase en ${ESTADO}: ${unexplained.map((c) => (c.number ? `#${c.number}` : c.branch ?? c.title)).join(", ")}`);
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    console.error(`No se armó la página, para no enseñar datos a medias.\n${error.message}`);
    process.exitCode = 1;
  }
}
