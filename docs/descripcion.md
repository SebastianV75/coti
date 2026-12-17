# Descripción para la entrega

> Texto de la entrega del Deskathon (12 de diciembre de 2026). Describe aquella versión: ya hay cuentas, el cobro de prueba se quitó y el panel de Deska dejó de funcionar. Lo actual está en el [README](../README.md).

**Coti — cotizaciones que se cobran solas**

Un impermeabilizador o un plomero cotiza de noche, en una libreta o en Excel. Tarda uno o dos días en mandar el precio, se le olvida dar seguimiento y el anticipo lo cobra en efectivo cuando ya está en la obra.

Con Coti manda una foto y una nota de voz, como se lo contaría a su ayudante, y en dos minutos tiene la cotización lista para enviar.

**Qué hace el agente, a la vista y paso por paso:**

1. Escucha la nota de voz.
2. Lee las fotos: grietas, humedad, superficie.
3. Entiende el trabajo y quién es el cliente.
4. Busca cada concepto en la lista de precios del negocio, que cada quien carga o pega desde Excel: sirve para cualquier oficio.
5. Calcula total, IVA y anticipo (50 % o lo que pida el negocio).
6. Arma el PDF.
7. Redacta el WhatsApp con el link de pago.

**La IA interpreta; los precios no los decide ella.** Claude mira las fotos, entiende la nota y escribe el mensaje. Los precios salen de la lista del negocio y las cuentas las hace el código. Lo que no está en la lista, o no se puede medir, queda marcado como pendiente. Si falta el nombre o el teléfono del cliente, Coti lo pregunta antes de enviar.

Antes de mandar, el contratista puede corregir las cantidades, quitar partidas, agregar conceptos de su lista y cambiar los datos del cliente y del trabajo. Si falta una cantidad de un concepto conocido, Coti la pregunta en la cotización; lo que no se sabe queda para la visita. El WhatsApp se abre desde el ticket recién creado o desde la cotización, y el contratista confirma el envío.

El cliente recibe un enlace donde primero puede revisar los conceptos, los importes y lo que queda por confirmar; también puede descargar el PDF o escribir una duda. Después puede apartar el trabajo con el anticipo (pago de prueba en la demo; no se cobra dinero real).

El tablero muestra a quién dar seguimiento hoy y rescata los borradores que llevan más de tres horas sin enviar. El botón principal cambia según el estado: enviar, dar seguimiento o mandar el link del anticipo. Coti también vive dentro de Deska: un panel enseña lo que está por cobrar y permite abrir cada cotización.

Hecho en México para el Deskathon 2026.

- Demo: https://coti-production-a6833b8d.up.railway.app
- Video: https://youtu.be/GceApRGYkM0
- Código: https://github.com/SebastianV75/coti
