# Material para grabar el video

Acompaña al [guion](video-script.md). Las pantallas cambian con el rediseño: graba cuando esté publicado.

## 1. Nota de voz

Dila con calma, sin mencionar el teléfono, para que Coti lo pregunte:

> Es para doña Rosa Jiménez, en Jardines del Sur. La azotea tiene 62 metros cuadrados, hay dos grietas como de tres metros cada una y se filtra por la bajada. Quiere acrílico blanco para el viernes.

Teléfono para escribir en la tarjeta: `33 1234 5678`

## 2. Foto

Una azotea con grietas visibles y, si se puede, la bajada de agua. De día, en horizontal, sin personas, placas ni números de casa.

Si no consigues una, usa `public/ejemplo/azotea.jpg` y pon el crédito en pantalla: “Foto: Adriano Agulló, CC BY 2.0”.

## 3. Renglones para pegar en Mis precios

Cópialos a una hoja de cálculo y desde ahí a Coti. Son de otro oficio para no alterar la cotización de la azotea.

```
Concepto	Unidad	Precio	Categoría	Costo
Instalación de minisplit de 1 tonelada	servicio	2800	Climas	1700
Mantenimiento de minisplit	servicio	650	Climas	250
Carga de gas refrigerante	servicio	1100	Climas	500
```

## 4. Voz en off

153 palabras en total.

1. Un impermeabilizador, un plomero o un instalador tarda dos días en mandar una cotización, y casi nunca cobra el anticipo. Coti lo hace en dos minutos.
2. Coti cotiza con mis precios. Los pego de mi Excel y listo; sirve para cualquier oficio.
3. Le mando una foto y una nota de voz, como se lo diría a mi ayudante.
4. Coti escucha la nota, lee la foto, entiende el trabajo y busca en mis precios. No inventa cifras.
5. Si me faltó un dato, Coti me lo pregunta antes de mandarla. Y me dice cuánto voy a ganar; eso no lo ve el cliente.
6. Se lo mando por WhatsApp con el link de pago.
7. El cliente paga el anticipo desde su celular y a mí me aparece cobrado, con el seguimiento.
8. Y todo esto vive dentro de Deska: el panel me muestra lo que está por cobrar sin salir de mi espacio.
9. Coti. Hecho en Guadalajara.

## 5. Lista antes de cada toma

- [ ] La tarjeta de ganancia muestra una cifra. Los conceptos de ejemplo no traen costo, así que hay que capturarlo antes (ver abajo).
- [ ] Borrados los renglones de Climas de la toma anterior.
- [ ] Menos de 8 cotizaciones creadas en los últimos 10 minutos (es el límite por conexión).
- [ ] Micrófono probado y permiso concedido en el navegador.
- [ ] No molestar activado, sin marcadores ni otras pestañas.

### Costos para la tarjeta de ganancia

En la demo pública los conceptos de ejemplo no se pueden editar. Para grabar, en Railway pon `COTI_PROTECT_SEEDS=false`, captura estos costos en Mis precios, graba y quita la variable. Mientras esté en `false`, cualquiera puede cambiar o borrar la lista.

| Concepto | Precio | Costo |
|---|---|---|
| Limpieza y preparación de superficie | $35 | $15 |
| Impermeabilizante acrílico 5 años (3 capas) | $210 | $120 |
| Sellado de grietas y fisuras | $180 | $70 |
| Refuerzo en zona de tinaco o bajada | $1,450 | $700 |

Los costos son inventados para la demostración.
