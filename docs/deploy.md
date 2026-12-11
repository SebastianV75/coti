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
   unos minutos; falla hasta que exista el volumen y las variables, y eso es normal.
3. En la pestaña **Settings** del servicio no hay que tocar *Builder*: debe decir
   **Dockerfile** (viene de `railway.json`).

## 2. Volumen (obligatorio)

Sin volumen, las cotizaciones se pierden en cada despliegue.

- En el lienzo del proyecto: clic derecho → **Volume** (o `Ctrl/Cmd+K` →
  “volume”) → conectarlo al servicio de Coti.
- **Mount path:** `/data`
- Ahí quedan `quotes.json` y, si se usa Whisper local, el caché de modelos
  (`/data/.cache`).

## 3. Variables

Pestaña **Variables** → **New Variable** (una por una, o *Raw Editor*):

| Nombre | Valor | Nota |
|---|---|---|
| `COTI_DATA_DIR` | `/data` | Debe coincidir con el *Mount path* del volumen. |
| `ANTHROPIC_API_KEY` | `sk-ant-…` | Sin ella la app corre en modo demo. |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Opcional (es el valor por defecto). |
| `GROQ_API_KEY` | `gsk_…` | Transcripción de la nota de voz. Recomendado. |
| `COTI_STT` | `auto` | Opcional. `auto`, `groq`, `hex`, `whisper` o `none`. |

No agregar `PORT` ni `HOSTNAME`: los resuelve Railway y el contenedor. El código
no tiene variables de límite de gasto; para acotar costos, fijar un tope mensual
en la consola de Anthropic y en la de Groq.

Al guardar, Railway muestra “Apply changes”: confirmar para que redespliegue.

## 4. Dominio

**Settings** → **Networking** → **Generate Domain**. Queda como
`https://coti-production.up.railway.app`. Si pregunta por el puerto, dejar el
que detecta (el mismo que `PORT`).

Comprobar que está sano:

```bash
curl https://<dominio>/api/health
# {"ok":true,"version":"0.1.0","ai":true,"stt":"groq","storage":"ok"}
```

- `ai: false` → falta `ANTHROPIC_API_KEY` (modo demo).
- `stt: "whisper"` → falta `GROQ_API_KEY` (ver abajo).
- `storage: "error"` (HTTP 503) → el volumen no está montado en `/data` o
  `COTI_DATA_DIR` apunta a otra ruta.

Railway usa ese mismo endpoint como healthcheck del despliegue
(`healthcheckPath` en `railway.json`): si responde 503, el despliegue no se
activa y el contenedor anterior sigue sirviendo.

## 5. Panel de Deska

En [`deska-panel/app.js`](../deska-panel/app.js), línea 2, cambiar la constante
al dominio nuevo (sin barra final) y recargar el panel en Deska:

```js
const API = "https://<dominio>";
```

El panel la usa para `POST /api/quotes` y para abrir `/cotizacion/<id>` y
`/nueva`.

## Transcripción de la nota de voz

Con `COTI_STT=auto` el orden es: **Groq** (si hay `GROQ_API_KEY`) → **Hex**
(solo existe en la máquina del autor) → **Whisper local** → aviso “No pude
transcribir la nota de voz”, y la cotización sigue con fotos y nota escrita.

- **En la nube se recomienda Groq** (`whisper-large-v3-turbo`): responde en
  segundos y no gasta memoria ni disco del contenedor.
- La imagen **no trae modelos**. Sin Groq, Whisper descarga el modelo (~80 MB) la
  primera vez que llega una nota de voz y lo guarda en `/data/.cache`; esa
  primera nota es lenta y necesita RAM extra.
- Si Groq falla en `auto`, se intenta Whisper; con `COTI_STT=groq` no se cae a
  nada más.

## Probar la imagen en local

```bash
docker build -t coti .
docker run --rm -p 3206:3000 -e PORT=3000 -v "$(mktemp -d)":/data coti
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
