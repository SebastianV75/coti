# Rendimiento

Mediciones hechas el 11 de diciembre de 2026 sobre el build de producción (`next build` + `next start`) en modo demo (sin `ANTHROPIC_API_KEY`), con 300 cotizaciones sembradas. «Antes» y «después» son el código previo y posterior a los cambios de rendimiento.

Son anteriores al rediseño «Ticket» y al cambio de archivos JSON a Postgres, y no se han repetido: el peso de las páginas y el JS inicial de hoy son mayores, y los tiempos de lectura de la base ya no aplican (se quitaron los scripts que los medían).

## Lo que más pesaba

| Medición | Antes | Después | Cómo se reproduce |
|---|---|---|---|
| Subida de 1 foto de 5,3 MB por 4G lento (1,6 Mb/s bajada, 750 Kb/s subida, 150 ms) | 58,8 s (foto original) | 3,4 s (foto reducida, 257 KB) | `BASE_URL=http://localhost:3204 PERF_TOOLS=<dir> node scripts/perf/compress-bench.mjs foto.jpg` |
| Peso de cada foto que sale del celular | 334 KB (1600 px, JPEG 0,85) | 257 KB (1568 px, JPEG 0,8) | el mismo script |
| Petición a Anthropic con 1 foto de 5,3 MB | 7,1 MB en base64: pasa el tope de 5 MB y la foto **se descartaba sin analizarse** | 0,34 MB | `lib/ai.ts` (`MAX_IMAGE_BASE64`) |
| Lectura de la base con 300 cotizaciones (`listQuotes` / `getQuote`) | 1,41 / 1,39 ms por llamada | 0,03 / 0,02 ms | ya no aplica |
| `GET /api/quotes` (mediana, 300 cotizaciones) | 6,0 ms | 4,6 ms | `node scripts/perf/server-times.mjs http://localhost:3204 foto.jpg` |
| `GET /api/quotes/[id]/pdf` repetido por el mismo cliente | 5,1–6,0 ms y 3 KB cada vez | `304` sin cuerpo y sin armar el PDF | mismo script, con `If-None-Match` |
| Salida de Claude por cotización | repite la transcripción completa en su respuesta | ya no la repite (menos tokens de salida) | `tests/unit/ai.test.ts` |
| Primera nota de voz si no hay Hex | descarga y carga de Whisper dentro de la petición: 33 s la primera vez (descarga), 0,55 s con el modelo en disco | se hace al arrancar, en segundo plano | `lib/transcribe.ts` (`warmUpTranscription`), `instrumentation.ts` |

El primer renglón es el que importa: la foto original no cabía ni en el tope de Anthropic. La app ya reducía las fotos en `NewQuoteClient`; el módulo nuevo `lib/client/compress-image.ts` lo hace sin perder todo el lote si un archivo falla, respeta la orientación EXIF (comprobado con una foto con orientación 6), no recomprime lo que ya es pequeño y procesa de dos en dos para no agotar la memoria.

## Lo que ya estaba bien

Lighthouse móvil (throttling por defecto) antes y después de los cambios; las páginas no cambiaron, así que las diferencias son ruido (el TBT salta entre 10 y 83 ms de una corrida a otra).

| Página | Perf | LCP (s) | TBT (ms) | CLS | Peso (KB) | JS inicial (KB) |
|---|---|---|---|---|---|---|
| `/` | 98 | 2,0 | 14–15 | 0 | 352 | 105 |
| `/nueva` | 100 | 0,8 | 12–15 | 0 | 130 | 110 |
| `/cotizacion/[id]` | 100 | 0,7 | 11–83 | 0 | 141 | 108 |
| `/pagar/[id]` | 100 | 0,6 | 11–83 | 0 | 118 | 104 |
| `/precios` | 100 | 0,8 | 10–83 | 0 | 129 | 105 |

Reproducir: `scripts/perf/serve.sh 3204 <carpeta-datos>` y, en otra terminal, `node scripts/perf/lighthouse.mjs http://localhost:3204 perf-0` (necesita Chromium; `pnpm dlx` descarga Lighthouse).

- Ni transformers, ni onnxruntime ni pdf-lib llegan al navegador. En el build actual (`pnpm build`) el JS compartido es de 103 kB y la carga inicial por ruta llega como máximo a 175 kB. Los paquetes nativos quedan en `serverExternalPackages`.
- Las fuentes (Geist y Geist Mono, subconjunto latino, unos 52 KB) van en el repo y se sirven desde la propia app con `font-display: swap`.
- Los estáticos de `/_next/static` ya salen con `Cache-Control: public, max-age=31536000, immutable`.

## Lo que se mide y no es mejorable desde aquí

- `POST /api/quotes` en demo tarda 675 ms, de los cuales 650 son la espera simulada del modo demo; el trabajo real (leer el formulario, armar el PDF, guardar) son unos 25 ms. El tiempo con Claude no se midió porque no se usó llave.
- En el agente real la transcripción tiene que terminar antes de llamar a Claude (el texto va dentro de la misma petición), así que no hay trabajo independiente que paralelizar sin cambiar el resultado.
- `GET /` tarda unos 115 ms y pesa 1 MB de HTML (225 KB comprimido) con 300 cotizaciones, unos 3,4 KB por cotización. Con pocas es insignificante; la mejora (listar solo las más recientes) requiere cambiar `app/(tablero)/page.tsx`.
