// Servidor de correo mínimo para la suite: recibe por SMTP lo que manda la app y lo
// enseña por HTTP (GET /ultimo?para=correo). No reenvía nada.
import http from "node:http";
import net from "node:net";

const [smtp, web] = process.argv.slice(2).map(Number);
/** @type {{ para: string; asunto: string }[]} */
const correos = [];

net
  .createServer((socket) => {
    let pendiente = "";
    let datos = null;
    let para = "";
    const di = (linea) => socket.write(`${linea}\r\n`);
    di("220 coti-e2e");
    socket.on("error", () => {});
    socket.on("data", (trozo) => {
      pendiente += trozo.toString("latin1");
      let fin;
      while ((fin = pendiente.indexOf("\r\n")) >= 0) {
        const linea = pendiente.slice(0, fin);
        pendiente = pendiente.slice(fin + 2);
        if (datos) {
          if (linea !== ".") {
            datos.push(linea);
            continue;
          }
          // Basta con el asunto, que lleva el código; con acentos llega codificado (=?UTF-8?Q?…?=).
          correos.push({ para, asunto: /^Subject: (.*)$/im.exec(datos.join("\n"))?.[1] ?? "" });
          datos = null;
          di("250 recibido");
        } else if (/^(EHLO|HELO)/i.test(linea)) di("250 coti-e2e");
        else if (/^RCPT TO:/i.test(linea)) {
          para = /<(.+?)>/.exec(linea)?.[1] ?? "";
          di("250 ok");
        } else if (/^DATA/i.test(linea)) {
          datos = [];
          di("354 adelante");
        } else if (/^QUIT/i.test(linea)) {
          di("221 adiós");
          socket.end();
        } else di("250 ok");
      }
    });
  })
  .listen(smtp, "127.0.0.1");

http
  .createServer((req, res) => {
    const para = new URL(req.url, "http://localhost").searchParams.get("para");
    const correo = correos.findLast((c) => c.para === para);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(correo ?? null));
  })
  .listen(web);
