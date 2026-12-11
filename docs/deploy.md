# Despliegue en la nube (Railway)

Coti corre como un solo contenedor (Next.js + ffmpeg) con un volumen para las
cotizaciones. El repo ya trae todo lo necesario: [`Dockerfile`](../Dockerfile),
[`railway.json`](../railway.json) y el healthcheck `GET /api/health`.

## Pasos en Railway

1. **Crear el proyecto.** En railway.com: *New Project* → *Deploy from GitHub
   repo* → `SebastianV75/coti`. Railway detecta `railway.json` y construye con el
   `Dockerfile`; no hay que elegir comando de build ni de inicio.
2. **Agregar el volumen.** En el servicio: *Settings* → *Volumes* (o clic
   derecho en el lienzo → *Volume*) y montarlo en `/data`. Ahí viven
   `quotes.json` y, si se usa Whisper local, el caché de modelos.
3. **Variables** (pestaña *Variables* del servicio):

   | Variable | Valor | Para qué |
   |---|---|---|
   | `ANTHROPIC_API_KEY` | `sk-ant-…` | Leer fotos y redactar. Sin ella la app corre en modo demo. |
   | `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Opcional; es el valor por defecto. |
   | `GROQ_API_KEY` | `gsk_…` | Transcripción en la nube (recomendado). |
   | `COTI_DATA_DIR` | `/data` | Carpeta de datos; debe coincidir con el volumen. |
   | `COTI_STT` | `auto` | Opcional: `auto`, `groq`, `hex`, `whisper` o `none`. |

   `PORT` lo inyecta Railway y la imagen escucha en él. El código no tiene
   variables de límite de gasto; para acotar costos, fija un límite mensual en
   la consola de Anthropic y en la de Groq.
4. **Dominio.** *Settings* → *Networking* → *Generate Domain*. Queda algo como
   `https://coti-production.up.railway.app`. Probar:
   `curl https://<dominio>/api/health` debe devolver `200` con
   `{"ok":true,…,"storage":"ok"}`.
5. **Apuntar el panel de Deska.** En
   [`deska-panel/app.js`](../deska-panel/app.js), cambiar la constante de la
   línea 2:

   ```js
   const API = "https://<dominio>";
   ```

   y volver a cargar el panel en Deska. (El panel usa esa constante para
   `POST /api/quotes` y para abrir las páginas de cotización.)

## Transcripción de la nota de voz

Orden con `COTI_STT=auto`: **Groq** (si existe `GROQ_API_KEY`) → **Hex**
(solo existe en la máquina del autor) → **Whisper local** → aviso “No pude
transcribir la nota de voz” y la cotización sigue con las fotos y la nota
escrita.

- **En la nube se recomienda Groq** (`whisper-large-v3-turbo`): responde en
  segundos y no usa memoria ni disco del contenedor.
- La imagen **no trae modelos de Whisper**. Sin Groq, Whisper descarga el modelo
  (~80 MB) la primera vez que alguien manda una nota de voz y lo guarda en
  `/data/.cache` (dentro del volumen), así que esa primera nota es lenta y
  necesita RAM extra. Si hay llave de Groq y falla, en modo `auto` cae a Whisper;
  con `COTI_STT=groq` no cae a nada.
- `GET /api/health` informa el proveedor activo en el campo `stt`.

## Probar la imagen en local

```bash
docker build -t coti .
docker run --rm -p 3206:3000 -e PORT=3000 -v "$(mktemp -d)":/data coti
curl localhost:3206/api/health
```

La imagen arranca como root solo para ajustar el dueño de `/data` (los
volúmenes nuevos se montan como root) y enseguida baja al usuario `node`.

## Si se usa Vercel

No se recomienda para esta app tal como está. Lo que no funciona allí:

- **Disco efímero.** `lib/db.ts` guarda en un JSON dentro de `COTI_DATA_DIR`; en
  Vercel el sistema de archivos es de solo lectura o se pierde entre
  invocaciones, así que las cotizaciones desaparecen.
- **Límite de 4.5 MB por petición** en las funciones. Una cotización con 6 fotos
  y audio puede llegar a decenas de MB (la app acepta hasta 60 MB).
- **Sin ffmpeg ni Hex.** Whisper local necesita ffmpeg y el binario de
  onnxruntime; en Vercel solo quedaría Groq.

Qué haría falta (no está implementado): cambiar `lib/db.ts` a un almacén externo
como **Upstash Redis**, comprimir las fotos en el navegador antes de enviarlas
(o subirlas directo a un almacenamiento de objetos) y usar Groq como único
proveedor de transcripción.
