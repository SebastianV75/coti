# Diseño de Coti

Reglas para construir o cambiar cualquier pantalla. Los valores viven en [`app/globals.css`](app/globals.css) y se ven funcionando en `/sistema`. Si este archivo y el CSS no coinciden, manda el CSS y se corrige este archivo.

## Marca: Ticket

La cotización es un comprobante: papel hueso, tinta negra, un solo azul eléctrico, cifras grandes y líneas de corte punteadas.

Quien la usa cotiza con el celular en la mano, a pleno sol y a veces con guantes. Por eso:

- **Un paso por pantalla.** Un solo botón azul por vista: lo que sigue. Lo demás es `outline` o `ghost`.
- **Táctil.** Botones y campos de 48 px; áreas táctiles de 44 px como mínimo (`hit-44` en controles compactos).
- **Contraste AA.** Texto a 4.5:1, bordes de control y foco a 3:1.
- **Español llano.** "Mándasela por WhatsApp", no "Compartir recurso". Los errores dicen qué hacer.
- **Poco texto.** Una línea de ayuda como máximo por tarjeta o campo, y solo si evita un error, explica un estado o es legal. Lo que se usa poco (pegar una lista, la transcripción, el mensaje de WhatsApp) va cerrado en un `Collapsible`.
- **Lo frecuente primero.** Si una pantalla ya tiene su lista, el formulario para agregar va cerrado (abierto solo con la lista vacía). Una lista que no cabe en una pantalla del celular lleva buscador.
- **Mala señal es lo normal.** Sin conexión, `SinConexion` lo avisa bajo la barra y lo escrito no se pierde.

Solo hay modo claro.

## Navegación de app

Con sesión, Coti se usa como una app, no como una página. Cada pantalla es de un tipo:

| Tipo | Pantallas | Celular | Escritorio (desde `xl`) |
|---|---|---|---|
| Sección | Cotizaciones (`/`), Mis precios, Mi negocio, Ayuda | Arriba solo el logo; abajo la barra de secciones y el botón flotante "Nueva" | Barra lateral fija con la sección marcada; el nombre de la sección arriba del contenido |
| Detalle o captura | Una cotización, Nueva cotización | Arriba "‹ Cotizaciones" en lugar del logo y sin barra de abajo: la pantalla es solo de esa tarea | La misma barra lateral. Una cotización lleva "Todas las cotizaciones" sobre el título; en `/nueva` queda marcado el botón "Nueva cotización" |

- Entre `sm` y `xl` (tableta, ventanas medianas) las secciones van como pestañas en la barra de arriba, con "Nueva cotización" y la cuenta.
- `TopBar` arma todas las barras: `active` marca la sección, `volver` convierte la pantalla en detalle y `titulo` pone el nombre junto al logo cuando la pantalla no lo muestra en grande (el tablero).
- **Título = nombre de la sección.** El `h1` de una sección dice dónde estás ("Mis precios") y la línea de abajo, para qué sirve. Las pantallas de una tarea pueden decir la tarea ("Cuéntale el trabajo a Coti.").
- **Botón flotante.** "Nueva" va abajo a la derecha, sobre la barra. Es azul cuando es lo que sigue y en tinta (`inverse`) con `cta="quiet"`, para no tener dos azules. Se esconde solo si la pantalla tiene barra de guardar.
- **Lo que va pegado abajo** se sube `--barra-app` (el alto de la barra de secciones más el área segura): la barra de guardar (`max-sm:bottom-(--barra-app)`), los avisos y el relleno final de la página. En pantallas sin barra de secciones vale 0.
- **Áreas seguras.** La barra de arriba suma `env(safe-area-inset-top)` y la de abajo `env(safe-area-inset-bottom)`.

### Escritorio

Empieza en `xl` (1280 px) y no en `lg`: ahí, con la barra ancha, quedan 976 px de contenido, los mismos que las columnas `lg:` de cada pantalla tienen a 1024 px sin barra.

- **Barra lateral** (`BarraLateral`, dentro de `TopBar`): logo, "Nueva cotización", secciones con ícono y, al pie, la cuenta (lleva a Mi negocio, donde está cerrar sesión). Es del mismo papel que la página y la separa la línea de corte. La sección activa es una ficha blanca (`bg-card shadow-sm`) con el ícono azul; al pasar el puntero, `bg-muted`.
- **Ancha o angosta.** El botón junto al logo o la tecla `[` la contraen de 240 a 64 px, solo íconos con su nombre en un `Tooltip`. Empieza ancha y cada equipo recuerda la última elección (`localStorage`, `coti:barra-lateral`). El estado vive en `<html data-sidebar="rail">`, puesto antes de pintar por el script de `app/layout.tsx`: no hay salto al cargar. Escribiendo en un campo, `[` es texto.
- **`--barra-lateral`** es su ancho y el espacio que el `body` le deja. Lo que se esconde al contraerla lleva `data-etiqueta`; los íconos no cambian de lugar.
- **Contenido.** Hasta 1120 px (760 en formularios), centrado en el espacio que deja la barra, con 32 px a los lados y arriba (24 arriba si empieza con "volver"). Separaciones en múltiplos de 8.
- **Densidad.** En la barra los controles se ven de 40 px y se tocan en 44 (`hit-44`, con 4 px entre secciones para que no se encimen); en el contenido siguen los 48 px de siempre.
- **Movimiento.** Ancho de la barra y del contenido, 200 ms; nombres, 150 ms de opacidad; la ficha de la sección se desliza a la nueva en 220 ms; cada pantalla entra en 180 ms subiendo 6 px. Todo con `ease-out` y sin JS en el scroll. Con movimiento reducido el ancho cambia de golpe y no se desliza nada.

## Tokens

Los componentes usan roles (`bg-card`, `text-muted-foreground`), nunca primitivos (`--cobalt-500`), colores de Tailwind ni valores hex.

| Rol | Uso |
|---|---|
| `background` / `card` / `muted` | Página / tarjeta / zona hundida |
| `foreground` / `muted-foreground` | Texto / texto secundario |
| `primary` | Siguiente paso. Como texto: `primary-text` |
| `inverse` | Tinta sólida |
| `highlight` | Amarillo de obra, solo en "Qué sigue" (`mark-highlight`) |
| `success`, `warning`, `info`, `destructive` | Estados; cada uno con su `-soft` |
| `border` / `input` / `cut` | Línea decorativa / borde de control / guiones del ticket |
| `console-*` | Consola oscura de `/nueva` |

Los estados de cotización toman su tono de `STATUS_TONE` en [`StatusBadge`](components/StatusBadge.tsx) y siempre llevan su nombre.

**Tipografía.** Geist para leer, títulos y montos; Geist Mono para folios, medidas y etiquetas. Nada por debajo de 13 px.

- Pantallas: `type-display`, `type-title-lg`, `type-title`, `type-heading`, `type-body-lg`, `type-body`, `type-body-sm`, `type-caption`, `type-micro`, `type-label`, `type-eyebrow`, `type-code`.
- Montos: `type-amount-xl`, `type-amount`. Cualquier cifra que se compara lleva `tnum`.
- `text-xs` (13 px), `text-sm` (14), `text-base` (16) y `text-lg` (17) son para los componentes de `ui/`.

**Radios.** `sm` 4 px sellos · `md` 6 tickets y miniaturas · `lg` 6 botones chicos · `xl` 8 botones, campos y avisos · `2xl` 10 tarjetas y diálogos · `3xl` 12 consola.

**Elevación.** `shadow-md` tarjeta, `shadow-lg` tarjeta destacada, `shadow-xl` diálogos y avisos. `key` da relieve a los botones e `inset-shadow-well` hunde campos y filtros.

**Movimiento.** `ease-out` para entrar y responder, `ease-in-out` para mover en pantalla, nunca `ease-in`. Presionar 150–160 ms, menús y avisos 200 ms. Todo respeta `prefers-reduced-motion`. En la portada, el movimiento con el scroll usa `scroll-rise`, `scroll-tilt`, `scroll-drift`, `scroll-ticker` y `scroll-stamp` (escalonar con `--retraso`): solo mueve, gira o escala, nunca cambia la opacidad, y queda quieto sin `animation-timeline` o con movimiento reducido. Fuera de la portada no se usa.

**Motivos del ticket.** `edge-perforated`, `edge-torn`, `ticket-cut`, `bg-ruler` y `sello` son para la cotización y sus comprobantes, no para decorar cualquier tarjeta. Lo mismo `type-eyebrow` (mono en mayúsculas): rotula el ticket; fuera de él, encabezados de pantalla, paneles y la consola, la etiqueta es `type-label` en minúsculas. `type-hero` (tamaño según su `@container`) y la cuadrícula `bg-libreta` son solo del hero de la portada.

**Hero de la portada.** Primero de qué trata, luego cómo: el `h1` dice "Cotizaciones en un dos por tres." y la suma "Foto + nota de voz = cotización." va debajo como texto (`type-title-lg`, `type-display` desde `sm`). `type-hero` está calculado para que el título quepa en dos renglones desde 360 px; "dos por tres." no se parte. A 390 × 844 el primer pantallazo llega hasta los checks. El bloque va en tres grupos (qué es, qué te da, qué haces) con poco aire dentro de cada uno y más entre ellos. "Cotización" se dice una vez por renglón: el subtítulo la retoma con "Mándala".

## Componentes

| Carpeta | Qué va |
|---|---|
| `components/ui/` | Básicos de shadcn (estilo `radix-maia`) adaptados a Coti. No conocen el negocio |
| `components/` | Piezas propias que usan varias pantallas |
| `components/<tema>/` | Piezas de una sola función: `nueva`, `editar`, `precios`, `negocio`, `bienvenida`, `portada` |

Antes de crear algo, revisa si ya existe:

| Necesitas | Usa |
|---|---|
| Ancho y márgenes de página | `Contenedor` |
| Encabezado de pantalla | `PageHeader` |
| Barras de la app | `TopBar` con sesión (lateral en escritorio; arriba y, en celular, la barra de secciones; ver "Navegación de app"), `Cabecera` sin sesión |
| Pie de página | `PieDePagina`: con sesión es una franja con ayuda y lo legal (las pantallas ya están en la navegación); `portada` lo pone en tinta con la marca grande y el crédito de la foto del ejemplo |
| Enlace interno | `Enlace`, que marca la espera |
| Acción | `Button`; si cambia de texto al guardar, `ButtonFaces`. Las de consulta de una cotización (PDF, vista del cliente, reenviar) van en una fila de atajos, no apiladas |
| Guardar un formulario largo en celular | Barra pegada abajo (`max-sm:sticky max-sm:bottom-0`, o `max-sm:bottom-(--barra-app)` si la pantalla tiene barra de secciones, como `/negocio`), como en `/nueva`, `/negocio`, `/bienvenida` y el editor de la cotización. Con `data-slot="barra-fija"` el foco de un campo con error no queda tapado por ella. Dentro de una `Card`, la tarjeta lleva `overflow-clip`: con `overflow-hidden` la barra no se pega |
| Campo | `Field` + `FieldLabel` + `Input`, `Textarea` o `NativeSelect` |
| Error de un campo | `FieldError`, con `aria-invalid` en el campo |
| Detalle escondido | `Collapsible`, no `<details>` |
| Nombre de un ícono sin texto, en escritorio | `Tooltip`, además de su nombre accesible |
| Confirmar algo que no se deshace | `AlertDialog`, no `window.confirm` |
| Aviso dentro de la página / flotante | `Alert` / `toast` |
| Lista vacía | `Empty` |
| Buscar en una lista larga | `Input type="search"` con `SearchIcon`, sin acentos ni mayúsculas (`lib/buscar.ts`), y un "Borrar la búsqueda" cuando no hay resultados |
| Texto por temas que se consulta de vez en cuando | `TemasPlegables` (Ayuda); `Temas` con índice para lo legal |
| Espera | `Skeleton` con la forma del contenido; `Spinner` dentro del botón |
| Estado, folio | `StatusBadge`, `Folio` |
| Lista que agrega o quita filas | `ListaViva` |
| Tomar o subir fotos | `ZonaFotos` |

### Agregar uno de shadcn

1. `pnpm dlx shadcn@latest add <nombre>`. No sobrescribas los que ya existen: tienen cambios de Coti.
2. Importa `cn` de `@/lib/utils` (lo revisa ESLint).
3. Ajusta alto táctil, radios y foco. Un campo nuevo usa `controlClass` de `components/ui/control.ts`.
4. Agrégalo a `/sistema` con sus estados.

## Evitar

- Dos botones azules en la misma vista.
- Color como única señal de un estado.
- `<button>`, `<input>` o `<select>` nativos con estilos propios si hay un componente que sirve.
- Tamaños sueltos como `text-[15px]`. Excepciones actuales: los 15 px de `Button`, `Card` y los avisos, el sello grande de `/pagar` y el código de acceso.
- Degradados, brillos y sombras grises.

## Antes de terminar

`pnpm lint`, `pnpm typecheck` y `pnpm test`. Si cambió la interfaz, también `pnpm test:e2e`, que incluye accesibilidad en escritorio y celular.
