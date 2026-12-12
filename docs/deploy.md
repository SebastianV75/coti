# Despliegue en Railway

Coti corre como un solo contenedor (Next.js + ffmpeg) con un volumen para las
cotizaciones. El repo ya trae todo: [`Dockerfile`](../Dockerfile),
[`railway.json`](../railway.json) (build por Dockerfile, healthcheck
`/api/health`, reinicio ante fallos) y el endpoint `GET /api/health`. No hay que
configurar comando de build, de inicio ni puerto: Railway inyecta `PORT` y la
imagen escucha en él.

## 1. Crear el servicio

1. railway.com → **New Project** → **Deploy from GitHub repo** → elegir
   `SebastianV75/coti` (autorizar el acceso a GitHub si lo pide).
2. Rama: la que se quiera publicar (normalmente `main`). El primer build tarda
   unos minutos. Sin volumen ni variables la app arranca en modo demo y no
   conserva datos; se completa en los pasos 2 y 3.
3. En la pestaña **Settings** del servicio no hay que tocar *Builder*: debe decir
   **Dockerfile** (viene de `railway.json`).

## 2. Volumen (obligatorio)

Sin volumen, las cotizaciones se pierden en cada despliegue.

- En el lienzo del proyecto: clic derecho → **Volume** (o `Ctrl/Cmd+K` →
  “volume”) → conectarlo al servicio de Coti.
- **Mount path:** `/data`
- Ahí quedan `quotes.json`, `catalog.json` (Mis precios), `negocio.json` (Mi negocio, si se guardó) y, si se usa Whisper local, el caché de modelos
  (`/data/.cache`).

## 3. Variables

Pestaña **Variables** → **New Variable** (una por una, o *Raw Editor*):

| Nombre | Valor | Nota |
|---|---|---|
| `COTI_DATA_DIR` | `/data` | Debe coincidir con el *Mount path* del volumen. |
| `ANTHROPIC_API_KEY` | `sk-ant-…` | Sin ella la app corre en modo demo. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Opcional (es el valor por defecto). |
| `GROQ_API_KEY` | `gsk_…` | Transcripción de la nota de voz. Recomendado. |
| `COTI_STT` | `groq` | Recomendado para la demo: si Groq falla no cae a Whisper local (descarga unos 80 MB y usa RAM). Valores: `auto`, `groq`, `hex`, `whisper`, `none`. |

No agregar `PORT` ni `HOSTNAME`: los resuelve Railway y el contenedor.

Los datos del negocio que salen en la cotización se pueden fijar con
`COTI_NEGOCIO_NOMBRE`, `_RESPONSABLE`, `_TELEFONO`, `_CIUDAD`, `_GIRO`, `_RFC` y
`_CORREO`, además de `COTI_VIGENCIA_DIAS`, `COTI_CONDICIONES_PAGO` y
`COTI_GARANTIA` (ver [`.env.example`](../.env.example)). El link de pago del PDF
usa `COTI_URL_PUBLICA` o, en Railway, el dominio del servicio.

Límites de gasto y abuso (todas opcionales; el valor es el que se usa si no se definen):

| Variable | Por defecto | Para qué |
|---|---|---|
| `COTI_MAX_AGENT_RUNS_PER_HOUR` | `40` | Corridas del agente por hora, sumando a todos. |
| `COTI_MAX_AGENT_RUNS_PER_DAY` | `300` | Corridas del agente por día. |
| `COTI_AGENT_CONCURRENCY` | `2` | Corridas al mismo tiempo; `COTI_AGENT_QUEUE` (4) esperan turno. |
| `COTI_RATE_CREATE` | `8/600` | Cotizaciones nuevas por IP: `límite/segundos`. También `COTI_RATE_WRITE`, `COTI_RATE_READ`, `COTI_RATE_PAGE`. |
| `COTI_TRUST_PROXY` | `true` en producción | Toma la IP del cliente de `X-Real-IP` / `X-Forwarded-For`. |
| `COTI_PROTECT_SEEDS` | `true` | Las cotizaciones de ejemplo no cambian de estado, los 15 conceptos de ejemplo de Mis precios no se editan ni se borran y los datos del negocio son de solo lectura. |
| `COTI_ALLOWED_ORIGINS` | vacío | Orígenes extra, separados por coma, que pueden escribir en la API. |
| `COTI_FRAME_ANCESTORS` | vacío | Sitios que pueden mostrar Coti en un iframe (por defecto, Deska). Se lee al construir la imagen y el `Dockerfile` no la declara: para cambiarla hay que agregar `ARG COTI_FRAME_ANCESTORS` en la etapa `build`. |

Aparte, fijar un tope mensual en la consola de Anthropic y en la de Groq.

Al guardar, Railway muestra “Apply changes”: confirmar para que redespliegue.

## 4. Dominio

**Settings** → **Networking** → **Generate Domain**. Queda como
`https://<nombre>.up.railway.app` (el de la demo es
`https://coti-production-a6833b8d.up.railway.app`). Si pregunta por el puerto,
dejar el que detecta (el mismo que `PORT`).

Comprobar que está sano:

```bash
curl https://<dominio>/api/health
# {"ok":true,"version":"0.1.0","ai":true,"stt":"groq","storage":"ok"}
```

- `ai: false` → falta `ANTHROPIC_API_KEY` (modo demo).
- `stt: "whisper"` (o `"none"` con `COTI_STT=groq`) → falta `GROQ_API_KEY` (ver abajo).
- `storage: "sin-volumen"` (HTTP 200, con `aviso`) → en Railway, los datos no están
  en un volumen y se pierden en el siguiente deploy.
- `storage: "error"` (HTTP 503) → la carpeta de datos no se puede escribir.

Railway usa ese mismo endpoint como healthcheck del despliegue
(`healthcheckPath` en `railway.json`): si responde 503, el despliegue no se
activa y el contenedor anterior sigue sirviendo.

## 5. Panel de Deska

Cambiar dos lugares al dominio nuevo y recargar el panel en Deska:

1. [`deska-panel/app.js`](../deska-panel/app.js), línea 2 (sin barra final):
   ```js
   const API = "https://<dominio>";
   ```
2. [`deska-panel/panel.json`](../deska-panel/panel.json), lista `network`: el dominio
   sin `https://`, para que Deska deje al panel leer la API.

El panel usa `GET /api/quotes` y abre `/cotizacion/<id>` y `/nueva`.

## Transcripción de la nota de voz

Con `COTI_STT=auto` el orden es: **Groq** (si hay `GROQ_API_KEY`) → **Hex**
(solo existe en la máquina del autor) → **Whisper local** → aviso “No pude
transcribir la nota de voz”, y la cotización sigue con fotos y nota escrita.

- **En la nube se recomienda Groq** (`whisper-large-v3-turbo`): responde en
  segundos y no gasta memoria ni disco del contenedor.
- La imagen **no trae modelos**. Sin Groq y con llave de Anthropic, Whisper
  descarga el modelo (~80 MB) al arrancar el servidor, en segundo plano, y lo
  guarda en `/data/.cache`; necesita RAM extra. `COTI_PRELOAD=0` lo deja para la
  primera nota de voz.
- Si Groq falla en `auto`, se intenta Whisper; con `COTI_STT=groq` no se cae a
  nada más.

## Probar la imagen en local

```bash
docker build -t coti .
docker run --rm -p 3206:3000 -e PORT=3000 -v "$(mktemp -d)":/data coti
# en otra terminal:
curl localhost:3206/api/health
```

El contenedor arranca como root solo para ajustar el dueño de `/data` (Railway y
`docker -v` montan los volúmenes nuevos como root) y baja enseguida al usuario
`node`.

## Si se usa Vercel

No funciona tal cual: el disco es efímero (`quotes.json` se pierde), las
peticiones se limitan a 4.5 MB (fotos + audio la superan) y no hay ffmpeg ni Hex.
Haría falta mover `lib/db.ts` a Upstash Redis, comprimir las fotos en el
navegador antes de subirlas y usar solo Groq. No está implementado.

## Comprobar que la IP del cliente no se puede falsificar

Después del deploy, este comando no gasta IA (cada POST responde 400). Con la misma IP
real, debe aparecer un `429` a partir de la petición 9 aunque cada una mande otra
`X-Real-IP`. Si nunca aparece, el proxy deja pasar la cabecera y hay que tomar la IP de
otra forma (ver `lib/security/client-ip.ts`).

```sh
for i in $(seq 1 10); do curl -s -o /dev/null -w '%{http_code} ' -X POST -H "X-Real-IP: 6.6.6.$i" -F note= https://<dominio>/api/quotes; done
```
