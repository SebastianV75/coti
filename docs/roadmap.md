# Hoja de ruta

Lo que sigue después del Deskathon. Sale de recorrer Coti como lo haría un contratista en la obra, desde el celular, y de ver qué le falta para que cotizar, mandar y cobrar se sienta natural.

El tamaño es aproximado: **S** es un cambio chico, **M** toca varias pantallas, **L** es una función nueva.

## 0. Base de datos y cuentas · L · va primero

Coti ya tiene backend: las rutas de Next.js que corren en Railway reciben la foto y la nota de voz, llaman a la IA, calculan precios, arman el PDF y guardan las cotizaciones. Lo que no tiene es base de datos ni usuarios. Todo vive en tres archivos JSON en el volumen (`quotes.json`, `catalog.json` y `negocio.json`) y la demo es un solo negocio público, sin inicio de sesión.

- **Base de datos.** Postgres en el mismo proyecto de Railway en lugar de los archivos JSON. El acceso ya está concentrado en `lib/db.ts`, `lib/catalog-store.ts` y `lib/business-store.ts`, así que el cambio se queda en esos módulos.
- **Cuentas.** Registro e inicio de sesión del contratista, por ejemplo con un código por correo o WhatsApp. Cada negocio con sus cotizaciones, sus precios y sus datos.
- **Lo que se cierra con eso.** Solo el dueño ve costos y ganancia y cambia el estado de una cotización; hoy cualquiera con el link puede. Los límites de uso pasan a ser por cuenta, además de por IP.
- **El cliente sigue sin cuenta.** Entra por el link de la cotización, como hoy.
- **Migración.** Los cuatro ejemplos de la demo pasan a un negocio de demostración.

## 1. El cliente participa en el flujo · M–L

Hoy el contratista marca a mano que el cliente aceptó.

- Botón **"Acepto"** en la página del cliente, que marca la cotización como aceptada sin que el contratista haga nada.
- Estado **"Vista"**: saber si el cliente abrió el link y cuántas veces.
- **Avisos** al contratista cuando el cliente abre, acepta o paga. Hoy el único aviso es el del panel de Deska cuando alguien paga el anticipo.
- Con eso, un seguimiento más útil: "La abrió 3 veces, llámale".

## 2. Ajustes de precio en la obra · M

En México se negocia en la obra. Hoy en una cotización se cambian cantidades y se quitan o agregan conceptos de Mis precios, pero no el precio de una partida.

- Cambiar el precio unitario de una partida.
- Descuento o total redondeado ("déjalo en $15,000").
- Concepto libre, con la opción de guardarlo en Mis precios.

## 3. Primer uso sin capturar · M–L

- **"¿Qué oficio tienes?"** carga una lista base de precios de ese oficio.
- **Importar precios desde una foto** de su lista o de una cotización vieja, con Claude leyendo la imagen, o dictarlos por voz.
- Buscador en Mis precios.
- **Aprender de las correcciones**: "Siempre subes este concepto a $240, ¿actualizo tu precio?".

## 4. Sin señal y sin perder nada · M

Hoy, si la pestaña se recarga o el teléfono cierra el navegador al abrir la cámara, se pierden las fotos y el audio.

- Guardar el borrador (fotos, audio y nota) en el teléfono con IndexedDB.
- Cola de envío que manda la cotización cuando vuelve la señal.

## 5. Después del anticipo · M–L

Hoy el flujo termina cuando el cliente paga el anticipo.

- Fecha de inicio del trabajo.
- Recordatorio del saldo.
- Cierre con fotos del trabajo terminado y cobro del resto.

## 6. Clientes y trabajos que se repiten · M

- Autocompletar clientes de cotizaciones anteriores.
- Elegir de los contactos del teléfono (Contact Picker en Android).
- "Duplicar cotización".

## 7. Anticipo configurable · S–M

Hoy el anticipo es 50 %. Muchos oficios piden 30 %, 60 % o el monto de los materiales.

## 8. Coti como contacto de WhatsApp · L

El contratista le manda la foto y el audio a un número de WhatsApp y recibe la cotización lista para reenviar. No hay app que abrir.

## Código

- Partir `components/NewQuoteClient.tsx` en componentes y hooks: carga de fotos, grabación, ejemplo, envío, avance y resultado.
- La base de datos y las cuentas están en la sección 0.
