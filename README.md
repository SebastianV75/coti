<div align="center">

# coti.

### Cotizaciones que se cobran solas.

**Manda una foto y una nota de voz. Coti arma la cotización y deja listo el WhatsApp para enviarla.**

[Ver la demo](https://coti-production-a6833b8d.up.railway.app) · [Ver el video (2 min)](https://youtu.be/GceApRGYkM0) · [Cómo funciona](#cómo-funciona) · [Probarlo en tu equipo](#probarlo-en-tu-equipo)

Hecho en Guadalajara para el **Deskathon 2026** · Temática *“Agentes para todos”*

![Tablero de Coti con cotizaciones, anticipos cobrados y tasa de cierre](docs/screenshot.png)

<details>
<summary><strong>Ver la cotización, el checkout del cliente y el PDF</strong></summary>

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

> **De dos días a dos minutos**, y con el anticipo cobrado antes de llegar a la obra.

## Cómo funciona

| | | |
|---|---|---|
| **1. Mandas foto y audio** | **2. Coti arma la cotización** | **3. Se manda y se cobra** |
| Desde el celular, sin llenar formularios. También puedes escribir la nota si no quieres hablar. | Escucha el audio, mira las fotos, entiende el trabajo y lo cotiza con **tus** precios. | Sale el PDF listo, el mensaje de WhatsApp redactado y el link para que el cliente pague el anticipo. |

Mientras trabaja, Coti te enseña qué está haciendo en cada momento: escuchar el audio, revisar las fotos, buscar tus precios, calcular, armar el PDF. No es una caja negra ni un chat; ves el trabajo hecho paso por paso.

## Qué hace Coti por ti

- **🎙️ Te escucha.** Entiende notas de voz en español, dichas como hablas normalmente. En la demo el audio se transcribe con Groq (Whisper en la nube) y no se guarda: solo queda el texto. Si corres Coti en tu equipo, también puede transcribir ahí mismo, sin internet.
- **📸 Ve el trabajo.** Lee las fotos y detecta lo que importa para cotizar: grietas, humedad, tipo de superficie, accesos.
- **💰 Cotiza con tus precios.** Nunca inventa cifras. Usa tu lista de precios, y si le falta un dato lo deja marcado como “por confirmar en la visita”.
- **❓ Pregunta lo que falta.** Si no viene el nombre o el teléfono, te lo pide. Si falta la cantidad de un concepto de tu lista, puedes responder ahí mismo o dejarlo para la visita.
- **📄 Entrega un documento profesional.** PDF con folio, datos del cliente, partidas con su cálculo, IVA y anticipo del 50 %.
- **✏️ Te deja corregirlo.** Cambia cantidades, quita partidas o agrega conceptos de Mis precios; el servidor vuelve a calcular los totales.
- **💬 Te ayuda a mandarlo por WhatsApp.** Puedes enviarlo desde el ticket o desde la cotización. Coti abre WhatsApp con el mensaje y el link; tú confirmas el envío.
- **💳 Anticipo desde el celular.** El cliente recorre el flujo de pago; en la demo queda marcado como pagado, pero no se cobra dinero real.
- **🧾 El cliente revisa antes de pagar.** Ve conceptos, importes, lo que queda por confirmar y puede descargar el PDF o escribirte una duda.
- **🔔 No deja que se te escape nadie.** El tablero te dice a quién toca escribirle hoy; también recupera borradores que llevan más de tres horas sin mandar.
- **📊 Te muestra cómo va tu negocio.** Cuánto has cotizado, cuánto ya cobraste, cuánto falta por cobrar y cuántas cotizaciones cierras.

## Para quién es

Para cualquier negocio que cotiza por trabajo. La demo trae una lista de ejemplo de impermeabilización, pintura, plomería, electricidad y albañilería, pero cada negocio carga la suya.

En **Mis precios** agregas, editas y borras tus conceptos (con su unidad, precio y categoría), creas categorías nuevas con solo escribirlas, o pegas tu lista desde Excel o Google Sheets. Coti cotiza solo con esos números: lo que no esté en tu lista queda pendiente para la visita.

Si anotas tu costo, Coti te sugiere el precio con el margen que elijas y muestra la ganancia estimada en la cotización. El costo y la ganancia no se incluyen en el PDF, el mensaje de WhatsApp ni el checkout del cliente. En **Mi negocio** pones el nombre, el teléfono, las condiciones de pago y la garantía que salen en cada cotización.

En la demo pública los conceptos de ejemplo y los datos del negocio no se cambian; lo que tú agregues sí.

## Vive dentro de Deska

Coti incluye un panel para [Deska](https://deska.dev). Desde tu espacio de trabajo ves lo que está por cobrar, a quién toca escribirle y las cotizaciones abiertas, abres cualquiera con un clic y recibes un aviso cuando un cliente paga el anticipo.

<img src="docs/deska-panel.png" alt="Panel de Coti dentro de Deska" width="320">

Para cargarlo: en Deska, **Marketplace → Build a panel → Load a folder → `deska-panel/`**.

## Qué es real y qué es de demostración

Preferimos ser claros sobre lo que ya funciona:

| Parte | Estado |
|---|---|
| Entender el audio | ✅ Funciona: en la nube con Groq, o en tu equipo con Whisper |
| Leer las fotos y entender el trabajo | ✅ Funciona, con IA |
| Cotizar con tus precios | ✅ Funciona |
| PDF de la cotización | ✅ Funciona |
| Mensaje de WhatsApp | ✅ Se abre WhatsApp con el mensaje ya escrito; lo envías tú |
| Cobro del anticipo | 🧪 Pago de prueba: muestra el flujo completo, **no cobra dinero real**. Mercado Pago o Stripe es la prioridad 2 |
| Edición y envío | ✅ Puedes corregir las partidas y abrir WhatsApp desde el ticket o la cotización |
| Base de datos y cuentas para varios negocios | ⏳ Prioridad 1 de la [hoja de ruta](docs/roadmap.md) |

## Lo que sigue

Coti ya cotiza, manda y muestra el cobro de punta a punta. Para que lo use un negocio real con dinero real, estas son las tres prioridades, en este orden:

1. **Base de datos y cuentas.** Hoy el backend (las rutas de Next.js en Railway) guarda todo en archivos JSON y la demo es un solo negocio público, sin inicio de sesión. Sigue Postgres y cuentas de contratista, cada una con sus cotizaciones y sus precios, y con costos y ganancia visibles solo para el dueño.
2. **Cobros reales con Mercado Pago o Stripe.** El anticipo se deposita en la cuenta del contratista, con tarjeta, OXXO o SPEI, y la cotización pasa a pagada cuando lo confirma el procesador.
3. **Anticipo configurable.** Hoy es siempre el 50 %; cada negocio elige su porcentaje, un monto fijo o lo que cuestan los materiales.

Después: que el cliente acepte desde su enlace y saber si ya la abrió, ajustar precios en la obra, trabajar sin señal, el saldo y el cierre del trabajo, y Coti como contacto de WhatsApp.

La lista completa está en la [hoja de ruta](docs/roadmap.md).

---

## Probarlo en tu equipo

Necesitas [Node.js](https://nodejs.org) 22 o más reciente, [pnpm](https://pnpm.io/installation) y `ffmpeg`.

```bash
git clone https://github.com/SebastianV75/coti.git
cd coti
pnpm install
pnpm dev
```

Abre <http://localhost:3000>.

**Sin configurar nada**, Coti arranca en modo demo con cuatro cotizaciones de ejemplo, para que puedas recorrer todo el flujo sin costo.

En **Nueva cotización** también hay un botón **Probar con un ejemplo** que carga una foto, una nota de voz y una nota escrita de muestra.

**Para usarlo con tus propias fotos y audios**, copia `.env.example` a `.env.local` y agrega tu llave de Anthropic. La de Groq es opcional y sirve para transcribir en la nube:

```bash
ANTHROPIC_API_KEY=sk-ant-...
GROQ_API_KEY=gsk_...
```

Igual que en la demo pública, los conceptos de ejemplo y los datos del negocio empiezan protegidos; para cambiarlos en tu equipo, agrega `COTI_PROTECT_SEEDS=false` a `.env.local`.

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

`pnpm test:e2e` construye la app, usa el puerto 3202 (se cambia con `E2E_PORT`) y **borra la carpeta `data/`** antes de empezar.

<details>
<summary><strong>Cómo está hecho (para quien quiera ver el código)</strong></summary>

<br>

- **App:** Next.js y React, pensada primero para celular.
- **IA:** Claude lee las fotos, entiende el trabajo y redacta el mensaje.
- **Audio:** Groq (Whisper en la nube) si hay llave; si no, Whisper en el equipo.
- **PDF:** generado en el servidor con `pdf-lib`.
- **Datos:** se guardan en archivos JSON, sin base de datos que instalar.

El agente es una secuencia de pasos con nombre (transcribir, analizar fotos, extraer datos, consultar precios, calcular, generar PDF, redactar WhatsApp). La pantalla muestra cada paso en vivo con el tiempo real que tardó.

```
app/          Pantallas (tablero, nueva cotización, cotización, pago, precios) y la API
components/   Componentes de la interfaz
lib/          El agente, la IA, la transcripción, los precios y el PDF
deska-panel/  Panel para Deska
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
