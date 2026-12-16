<div align="center">

# coti.

### Cotizaciones con fotos y nota de voz.

**Manda una foto y una nota de voz. Coti arma la cotización y deja listo el WhatsApp para enviarla.**

[Demo del Deskathon](https://coti-production-a6833b8d.up.railway.app) · [Ver el video (2 min)](https://youtu.be/GceApRGYkM0) · [Cómo funciona](#cómo-funciona) · [Probarlo en tu equipo](#probarlo-en-tu-equipo)

Hecho en Guadalajara para el **Deskathon 2026** · Temática *“Agentes para todos”*

![Tablero de Coti con cotizaciones, anticipos cobrados y tasa de cierre](docs/screenshot.png)

<details>
<summary><strong>Ver la cotización, la página del cliente y el PDF</strong></summary>

<br>

<img src="docs/cotizacion.png" alt="Cotización con seguimiento por WhatsApp, total y partidas" width="900">

<img src="docs/checkout.png" alt="El cliente revisa conceptos e importes antes de apartar el trabajo" width="700">

<img src="docs/pdf.png" alt="PDF de una cotización Coti" width="480">

</details>

</div>

---

## El problema

En México hay millones de oficios independientes: impermeabilizadores, pintores, plomeros, electricistas, albañiles. Son buenos en su trabajo, pero vender les cuesta:

- **Cotizan de noche**, en una libreta o en Excel, después de una jornada en la obra.
- **Tardan uno o dos días** en mandar el precio, y para entonces el cliente ya llamó a alguien más.
- **Se les olvida dar seguimiento** a las cotizaciones que no contestaron.
- **El anticipo lo cobran en efectivo** cuando ya están en la obra, si es que lo cobran.

Las agencias cobran entre $10,000 y $60,000 pesos por un bot que resuelve solo una parte de esto. La mayoría de estos negocios nunca va a pagar eso.

## La solución

Coti es un asistente que hace todo el trámite de vender un trabajo, desde el celular y en el tiempo que tardas en mandar un audio.

Le cuentas el trabajo **como se lo contarías a tu ayudante**: una foto de la azotea y un audio que diga “es para doña Rosa, en Jardines del Sur, son 62 metros, tiene dos grietas y lo quiere para el viernes”. Coti hace el resto.

> **De dos días a dos minutos**, con el cliente aceptando desde su celular.

## Cómo funciona

| | | |
|---|---|---|
| **1. Mandas foto y audio** | **2. Coti arma la cotización** | **3. Tu cliente la acepta** |
| Desde el celular, sin llenar formularios. También puedes escribir la nota si no quieres hablar. | Escucha el audio, mira las fotos, entiende el trabajo y lo cotiza con **tus** precios. | Sale el PDF listo, el mensaje de WhatsApp redactado y un link donde el cliente la acepta y ve a dónde depositar el anticipo. |

Mientras trabaja, Coti te enseña qué está haciendo en cada momento: escuchar el audio, revisar las fotos, buscar tus precios, calcular, armar el PDF. No es una caja negra ni un chat; ves el trabajo hecho paso por paso.

## Qué hace Coti por ti

- **🎙️ Te escucha.** Entiende notas de voz en español, dichas como hablas normalmente. El audio se transcribe con Groq (Whisper en la nube) y no se guarda: solo queda el texto. Si corres Coti en tu equipo, también puede transcribir ahí mismo, sin internet.
- **📸 Ve el trabajo.** Lee las fotos y detecta lo que importa para cotizar: grietas, humedad, tipo de superficie, accesos.
- **💰 Cotiza con tus precios.** Nunca inventa cifras. Usa tu lista de precios, y si le falta un dato lo deja marcado como “por confirmar en la visita”.
- **❓ Pregunta lo que falta.** Si no viene el nombre o el teléfono, te lo pide. Si falta la cantidad de un concepto de tu lista, puedes responder ahí mismo o dejarlo para la visita.
- **📄 Entrega un documento profesional.** PDF con folio, datos del cliente, partidas con su cálculo, IVA y anticipo del 50 %.
- **✏️ Te deja corregirlo.** Cambia cantidades, quita partidas o agrega conceptos de Mis precios; el servidor vuelve a calcular los totales.
- **💬 Te ayuda a mandarlo por WhatsApp.** Puedes enviarlo desde el ticket o desde la cotización. Coti abre WhatsApp con el mensaje y el link; tú confirmas el envío.
- **🧾 El cliente la acepta desde su link, sin crear cuenta.** Ve conceptos, importes y lo que queda por confirmar; puede descargar el PDF o escribirte una duda.
- **💳 El anticipo llega directo a tu banco.** Al aceptar, el cliente ve tu CLABE y te manda su comprobante. Coti no toca ese dinero: tú confirmas cuando llegó.
- **🔒 Cada negocio ve solo lo suyo.** Entras con tu correo y un código, sin contraseña.
- **🔔 No deja que se te escape nadie.** El tablero te dice a quién toca escribirle hoy; también recupera borradores que llevan más de tres horas sin mandar.
- **📊 Te muestra cómo va tu negocio.** Cuánto has cotizado, cuánto ya cobraste, cuánto falta por cobrar y cuántas cotizaciones cierras.

## Para quién es

Para cualquier negocio que cotiza por trabajo. Al crear tu cuenta eliges tus oficios y Coti te carga una lista para empezar, con precios de muestra que cambias por los tuyos.

En **Mis precios** agregas, editas y borras tus conceptos (con su unidad, precio y categoría), creas categorías nuevas con solo escribirlas, o pegas tu lista desde Excel o Google Sheets. Coti cotiza solo con esos números: lo que no esté en tu lista queda pendiente para la visita.

Si anotas tu costo, Coti te sugiere el precio con el margen que elijas y muestra la ganancia estimada en la cotización. El costo y la ganancia no se incluyen en el PDF, el mensaje de WhatsApp ni el link del cliente. En **Mi negocio** pones el nombre, el teléfono, las condiciones de pago, la garantía y la cuenta para el anticipo.

## Panel de Deska

La versión del Deskathon incluía un panel para [Deska](https://deska.dev), en [`deska-panel/`](deska-panel). Leía las cotizaciones de la demo pública sin iniciar sesión; desde que hay cuentas eso ya no es posible y **el panel no funciona con esta versión**.

## Qué es real y qué es de demostración

Preferimos ser claros sobre lo que ya funciona:

| Parte | Estado |
|---|---|
| Entender el audio | ✅ Funciona: en la nube con Groq, o en tu equipo con Whisper |
| Leer las fotos y entender el trabajo | ✅ Funciona, con IA |
| Cotizar con tus precios | ✅ Funciona |
| PDF de la cotización | ✅ Funciona |
| Cuentas, cada negocio con sus datos | ✅ Funciona: entras con un código por correo |
| Mensaje de WhatsApp | ✅ Se abre WhatsApp con el mensaje ya escrito; lo envías tú |
| El cliente acepta desde su link | ✅ Funciona, sin cuenta |
| Cobro del anticipo | ✋ Por transferencia a tu cuenta; tú marcas cuándo llegó. El cobro con tarjeta, OXXO o SPEI es la siguiente prioridad de la [hoja de ruta](docs/roadmap.md) |
| Avisos al celular | ⏳ Todavía no: los pendientes se ven al abrir Coti |

## Lo que sigue

1. **Cobros reales con Mercado Pago o Stripe.** El anticipo se deposita en la cuenta del contratista y la cotización pasa a pagada cuando lo confirma el procesador.
2. **Anticipo configurable.** Hoy es siempre el 50 %; cada negocio elige su porcentaje, un monto fijo o lo que cuestan los materiales.

La lista completa está en la [hoja de ruta](docs/roadmap.md).

---

## Probarlo en tu equipo

Necesitas [Node.js](https://nodejs.org) 22 o más reciente, [pnpm](https://pnpm.io/installation), Docker (para la base de datos) y `ffmpeg`.

```bash
git clone https://github.com/SebastianV75/coti.git
cd coti
pnpm install
cp .env.example .env
docker compose up -d   # Postgres en 127.0.0.1:5433
pnpm dev
```

Abre <http://localhost:3000> y crea tu cuenta con cualquier correo: en tu equipo, sin servidor de correo configurado, **el código de acceso sale en la terminal** donde corre `pnpm dev`.

Sin llave de Anthropic, Coti corre en modo demo: lee la nota escrita con reglas simples y no analiza las fotos. En **Nueva cotización**, el botón **Usar el ejemplo** carga un trabajo de muestra.

**Para usarlo con tus propias fotos y audios**, agrega a `.env` tu llave de Anthropic. La de Groq es opcional y sirve para transcribir en la nube:

```bash
ANTHROPIC_API_KEY=sk-ant-...
GROQ_API_KEY=gsk_...
```

Sin la llave de Groq, el audio se transcribe en tu equipo; la primera vez se descarga el modelo de Whisper (unos 80 MB). El resto de las variables está en [`.env.example`](.env.example) y los pasos para publicarlo, en [`docs/deploy.md`](docs/deploy.md).

La imagen de vista previa para GitHub está en [`docs/social-preview.png`](docs/social-preview.png) (1280 × 640).

### Pruebas

```bash
pnpm lint
pnpm typecheck
pnpm test           # pruebas unitarias
pnpm exec playwright install chromium   # solo la primera vez
pnpm test:e2e       # recorridos en navegador con Playwright
```

`pnpm test:e2e` construye la app, usa el puerto 3202 (se cambia con `E2E_PORT`) y el Postgres de `docker compose up -d`, en una base aparte que borra antes de empezar.

<details>
<summary><strong>Cómo está hecho (para quien quiera ver el código)</strong></summary>

<br>

- **App:** Next.js y React, pensada primero para celular.
- **IA:** Claude lee las fotos, entiende el trabajo y redacta el mensaje.
- **Audio:** Groq (Whisper en la nube) si hay llave; si no, Whisper en el equipo.
- **PDF:** generado en el servidor con `pdf-lib`.
- **Datos:** Postgres con Drizzle. Para cambiar las tablas: se edita `lib/db/esquema.ts` y `pnpm db:generar` escribe la migración, que se aplica sola al arrancar.
- **Cuentas:** Better Auth con código por correo, en la misma base.

El agente es una secuencia de pasos con nombre (transcribir, analizar fotos, extraer datos, consultar precios, calcular, generar PDF, redactar WhatsApp). La pantalla muestra cada paso en vivo con el tiempo real que tardó.

```
app/          Pantallas (portada, registro, tablero, cotizaciones, link del cliente, precios, ayuda) y la API
components/   Componentes de la interfaz
lib/          El agente, la IA, la transcripción, los precios y el PDF
drizzle/      Migraciones de la base
deska-panel/  Panel para Deska (versión del Deskathon)
tests/, e2e/  Pruebas unitarias y de navegador
evals/        Casos para medir las respuestas de la IA
docs/         Capturas, despliegue y material de la entrega
```

</details>

## Licencia

El código está bajo licencia [MIT](LICENSE). Las tipografías de `assets/fonts/` tienen su propia licencia (SIL OFL), incluida en la misma carpeta.

---

<div align="center">

**Coti** · Hecho en Guadalajara para el Deskathon 2026

</div>
