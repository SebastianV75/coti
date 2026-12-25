/**
 * The status page as one self-contained HTML file, in Spanish. It is shown in a frame of a T3 Code thread: no
 * background or padding on the outer element, the colors come from the variables of the thread (with fallbacks for
 * a normal browser) and no state is told by color alone.
 */
import { howLongAgo } from "./model.mjs";

const TZ = "America/Mexico_City";
const longDate = new Intl.DateTimeFormat("es-MX", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("es-MX", { timeZone: TZ, day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("es-MX", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const link = (href, text, label) =>
  `<a href="${esc(href)}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ""}>${text}</a>`;

const svg = (path) => `<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">${path}</svg>`;
const ICON = {
  passing: svg('<path d="M3 8.5 6.5 12 13 4.5"/>'),
  failing: svg('<path d="m4 4 8 8M12 4l-8 8"/>'),
  running: svg('<circle cx="8" cy="8" r="5.5" stroke-dasharray="4 3"/>'),
  none: svg('<path d="M4 8h8"/>'),
  pushed: svg('<path d="M8 13V4M4 7.5 8 3.5l4 4"/>'),
};
const CHECKS = {
  passing: ["ok", "pasa las revisiones"],
  failing: ["bad", "falla una revisión"],
  running: ["wait", "revisándose"],
  none: ["off", "sin revisiones"],
};

/** One square per change: how many there are is seen, not read. */
const squares = (kinds, label) =>
  `<span class="sq" role="img" aria-label="${esc(label)}">${kinds.map((k) => `<i class="${k}"></i>`).join("")}</span>`;

const missing = '<span class="tag">falta frase</span>';
const phraseOr = (phrase, title) => (phrase ? esc(phrase) : `<span lang="en">${esc(title)}</span> ${missing}`);

function decisions(model, repo) {
  const rows = [];
  const { total, days } = model.pending;
  if (total) {
    const release = model.release;
    const waits = model.unfinished;
    const state = release
      ? `${link(`${repo}/pull/${release.number}`, `La publicación ya está abierta (#${release.number})`)}: ${CHECKS[release.checks][1]}.`
      : `${waits.length ? "Ningún contratista los" : "Están terminados y ningún contratista los"} tiene todavía.`;
    const detail = [...waits.map((note) => `<strong>${esc(note.texto)}.</strong> ${esc(note.detalle ?? "")}`), state].join(" ");
    rows.push({
      main: true,
      text: waits.length
        ? `¿Publicamos ya ${total === 1 ? "el cambio" : `los ${total} cambios`} o esperamos?`
        : `¿Publicamos ${total === 1 ? "el cambio que está listo" : `los ${total} cambios que están listos`}?`,
      detail,
      age: days ? `el más viejo, ${howLongAgo(days)}` : "de hoy",
    });
  }
  for (const note of model.decisions) rows.push({ text: esc(note.texto), detail: note.detalle && esc(note.detalle), age: `anotado ${howLongAgo(note.days)}` });

  const body = rows.length
    ? `<ul class="ask">${rows
        .map(
          (r) =>
            `<li${r.main ? ' class="main"' : ""}><i class="mark" aria-hidden="true"></i><div><p>${r.text}</p>${r.detail ? `<small>${r.detail}</small>` : ""}</div><span class="age">${r.age}</span></li>`,
        )
        .join("")}</ul>`
    : '<p class="empty">Nada espera tu decisión.</p>';
  return `<section aria-labelledby="ask"><h2 id="ask">Espera tu decisión <span class="n">${rows.length}</span></h2>${body}</section>`;
}

function road(model, { repo, production }) {
  const { total, internal, groups } = model.pending;
  const work = model.work;
  const failing = work.filter((w) => w.checks === "failing").length;
  const visible = total - internal;

  const inWork = squares(
    work.map((w) => (w.checks === "failing" ? "work bad" : "work")),
    `${count(work.length, "trabajo", "trabajos")} en curso${failing ? `, ${failing} con una revisión fallando` : ""}`,
  );
  const inDev = squares(
    [...groups.flatMap((g) => g.changes.map(() => "on")), ...Array(internal).fill("in")],
    `${count(total, "cambio", "cambios")} sin publicar: ${visible} que se notan y ${internal} internos`,
  );
  const deploy = production.deploy;
  const deployState =
    deploy === "failing"
      ? `<p class="state bad">${ICON.failing}La publicación falló: puede que no esté en línea</p>`
      : deploy === "running"
        ? `<p class="state wait">${ICON.running}Se está publicando</p>`
        : "";

  return `<section aria-labelledby="road"><h2 id="road">El camino de cada cambio</h2>
<div class="road">
  <div class="stage">
    <h3>En curso</h3>
    <p class="big">${work.length}</p>
    ${inWork}
    <small>${work.length ? "empezados, sin terminar" : "nada a medias"}${failing ? `; <b class="bad">${failing} falla</b>` : ""}</small>
  </div>
  <span class="arrow" aria-hidden="true"></span>
  <div class="stage ready">
    <h3>Sin publicar</h3>
    <p class="big">${total ? link(`${repo}/compare/main...dev`, total, `${total} cambios sin publicar, verlos en GitHub`) : 0}</p>
    ${inDev}
    <small>${total ? '<span class="key"><i class="on"></i>se nota al usar Coti</span> <span class="key"><i class="in"></i>interno</span>' : "no hay nada esperando"}</small>
  </div>
  <div class="cut">${total ? '<span class="stamp">Falta tu <br>«Acepto»</span>' : '<span class="upto">al día</span>'}</div>
  <div class="stage live">
    <h3>En producción</h3>
    <p class="big">${link(production.url, esc(shortDate.format(new Date(production.date))), "La última publicación, en GitHub")}</p>
    <p class="since">${howLongAgo(production.days)}</p>
    <small>es lo que hoy usan los contratistas</small>
    ${deployState}
  </div>
</div></section>`;
}

function ticket(model, repo) {
  const { total, internal, groups } = model.pending;
  if (!total) return "";
  const rows = groups.map((g) => {
    const items = g.changes
      .map(
        (c) =>
          `<li>${phraseOr(c.phrase, c.title)} ${
            c.number ? link(`${repo}/pull/${c.number}`, `#${c.number}`) : link(`${repo}/commit/${c.oid}`, c.oid.slice(0, 7))
          }</li>`,
      )
      .join("");
    return `<details${g.id === "missing" ? " open" : ""}><summary><span class="name">${esc(g.name)}</span>${squares(
      g.changes.map(() => "on"),
      count(g.changes.length, "cambio", "cambios"),
    )}<b>${g.changes.length}</b></summary><ul>${items}</ul></details>`;
  });
  if (internal)
    rows.push(
      `<div class="row"><span class="name">Trabajo interno, no se nota</span>${squares(Array(internal).fill("in"), count(internal, "cambio interno", "cambios internos"))}<b>${internal}</b></div>`,
    );
  return `<section class="ticket" aria-labelledby="ticket"><h2 id="ticket">Qué trae lo que falta publicar</h2>
<p class="hint">Toca un renglón para ver cada cambio.</p>
${rows.join("\n")}
<div class="total"><span>Total</span><b>${total}</b></div></section>`;
}

function progress(model, repo) {
  const shown = model.work.filter((w) => !w.internal);
  const internal = model.work.filter((w) => w.internal);
  const ref = (w) =>
    w.number ? link(`${repo}/pull/${w.number}`, `#${w.number}`) : link(`${repo}/tree/${w.branch}`, "ver", `Ver ${w.branch} en GitHub`);
  const chip = (w) => {
    if (w.number === null) return `<span class="state off">${ICON.pushed}guardado en GitHub, sin pedir revisión · ${howLongAgo(w.days)}</span>`;
    const [tone, text] = CHECKS[w.checks];
    return `<span class="state ${tone}">${ICON[w.checks]}${w.draft ? "borrador, " : ""}${text}</span>`;
  };
  const rows = shown.map((w) => `<li><p>${phraseOr(w.phrase, w.title)} ${ref(w)}</p>${chip(w)}</li>`);
  if (internal.length) {
    const each = internal
      .map((w) => {
        const state = w.number === null ? "sin pedir revisión" : `${w.draft ? "borrador, " : ""}${CHECKS[w.checks][1]}`;
        const href = w.number ? `${repo}/pull/${w.number}` : `${repo}/tree/${w.branch}`;
        const text = `${link(href, w.number ? `#${w.number}` : esc(w.branch))} ${esc(state)}`;
        return w.checks === "failing" ? `<b class="bad">${text}</b>` : text;
      })
      .join(" · ");
    rows.push(`<li class="quiet"><p>${count(internal.length, "trabajo interno", "trabajos internos")}</p><small>${each}</small></li>`);
  }
  const leftover = model.leftover.map((b) => link(`${repo}/tree/${b.branch}`, esc(b.phrase))).join(" · ");
  return `<section aria-labelledby="work"><h2 id="work">En curso <span class="n">${model.work.length}</span></h2>
${rows.length ? `<ul class="list">${rows.join("")}</ul>` : '<p class="empty">No hay nada a medias.</p>'}
${leftover ? `<small class="leftover">No cuentan, son copias viejas que ya no hacen falta: ${leftover}</small>` : ""}</section>`;
}

function pendingWork(model, repo) {
  const refs = (note) =>
    [...(note.prs ?? []).map((n) => link(`${repo}/pull/${n}`, `#${n}`)), ...(note.issues ?? []).map((n) => link(`${repo}/issues/${n}`, `#${n}`))].join(" ");
  const item = (note) =>
    `<li><p>${esc(note.texto)} ${refs(note)}</p>${note.detalle ? `<small>${esc(note.detalle)}</small>` : ""}<small>anotado ${howLongAgo(note.days)}</small></li>`;
  return `<div class="two">
<section aria-labelledby="untested"><h2 id="untested">Sin probar <span class="n">${model.untested.length}</span></h2>
${model.untested.length ? `<ul class="list">${model.untested.map(item).join("")}</ul>` : '<p class="empty">Nada anotado.</p>'}</section>
<section aria-labelledby="next"><h2 id="next">Lo que sigue</h2>
${model.next.length ? `<ol class="list">${model.next.map(item).join("")}</ol>` : '<p class="empty">Nada anotado.</p>'}</section>
</div>`;
}

const CSS = `
:root{color-scheme:light dark}
body{margin:0}
.h{--fg:var(--foreground,#141413);--dim:var(--muted-foreground,#5d594f);--paper:var(--card,#f7f5ef);--sunk:var(--muted,#efece4);--line:var(--border,#d8d3c6);--accent:var(--primary,#2b3df0);--ok:var(--success,#2f6b4f);--warn:var(--warning,#8a5a12);--bad:var(--destructive,#a1311c);--r:var(--radius,.5rem);
  max-width:728px;margin-inline:auto;color:var(--fg);font:14px/1.45 var(--font-sans,ui-sans-serif,system-ui,sans-serif);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
@media (prefers-color-scheme:dark){.h{--fg:var(--foreground,#ecebe6);--dim:var(--muted-foreground,#a8a497);--paper:var(--card,#1d1c1a);--sunk:var(--muted,#262522);--line:var(--border,#3d3b35);--accent:var(--primary,#93a0ff);--ok:var(--success,#74c7a0);--warn:var(--warning,#e5b566);--bad:var(--destructive,#ff9079)}}
.h *{box-sizing:border-box}
.h h2,.h h3,.h p,.h ul,.h ol{margin:0;padding:0}
.h section{margin-top:28px}
.h h2{font-size:17px;line-height:1.3;letter-spacing:-.01em;margin-bottom:10px}
.h h3{font-size:13px;font-weight:600}
.h ul,.h ol{list-style:none}
.h small{display:block;color:var(--dim);font-size:12px}
.h a{color:var(--accent);text-underline-offset:2px}
.h a:focus-visible,.h summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.h .n{color:var(--dim);font-weight:400;margin-left:4px}
.h .when{color:var(--dim);font-size:12px}
.h .when b{color:var(--warn)}
.h .empty,.h .hint{color:var(--dim)}
.h .hint{font-size:12px;margin:-8px 0 6px}
.h .bad{color:var(--bad)}
.h .tag{display:inline-block;border:1px dashed var(--warn);color:var(--warn);border-radius:var(--r);padding:0 5px;font-size:11px;white-space:nowrap}

.h>section:first-of-type{margin-top:12px}
.h .ask li{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:0 10px;align-items:start;padding:9px 0;border-top:1px solid var(--line)}
.h .ask li.main p{font-size:18px;font-weight:700;line-height:1.3;letter-spacing:-.01em}
.h .ask p{font-weight:600}
.h .mark{width:9px;height:9px;margin:6px 0 0 3px;border:2px solid var(--warn);transform:rotate(45deg)}
.h .main .mark{background:var(--warn);margin-top:8px}
.h .age{color:var(--dim);font-size:12px;text-align:right;white-space:nowrap;padding-top:2px}

.h .road{display:grid;grid-template-columns:minmax(0,1fr) 22px minmax(0,2.1fr) 86px minmax(0,1.15fr);align-items:stretch}
.h .stage{display:flex;flex-direction:column;gap:6px;min-width:0}
.h .stage>small{margin-top:auto}
.h .big{font-size:34px;font-weight:700;line-height:1;letter-spacing:-.02em;white-space:nowrap}
.h .big a{text-decoration-thickness:2px;text-underline-offset:5px}
.h .live .big{font-size:26px;line-height:34px}
.h .since{font-weight:600}
.h .sq{display:flex;flex-wrap:wrap;align-content:flex-start;gap:3px;min-height:13px}
.h i.on,.h i.in,.h i.work{display:inline-block;width:13px;height:13px;border-radius:2px;font-style:normal}
.h i.on{background:var(--accent)}
.h i.in{border:2px solid var(--dim)}
.h i.work{border:1.5px dashed var(--fg)}
.h i.work.bad{border:1.5px solid var(--bad);color:var(--bad);font-size:11px;line-height:10px;text-align:center}
.h i.work.bad::after{content:"\\2715"}
.h .key{white-space:nowrap;margin-right:8px}
.h .key i{width:9px!important;height:9px!important;margin-right:4px}
.h .arrow{align-self:center;justify-self:center;width:8px;height:8px;border-top:2px solid var(--dim);border-right:2px solid var(--dim);transform:rotate(45deg)}
.h .cut{position:relative;display:flex;align-items:center;justify-content:center;min-height:30px}
.h .cut::before{content:"";position:absolute;inset:0 auto 0 50%;border-left:2px dashed var(--dim)}
.h .stamp,.h .upto{position:relative;background:var(--background,Canvas);border:3px double var(--warn);color:var(--warn);border-radius:var(--r);padding:3px 5px;font-size:12px;font-weight:700;line-height:1.15;text-align:center;transform:rotate(-7deg);width:78px;white-space:nowrap}
.h .upto{border-color:var(--ok);color:var(--ok)}

.h .ticket{background:var(--paper);border-radius:var(--r) var(--r) 0 0;padding:14px 14px 18px;-webkit-mask:radial-gradient(6px at 50% 100%,#0000 98%,#000) 50% 100%/16px 100%;mask:radial-gradient(6px at 50% 100%,#0000 98%,#000) 50% 100%/16px 100%}
.h summary,.h .row,.h .total{display:grid;grid-template-columns:minmax(0,1fr) 190px 26px;gap:0 10px;align-items:center;min-height:40px}
.h summary{cursor:pointer;list-style:none}
.h summary::-webkit-details-marker{display:none}
.h summary .name::before{content:"";display:inline-block;width:6px;height:6px;margin:0 9px 1px 1px;border-right:2px solid var(--dim);border-bottom:2px solid var(--dim);transform:rotate(-45deg)}
.h details[open]>summary .name::before{transform:rotate(45deg)}
.h .row .name{padding-left:18px;color:var(--dim)}
.h .name{display:flex;align-items:center;font-weight:600}
.h .row .name{font-weight:400}
.h .name::after{content:"";flex:1;min-width:8px;margin-left:8px;border-bottom:2px dotted var(--line)}
.h summary b,.h .row b,.h .total b{text-align:right}
.h details ul{padding:0 0 8px 18px}
.h details li{padding:5px 0;border-top:1px solid var(--line)}
.h .total{grid-template-columns:minmax(0,1fr) auto;border-top:2px dashed var(--dim);margin-top:6px;padding-top:6px;font-weight:700;font-size:16px}

.h .list li{padding:8px 0;border-top:1px solid var(--line)}
.h .list p{margin-bottom:2px}
.h .quiet p{color:var(--dim)}
.h .leftover{border-top:1px solid var(--line);padding-top:8px}
.h .state{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;margin:0}
.h .state svg{width:13px;height:13px;flex:none}
.h .state.ok{color:var(--ok)}.h .state.bad{color:var(--bad)}.h .state.wait{color:var(--warn)}.h .state.off{color:var(--dim);font-weight:400}
.h ol.list{counter-reset:next}
.h ol.list li{counter-increment:next;position:relative;padding-left:22px}
.h ol.list li::before{content:counter(next);position:absolute;left:0;top:8px;font-weight:700}
.h .two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px;align-items:start}
.h footer{margin-top:28px;border-top:1px solid var(--line);padding-top:8px;color:var(--dim);font-size:12px}

@media (max-width:560px){
  .h .ask li{grid-template-columns:auto minmax(0,1fr)}
  .h .age{grid-column:2;text-align:left}
  .h .road{display:flex;flex-direction:column;gap:8px}
  .h .stage{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;align-items:center}
  .h .stage h3{grid-column:1/-1}
  .h .stage>small{grid-column:1/-1;margin:0}
  .h .live .since{margin:0}
  .h .state.bad,.h .live .state{grid-column:1/-1}
  .h .arrow{align-self:flex-start;margin-left:8px;transform:rotate(135deg)}
  .h .cut{justify-content:flex-end;min-height:44px}
  .h .cut::before{inset:50% 0 auto 0;border-left:0;border-top:2px dashed var(--dim)}
  .h .stamp,.h .upto{width:auto;margin-right:12px}
  .h .stamp br{display:none}
  .h summary,.h .row{grid-template-columns:minmax(0,1fr) 26px;padding:6px 0}
  .h summary .sq,.h .row .sq{grid-column:1;grid-row:2;padding-left:18px;margin-top:3px}
  .h summary b,.h .row b{grid-column:2;grid-row:1}
  .h .two{grid-template-columns:minmax(0,1fr)}
}
`;

/**
 * @param {ReturnType<import("./model.mjs").buildStatus>} model
 * @param {{ repo: string, now: Date, trialEnd?: string,
 *   production: { date: string, days: number, url: string, deploy: "passing"|"failing"|"running"|"none" } }} facts
 */
export function renderPage(model, { repo, now, trialEnd, production }) {
  const trial = trialEnd ? ` Es una prueba hasta el ${esc(shortDate.format(new Date(`${trialEnd}T12:00:00-06:00`)))}.` : "";
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coti: cómo va</title>
<style>${CSS}</style>
</head>
<body>
<main class="h">
<p class="when">Foto del ${esc(longDate.format(now))}, ${esc(clock.format(now))} h<span id="age"></span></p>
${decisions(model, repo)}
${road(model, { repo, production })}
${ticket(model, repo)}
${progress(model, repo)}
${pendingWork(model, repo)}
<footer>Se arma con git y GitHub. Las frases en español, las decisiones y lo que falta probar se anotan en human/estado.json.${trial}</footer>
</main>
<script>
const hours = Math.floor((Date.now() - ${now.getTime()}) / 36e5);
if (hours >= 12) document.getElementById("age").innerHTML = " · <b>ya tiene " + (hours < 48 ? hours + " horas" : Math.floor(hours / 24) + " días") + ": pide una nueva</b>";
</script>
</body>
</html>
`;
}
