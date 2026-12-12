// Copia para el panel de las reglas de lib/seguimiento.ts y lib/whatsapp.ts.
// El panel es estático y no puede importar el TypeScript de la app;
// tests/unit/deska-panel.test.ts comprueba que ambas versiones den lo mismo.
(() => {
  const DIA = 86_400_000;
  const dayFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const mxn = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  });

  function diaMx(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : dayFmt.format(d);
  }

  const diffDias = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA);
  const fechaEnvio = (q) => (q.enviadaAt && diaMx(q.enviadaAt) ? q.enviadaAt : q.createdAt);

  function fechaSeguimiento(q) {
    if (q.followUpAt && diaMx(q.followUpAt)) return new Date(q.followUpAt);
    const envio = new Date(fechaEnvio(q));
    return Number.isNaN(envio.getTime()) ? null : new Date(envio.getTime() + 3 * DIA);
  }

  /** Enviadas, o aceptadas sin anticipo, cuyo seguimiento ya llegó. Las más atrasadas primero. */
  function pendientes(quotes, now = new Date()) {
    const hoy = diaMx(now);
    const out = [];
    for (const quote of quotes) {
      if (quote.status !== "enviada" && quote.status !== "aceptada") continue;
      const cuando = fechaSeguimiento(quote);
      const dia = cuando && diaMx(cuando);
      if (!dia || dia > hoy) continue;
      const envio = diaMx(fechaEnvio(quote)) ?? dia;
      out.push({ quote, diasDesdeEnvio: Math.max(0, diffDias(envio, hoy)), cuando: cuando.getTime() });
    }
    return out.sort((a, b) => a.cuando - b.cuando);
  }

  /** Borradores hechos hace más de 3 horas que nadie mandó, sin los de ejemplo. Los más viejos primero. */
  function borradores(quotes, now = new Date()) {
    const hoy = diaMx(now);
    if (!hoy) return [];
    const out = [];
    for (const quote of quotes) {
      if (quote.status !== "borrador" || /^seed-/.test(quote.id)) continue;
      const hecha = new Date(quote.createdAt);
      const dia = diaMx(hecha);
      if (!dia) continue;
      const ms = now.getTime() - hecha.getTime();
      if (ms < 3 * 3_600_000) continue;
      out.push({ quote, dias: Math.max(0, diffDias(dia, hoy)), horas: Math.floor(ms / 3_600_000) });
    }
    return out.sort((a, b) => Date.parse(a.quote.createdAt) - Date.parse(b.quote.createdAt));
  }

  function detalleBorrador(dias, horas) {
    const cuando = dias <= 0 ? `hace ${horas} ${horas === 1 ? "hora" : "horas"}` : haceCuanto(dias);
    return `La hiciste ${cuando} y no la mandaste`;
  }

  function haceCuanto(dias) {
    if (dias <= 0) return "hoy";
    if (dias === 1) return "ayer";
    if (dias < 14) return `hace ${dias} días`;
    if (dias < 60) return `hace ${Math.floor(dias / 7)} semanas`;
    return `hace ${Math.floor(dias / 30)} meses`;
  }

  function detalle(status, dias) {
    return status === "aceptada"
      ? `Aceptada, falta el anticipo · enviada ${haceCuanto(dias)}`
      : `Enviada ${haceCuanto(dias)}`;
  }

  const NEGOCIO = /^(casa|ferreter|grupo|constructora|despacho|taller|tienda|hotel|restaurante|cl[ií]nica|escuela|inmobiliaria|comercial|materiales|servicios)\b|\bs\.?a\.?\b|\bde c\.?v\.?\b/i;

  function saludoNombre(nombre) {
    const n = (nombre ?? "").trim().replace(/\s+/g, " ");
    if (!n) return "";
    return NEGOCIO.test(n) ? n : n.split(" ")[0];
  }

  function trabajoCorto(descripcion) {
    const d = (descripcion ?? "").trim().replace(/\s+/g, " ");
    if (!d) return "";
    const minus = `${d.charAt(0).toLowerCase()}${d.slice(1)}`;
    if (minus.length <= 80) return minus;
    const corte = minus.slice(0, 80);
    return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), 40))}…`;
  }

  function mensaje(q, payUrl) {
    const nombre = saludoNombre(q.cliente?.nombre);
    const hola = nombre ? `Hola ${nombre}, ¿cómo estás?` : "Hola, ¿cómo estás?";
    const trabajo = trabajoCorto(q.trabajo?.descripcion);
    const cot = trabajo ? `la cotización ${q.folio} de ${trabajo}` : `la cotización ${q.folio}`;

    if (q.status === "aceptada") {
      return [
        `${hola} Gracias por aceptar ${cot}.`,
        `Para apartar la fecha del trabajo solo falta el anticipo de ${mxn.format(q.anticipo)} (el total es ${mxn.format(q.total)}). Lo puedes pagar aquí: ${payUrl}`,
        "Cualquier duda, con gusto te ayudo.",
      ].join("\n\n");
    }
    return [
      `${hola} Te escribo para saber si pudiste revisar ${cot}. El total es ${mxn.format(q.total)}.`,
      `Si tienes alguna duda o quieres ajustar algo, con gusto lo vemos. Y si ya estás de acuerdo, el anticipo de ${mxn.format(q.anticipo)} se paga aquí: ${payUrl}`,
      "Quedo pendiente. Gracias.",
    ].join("\n\n");
  }

  /** null si no hay un teléfono utilizable (menos de 10 dígitos). */
  function waLink(telefono, texto) {
    const digits = (telefono ?? "").replace(/\D/g, "");
    if (digits.length < 10) return null;
    return `https://wa.me/${digits.length === 10 ? `52${digits}` : digits}?text=${encodeURIComponent(texto)}`;
  }

  /**
   * Qué avisar y qué recordar. `previo` es lo guardado la vez anterior (null la primera):
   * la primera vez no se avisan los anticipos viejos, solo los seguimientos pendientes.
   */
  function avisos(quotes, previo, now = new Date()) {
    const pagadas = quotes.filter((q) => q.status === "anticipo_pagado");
    const hoy = pendientes(quotes, now).map((p) => p.quote);
    // La fecha va en la clave: un seguimiento pospuesto vuelve a avisar cuando toca.
    const clave = (q) => `${q.id}:${q.followUpAt || ""}`;
    const estado = { pagadas: pagadas.map((q) => q.id), seguimientos: hoy.map(clave) };

    const pagos = previo ? pagadas.filter((q) => !previo.pagadas?.includes(q.id)) : [];
    const nuevos = hoy.filter((q) => !previo?.seguimientos?.includes(clave(q)));
    const nombre = (q) => q.cliente?.nombre || "Un cliente";

    const partes = [];
    if (pagos.length === 1) partes.push(`${nombre(pagos[0])} pagó su anticipo de ${mxn.format(pagos[0].anticipo)}.`);
    else if (pagos.length > 1) partes.push(`${pagos.length} clientes pagaron su anticipo.`);
    if (nuevos.length) {
      partes.push(
        hoy.length === 1 ? `Hoy toca escribir a ${nombre(hoy[0])}.` : `Hoy toca escribir a ${hoy.length} clientes.`
      );
    }
    if (!partes.length) return { aviso: null, estado };

    const title = pagos.length ? "Anticipo pagado" : "Seguimiento de hoy";
    const body = partes.join(" ");
    return { aviso: { title, body: body.length > 240 ? `${body.slice(0, 239)}…` : body }, estado };
  }

  globalThis.CotiSeguimiento = { pendientes, borradores, detalle, detalleBorrador, mensaje, waLink, avisos };
})();
