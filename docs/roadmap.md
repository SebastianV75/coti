# Hoja de ruta

Lo que sigue después del Deskathon. Sale de recorrer Coti como lo haría un contratista en la obra, desde el celular, y de ver qué le falta para que cotizar, mandar y cobrar funcione con negocios y dinero reales.

El tamaño es aproximado: **S** es un cambio chico, **M** toca varias pantallas, **L** es una función nueva.

## Hecho

- **Base de datos y cuentas** (diciembre de 2026). Postgres en lugar de archivos JSON; registro e inicio de sesión con un código por correo; cada negocio con sus cotizaciones, sus precios y sus datos; costos, ganancia y cambios de estado solo para el dueño; límite de uso por negocio. El cliente sigue entrando por su link, sin cuenta.
- **Primeros pasos.** Tres pasos al crear la cuenta (datos, condiciones y precios por oficio), guía en el tablero hasta mandar la primera cotización y página de Ayuda.
- **El cliente acepta desde su link** y ve a dónde depositar el anticipo. El dueño confirma que llegó.

## Prioridades

| # | Qué | Tamaño | Por qué va primero |
|---|---|---|---|
| 1 | Dominio propio | S | Hoy se entra por una dirección privada. Sin dominio no hay clientes reales ni correo con remitente propio. |
| 2 | [Cobros reales con Mercado Pago o Stripe](#2-cobros-reales-con-mercado-pago-o-stripe--l) | L | Hoy el anticipo es por transferencia y el dueño lo marca a mano. |
| 3 | [Anticipo configurable](#3-anticipo-configurable--sm) | S–M | Hoy el anticipo es siempre el 50 % del total. |

Antes de cobrar dinero real: aviso de privacidad, términos y un servidor que no dependa de una casa.

Después siguen, sin un orden fijo, las mejoras al flujo.

## 1. Pendientes de las cuentas · S–M

- **Entrar con WhatsApp.** El código por WhatsApp necesita la API oficial y una plantilla aprobada; por ahora solo hay correo.
- **Condiciones congeladas.** La garantía, las condiciones de pago y la vigencia se leen de Mi negocio al abrir la cotización: cambiarlas también cambia las que ya se aceptaron. Hay que guardar una copia en cada cotización.
- **Borrar la cuenta** y descargar los datos desde la app.
- **Varias personas en un negocio**, por ejemplo un ayudante que cotiza sin ver costos.

## 2. Cobros reales con Mercado Pago o Stripe · L

Hoy el cliente ve la CLABE del negocio, deposita por su cuenta y el dueño marca el anticipo como recibido.

- **Procesador real.** Mercado Pago como primera opción, porque en México acepta tarjeta, OXXO y transferencia SPEI; Stripe como alternativa. Va en la misma página del cliente, junto a la transferencia.
- **El dinero llega al contratista.** Cada negocio conecta su propia cuenta (Mercado Pago o Stripe Connect) y el anticipo se deposita ahí, no en una cuenta de Coti.
- **Estado confirmado por el procesador.** La cotización pasa a "Anticipo pagado" cuando llega la notificación (webhook) del procesador, no cuando alguien lo marca. Con eso también se registran pagos pendientes de OXXO o SPEI, rechazos y reembolsos.
- **Comprobante.** El cliente recibe su comprobante y el contratista ve el pago en el tablero.
- **Después:** factura CFDI del anticipo y del saldo.

## 3. Anticipo configurable · S–M

Hoy el anticipo es siempre el 50 % del total (`ANTICIPO` en `lib/pricing.ts`). Muchos oficios piden 30 % o 60 %, o justo lo que cuestan los materiales.

- **Por negocio:** un porcentaje por defecto en Mi negocio (30, 50, 60 % o el que quiera).
- **Por cotización:** cambiarlo antes de mandarla, en porcentaje, en monto fijo o "lo de materiales", que sale de los costos de Mis precios.
- **Mismo número en todos lados:** el ticket, la cotización, el PDF, el mensaje de WhatsApp y la página de pago usan el anticipo guardado en la cotización, no uno calculado aparte.

## 4. El cliente participa en el flujo · M–L

El cliente ya acepta desde su link. Falta:

- Estado **"Vista"**: saber si el cliente abrió el link y cuántas veces.
- **Avisos** al contratista cuando el cliente abre, acepta o paga. Hoy solo se ve al abrir Coti.
- Con eso, un seguimiento más útil: "La abrió 3 veces, llámale".

## 5. Ajustes de precio en la obra · M

En México se negocia en la obra. Hoy en una cotización se cambian cantidades y se quitan o agregan conceptos de Mis precios, pero no el precio de una partida.

- Cambiar el precio unitario de una partida.
- Descuento o total redondeado ("déjalo en $15,000").
- Concepto libre, con la opción de guardarlo en Mis precios.

## 6. Primer uso sin capturar · M–L

- **Importar precios desde una foto** de su lista o de una cotización vieja, con Claude leyendo la imagen, o dictarlos por voz.
- Buscador en Mis precios.
- **Aprender de las correcciones**: "Siempre subes este concepto a $240, ¿actualizo tu precio?".

## 7. Sin señal y sin perder nada · M

Hoy, si la pestaña se recarga o el teléfono cierra el navegador al abrir la cámara, se pierden las fotos y el audio.

- Guardar el borrador (fotos, audio y nota) en el teléfono con IndexedDB.
- Cola de envío que manda la cotización cuando vuelve la señal.

## 8. Después del anticipo · M–L

Hoy el flujo termina cuando el dueño marca el anticipo.

- Fecha de inicio del trabajo.
- Recordatorio del saldo.
- Cierre con fotos del trabajo terminado y cobro del resto.

## 9. Clientes y trabajos que se repiten · M

- Autocompletar clientes de cotizaciones anteriores.
- Elegir de los contactos del teléfono (Contact Picker en Android).
- "Duplicar cotización".

## 10. Coti como contacto de WhatsApp · L

El contratista le manda la foto y el audio a un número de WhatsApp y recibe la cotización lista para reenviar. No hay app que abrir.

## Código

- Partir `components/NewQuoteClient.tsx` en componentes y hooks: carga de fotos, grabación, ejemplo, envío, avance y resultado.
