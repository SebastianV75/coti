# Despliegue

Coti es un contenedor (Next.js + ffmpeg) y una base Postgres. La imagen no guarda nada en disco:
cualquier hosting que corra contenedores y dé un Postgres sirve, y cambiar de uno a otro es copiar
la base y las variables.

La imagen ya trae todo: [`Dockerfile`](../Dockerfile), migraciones de la base (se aplican solas al
arrancar) y el endpoint `GET /api/health`.

## Ambientes

| Ambiente | Rama | Imagen | Base |
|---|---|---|---|
| Pruebas | `dev` | `ghcr.io/sebastianv75/coti:dev` | propia |
| Producción | `main` | `ghcr.io/sebastianv75/coti:main` | propia |

GitHub Actions construye la imagen en cada push a esas ramas
([`imagen.yml`](../.github/workflows/imagen.yml)). El servidor solo la descarga.

### De una rama a producción

| Momento | Qué se revisa |
|---|---|
| En la rama, antes de integrarla a `dev` | `pnpm typecheck`, `pnpm lint`, `pnpm test` y las E2E de lo que cambió: `E2E_PORT=<libre> pnpm test:e2e e2e/<archivo>.spec.ts` |
| Push a `dev` | [`ci.yml`](../.github/workflows/ci.yml): tipos, lint, unitarias y build. Si falla, no se publica ni se despliega |
| PR de `dev` a `main` | Lo mismo y todas las E2E ([`e2e.yml`](../.github/workflows/e2e.yml)) |
| Push a `main` | Se repiten las dos sobre el commit fusionado. Si una falla, no se publica ni se despliega |

`main` está protegida en GitHub: solo recibe PR, con las dos revisiones en verde, y la regla también vale para el
dueño del repo. El PR se fusiona con «Create a merge commit»: con squash, `dev` y `main` dejarían de compartir historia.

Si dos ramas se integran a `dev` casi al mismo tiempo, la revisión de la primera se cancela; la última incluye a las dos.

## Variables

Obligatorias:

| Nombre | Valor |
|---|---|
| `DATABASE_URL` | `postgres://usuario:clave@servidor:5432/base` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32`. Firma las sesiones: cambiarla cierra la de todos. Distinta en cada ambiente. |
| `COTI_URL_PUBLICA` | La dirección con la que se entra, con `https://`. La usan las cookies de sesión y el link del PDF. |
| `RESEND_API_KEY` o `SMTP_URL` | Correo para los códigos de acceso. Sin una de las dos nadie puede entrar. Ver [Correo](#correo). |
| `ANTHROPIC_API_KEY` | `sk-ant-…`. Sin ella no se puede cotizar. |

Opcionales:

| Nombre | Nota |
|---|---|
| `COTI_CORREO_DE` | Remitente: `Coti <hola@ejemplo.mx>`. Obligatoria con Resend. |
| `COTI_RESPONSABLE`, `COTI_RESPONSABLE_DOMICILIO` y `COTI_RESPONSABLE_CORREO` | Quién aparece en el aviso de privacidad y los términos. Obligatorias antes de abrir Coti a otros: si falta una, las dos páginas salen como borrador. |
| `GROQ_API_KEY` y `COTI_STT=groq` | Transcripción de la nota de voz en la nube. Recomendado: responde en segundos y no gasta memoria del servidor. |
| `ANTHROPIC_MODEL` | Por defecto `claude-haiku-5-5`. `claude-sonnet-5-5` también funciona, pero cuesta unas 20 veces más por token. |
| `COTI_MODO_DEMO=true` | Deja cotizar sin llave de Anthropic, con reglas simples. Solo para pruebas. |
| `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` | Activan los [avisos al celular](#avisos-al-celular). |
| `VAPID_SUBJECT` | Contacto para el servicio push (`mailto:…` o `https://…`). Si falta, se usa `COTI_URL_PUBLICA`. |

Límites de gasto y abuso (el valor es el que se usa si no se definen):

| Variable | Por defecto | Para qué |
|---|---|---|
| `COTI_MAX_AGENT_RUNS_PER_BUSINESS_DAY` | `30` | Cotizaciones con IA por negocio en 24 horas. |
| `COTI_MAX_AGENT_RUNS_PER_BUSINESS_HOUR` | `10` | Cotizaciones con IA por negocio en una hora. |
| `COTI_MAX_AGENT_RUNS_PER_NEW_BUSINESS_DAY` | `10` | Tope en 24 horas de un negocio con menos de 7 días. |
| `COTI_AGENT_NEW_BUSINESS_PCT` | `50` | Porcentaje de los topes por hora y por día de la app que pueden usar, entre todos, los negocios nuevos. |
| `COTI_AGENT_PER_BUSINESS` | `2` | Cotizaciones de un mismo negocio corriendo o en cola a la vez. |
| `COTI_MAX_AGENT_RUNS_PER_HOUR` | `40` | Cotizaciones con IA por hora, sumando a todos. |
| `COTI_MAX_AGENT_RUNS_PER_DAY` | `300` | Lo mismo, por día. |
| `COTI_AGENT_CONCURRENCY` | `2` | Cotizaciones al mismo tiempo; `COTI_AGENT_QUEUE` (4) esperan turno. |
| `COTI_RATE_ACCESS` | `20/600` | Códigos e intentos de entrar por IP: `límite/segundos`. |
| `COTI_RATE_CREATE` | `8/600` | Cotizaciones nuevas por IP. También `COTI_RATE_WRITE` (cambios a datos, `120/600`), `COTI_RATE_READ` y `COTI_RATE_PAGE`. |
| `COTI_TRUST_PROXY` | `true` en producción | Toma la IP del cliente de `X-Real-IP` / `X-Forwarded-For`. |
| `COTI_CABECERA_IP` | vacío | Toma la IP solo de esta cabecera. Detrás de Cloudflare es obligatoria: `cf-connecting-ip`, porque las otras dos las puede escribir el visitante. |
| `COTI_ALLOWED_ORIGINS` | vacío | Orígenes extra, separados por coma, que pueden escribir en la API. |
| `COTI_FRAME_ANCESTORS` | vacío | Sitios que pueden mostrar Coti en un iframe. Se lee al construir la imagen. |

Aparte, fijar un tope mensual en la consola de Anthropic y en la de Groq.

### PostHog

Analítica, grabación de sesiones y errores, **solo en producción**: la imagen `dev` se construye sin llave y no
manda nada.

| Nombre | Dónde | Valor |
|---|---|---|
| `POSTHOG_KEY` | GitHub, variable del repo | Llave (`phc_…`) del proyecto de PostHog. La usa la imagen `main`. |
| `POSTHOG_IA_CONTENIDO` | Coolify, opcional | Apagado si no se define: van modelo, tokens, costo, latencia y errores. Con `1` van además el prompt y la respuesta de la IA, con datos del cliente. Producción no la lleva. |

La llave entra al construir (`NEXT_PUBLIC_POSTHOG_KEY`): después de crear o cambiar la variable en GitHub hay que
volver a correr [`imagen.yml`](../.github/workflows/imagen.yml) sobre `main`. Ponerla en Coolify no sirve.

El navegador habla con `/ingest`, que [`next.config.ts`](../next.config.ts) reenvía a PostHog sin la cookie de
sesión. Las grabaciones ocultan los campos y todo lo marcado con la clase `ph-mask`: una pantalla nueva con datos
de cotizaciones, clientes o del negocio tiene que llevarla. En el panel de PostHog hay que activar
*Session replay* en el proyecto.

### Correo

**Resend** (recomendado; sirve aunque el hosting bloquee SMTP):

1. Verificar un dominio propio en <https://resend.com/domains> con los registros DNS que indica. Sin dominio,
   Resend solo manda correos a la dirección de la propia cuenta.
2. Crear una llave con permiso de envío.
3. `RESEND_API_KEY=re_…` y `COTI_CORREO_DE=Coti <hola@tudominio.mx>`.

**Gmail por SMTP**, para empezar sin dominio donde SMTP esté permitido, como un servidor propio (Google limita
a unos 500 correos por día):

1. Activar la verificación en dos pasos de la cuenta.
2. Crear una contraseña de aplicación en <https://myaccount.google.com/apppasswords>.
3. `SMTP_URL=smtps://cuenta%40gmail.com:contraseñadeaplicación@smtp.gmail.com:465` (la arroba va como `%40` y la contraseña sin espacios).

## Avisos al celular

Cuando un cliente acepta desde su link, Coti le manda al dueño un aviso push. El dueño lo activa en cada equipo,
en **Mi negocio**; en iPhone y iPad primero tiene que agregar Coti a la pantalla de inicio.

1. Generar las llaves una vez por ambiente: `pnpm exec web-push generate-vapid-keys`.
2. Ponerlas en `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` y redesplegar. Se leen al arrancar, no al construir la imagen.
3. Guardarlas junto con `BETTER_AUTH_SECRET`: si se cambian, cada quien tiene que volver a activar los avisos.

Sin las llaves no aparece el botón y todo lo demás funciona igual. El servidor necesita salir por HTTPS a los servicios
push (`fcm.googleapis.com`, `jmt17.google.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`). Si un aviso no
sale, el motivo queda en los logs como `[coti] no se pudo mandar un aviso push: …`.

## Coolify

1. Una base Postgres 18 por ambiente, sin puerto público.
2. Una aplicación por ambiente, de tipo **Docker Image**, con la etiqueta de su rama y las variables de arriba.
   `DATABASE_URL` usa la dirección interna que da Coolify.
3. Healthcheck en `/api/health`.

### Publicar con Cloudflare Tunnel

Producción está en <https://coti.sebasval.dev>. El túnel (`cloudflared`, servicio de systemd) sale del servidor
hacia Cloudflare: no se abren puertos ni se expone la IP. Cloudflare pone el certificado.

1. `cloudflared tunnel login` y `cloudflared tunnel create rem-sebas`.
2. En `/etc/cloudflared/config.yml`, un bloque por proyecto antes del `http_status:404` final:

   ```yaml
   ingress:
     - hostname: coti.sebasval.dev
       service: http://127.0.0.1:3000
     - service: http_status:404
   ```

3. `cloudflared tunnel route dns rem-sebas coti.sebasval.dev` crea el registro DNS, y
   `sudo systemctl restart cloudflared` aplica la configuración.
4. En Coti, `COTI_URL_PUBLICA=https://coti.sebasval.dev` y `COTI_CABECERA_IP=cf-connecting-ip`.

### Despliegue automático

Cada push a `dev` o `main` corre [`imagen.yml`](../.github/workflows/imagen.yml):

1. GitHub corre las revisiones (en `dev`, [`ci.yml`](../.github/workflows/ci.yml); en `main`, además
   [`e2e.yml`](../.github/workflows/e2e.yml)). Si pasan, construye la imagen y la publica en GHCR con la etiqueta de la
   rama.
2. Cuando ya está publicada, GitHub le avisa a Coolify: `POST https://coolify.sebasval.dev/api/v1/deploy`, con un token
   y el uuid de la aplicación de esa rama.
3. Coolify descarga la imagen y reemplaza el contenedor.

El túnel solo deja pasar esa ruta; el panel sigue en la red privada. En `/etc/cloudflared/config.yml`:

```yaml
- hostname: coolify.sebasval.dev
  path: ^/api/v1/deploy$
  service: http://127.0.0.1:8000
```

En GitHub (Settings → Secrets and variables → Actions):

- Secreto `COOLIFY_TOKEN`: token de la API de Coolify con permiso `deploy` nada más.
- Variables `COOLIFY_APP_MAIN` y `COOLIFY_APP_DEV`: uuid de cada aplicación.

Para repetir un despliegue: volver a correr el trabajo «Avisar a Coolify», o Redeploy en el panel.

### Respaldos

`coti-respaldo.timer`, en [`scripts/servidor`](../scripts/servidor), saca cada noche un `pg_dump` de cada base, revisa
que se pueda leer y conserva 14 por ambiente en `/var/backups/coti`.

```bash
sudo install -d /usr/local/lib/coti /etc/coti
sudo install -d -m 2750 -g "$USER" /var/backups/coti
sudo install -m 755 scripts/servidor/respaldo.sh /usr/local/lib/coti/
sudo install -m 644 scripts/servidor/coti-respaldo.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now coti-respaldo.timer
```

Antes de activarla, crear el archivo de configuración con permisos `600`:

```bash
# /etc/coti/respaldo.env
COTI_BASES="pruebas=contenedor-base-pruebas produccion=contenedor-base-produccion"
```

`copiar-respaldos.sh usuario@servidor ~/Respaldos/coti` se corre en otra computadora: trae los archivos por
SSH, los conserva 90 días y avisa si el último tiene más de 3 días.

Para recuperar una base: `docker exec -i <contenedor> pg_restore --no-owner --clean --if-exists -U <usuario> -d <base> < archivo.dump`.

## Mudarse de hosting

```bash
pg_dump --format=custom --no-owner "$BASE_VIEJA" > coti.dump
pg_restore --no-owner --clean --if-exists --dbname "$BASE_NUEVA" coti.dump
```

Después se copian las variables (con el mismo `BETTER_AUTH_SECRET`, para que nadie tenga que volver a
entrar) y se cambia el dominio.

## Comprobar que está sano

```bash
curl https://<dominio>/api/health
# {"ok":true,"version":"0.1.0","ai":true,"aiEstado":"ok","stt":"groq","db":"ok","correo":true}
```

- `db: "error"` (HTTP 503) → la base no responde o no tiene las tablas.
- `correo: false` → falta `RESEND_API_KEY` con `COTI_CORREO_DE`, o `SMTP_URL`: nadie puede entrar.
- `ai: false` → la IA no sirve o no se sabe; `aiEstado` dice por qué:
  - `sin_llave`: falta `ANTHROPIC_API_KEY`.
  - `llave_rechazada`: Anthropic no la acepta (vencida, revocada o mal copiada). Hay que cambiarla y redesplegar.
  - `sin_comprobar`: no hubo respuesta clara de Anthropic; se vuelve a intentar al minuto.

La llave buena se revisa cada 10 minutos. No se revisa si la cuenta tiene saldo: esa falla sale en los logs
como `[coti] Anthropic <código>: …` al generar una cotización.

## Transcripción de la nota de voz

Con `COTI_STT=auto` el orden es: **Groq** (si hay `GROQ_API_KEY`) → **Hex** (solo existe en la máquina del
autor) → **Whisper local** → aviso “No pude transcribir la nota de voz”, y la cotización sigue con fotos y
nota escrita.

La imagen no trae modelos. Sin Groq y con llave de Anthropic, Whisper descarga el suyo (unos 80 MB) al
arrancar y lo guarda en `/data/.cache`: conviene un volumen en `/data` y memoria extra. `COTI_PRELOAD=0` lo
deja para la primera nota de voz. Con `COTI_STT=groq` no se usa nada más.

## Probar la imagen en local

```bash
docker compose up -d        # Postgres en 127.0.0.1:5433
docker build -t coti .
docker run --rm --network host -e PORT=3206 \
  -e DATABASE_URL=postgres://coti:coti@127.0.0.1:5433/coti \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e COTI_URL_PUBLICA=http://localhost:3206 \
  coti
```

## Comprobar que la IP del cliente no se puede falsificar

Este comando no gasta IA (cada petición responde 401). Con la misma IP real, debe aparecer un `429` a partir
de la petición 9 aunque cada una mande otra `X-Real-IP`. Si nunca aparece, el proxy deja pasar la cabecera y
hay que tomar la IP de otra forma (ver `lib/security/client-ip.ts`).

```sh
for i in $(seq 1 10); do curl -s -o /dev/null -w '%{http_code} ' -X POST -H "X-Real-IP: 6.6.6.$i" -F note= https://<dominio>/api/quotes; done
```
