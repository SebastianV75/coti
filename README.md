# Coti

**Manda una foto y una nota de voz. Coti arma la cotización, la manda por WhatsApp y cobra el anticipo.**

Hecho para el [Deskathon 2026](https://deskathon.deska.dev) (Guadalajara, 10–12 de diciembre) bajo la temática **“Agentes para todos”**.

Demo: <https://coti-production-a6833b8d.up.railway.app>

---

## El problema

Un impermeabilizador o un pintor en Guadalajara cotiza de noche, en Excel o en una libreta. Tarda uno o dos días, se le olvida dar seguimiento y el anticipo lo cobra en efectivo cuando ya está en la obra. Las agencias cobran entre $10,000 y $60,000 MXN por un bot que hace una parte de eso.

Coti hace el flujo completo desde el celular:

```
foto + audio  →  datos del trabajo  →  precios del negocio  →  PDF
                                                              ↓
              anticipo cobrado  ←  link de pago  ←  WhatsApp al cliente
```

## Qué hace

1. **Escucha.** Transcribe la nota de voz en el equipo, con Parakeet (Hex) o Whisper. El audio no sale de la máquina.
2. **Mira.** Claude lee las fotos y describe lo que importa para cotizar: superficie, grietas, humedad, accesos.
3. **Entiende.** Saca cliente, dirección, oficio, área, notas y para cuándo, en una estructura validada.
4. **Cotiza con tus precios.** Nunca inventa cifras: usa el catálogo de `Mis precios`. Si falta un dato, lo deja anotado para la visita.
5. **Entrega.** Genera el PDF con folio, partidas, IVA y anticipo del 50%, redacta el WhatsApp y deja el link de cobro.
6. **Sigue.** Cada cotización tiene estado (borrador, enviada, aceptada, anticipo pagado, perdida) y recordatorio de seguimiento.

## Cómo correrlo

Requisitos: Node 22+, `ffmpeg` y, opcionalmente, `hex` (dictado local de la máquina) para transcribir con Parakeet.

```bash
npm install
export ANTHROPIC_API_KEY="sk-ant-..."
npm run dev
```

Abre <http://localhost:3000>.

Sin `ANTHROPIC_API_KEY` la app arranca en **modo demo** con una cotización de ejemplo y lo marca en la consola del agente. Así se puede probar el flujo completo sin gastar tokens.

Variables:

| Variable | Para qué |
|---|---|
| `ANTHROPIC_API_KEY` | Fotos + extracción + redacción del mensaje (Claude Sonnet) |
| `ANTHROPIC_MODEL` | Opcional, por defecto `claude-sonnet-5-5` |
| `GEMINI_*` | No se usa; la primera versión del prototipo fue con Gemini y se retiró |

Transcripción: se intenta `hex transcribe` (Parakeet v3, multilingüe, ~200 ms por nota) y, si Hex no está, cae a Whisper base local con Transformers.js.

## Arquitectura

```
app/
  page.tsx                  Tablero: cotizaciones, anticipos, tasa de cierre
  nueva/                    Fotos + nota de voz + consola del agente
  cotizacion/[id]/          Documento, PDF, WhatsApp, estados
  pagar/[id]/               Checkout del anticipo (demo)
  api/quotes                POST: corre el agente; GET: lista
  api/quotes/[id]/pdf       PDF con pdf-lib
lib/
  agent.ts                  Orquestación y pasos con herramienta + duración
  ai.ts                     Claude: visión + extracción con tool use
  hex.ts / whisper.ts       Transcripción local
  catalog.ts                Mis precios
  db.ts                     Persistencia (JSON atómico)
  pdf.ts                    Cotización en PDF
deska-panel/                Panel de Deska con las cotizaciones en vivo
```

El agente no es un chat: es una tubería con pasos nombrados que la interfaz muestra en vivo, cada uno con su herramienta y su duración real (`audio.transcribir`, `vision.analizar`, `datos.extraer`, `precios.consultar`, `cotizacion.calcular`, `pdf.generar`, `whatsapp.redactar`). La visión, la extracción de datos y el mensaje salen de una sola llamada a Claude: esos dos últimos pasos dicen que su tiempo va incluido en `vision.analizar` en vez de mostrar una cifra propia.

## Panel de Deska

`deska-panel/` es un panel de comunidad que muestra lo que está por cobrar y las cotizaciones abiertas, y abre cada una en Coti.

Para cargarlo: en Deska, **Marketplace → Build a panel → Load a folder → `deska-panel/`**. El panel apunta al host de la demo; si lo corres en otro dominio, cambia `API` al inicio de `deska-panel/app.js`.

## Qué es real y qué es de demo

| Pieza | Estado |
|---|---|
| Transcripción de audio | Real, local (Parakeet / Whisper) |
| Lectura de fotos y extracción | Real (Claude) |
| Precios y cálculo | Real, catálogo del negocio |
| PDF | Real |
| Envío por WhatsApp | Link `wa.me` con el mensaje ya redactado; no usa la API de WhatsApp |
| Cobro del anticipo | Checkout de prueba: cambia el estado y muestra el flujo, **no cobra dinero real** |
| Login / multiusuario | Fuera de alcance del hackathon |

## Lo que sigue

- Aprender precios del historial real de cada negocio y no solo del catálogo.
- WhatsApp Cloud API para mandar y recibir sin salir de la app.
- MercadoPago o Stripe Connect para que el anticipo caiga en la cuenta del contratista.
- Recordatorios automáticos por WhatsApp a los 3 y 7 días.

## Licencia

MIT.
