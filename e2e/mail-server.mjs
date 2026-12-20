// Minimal mail server for the suite: it receives over SMTP what the app sends and
// shows it over HTTP (GET /last?to=address). It forwards nothing.
import http from "node:http";
import net from "node:net";

const [smtp, web] = process.argv.slice(2).map(Number);
/** @type {{ to: string; subject: string }[]} */
const emails = [];

net
  .createServer((socket) => {
    let pending = "";
    let data = null;
    let to = "";
    const say = (line) => socket.write(`${line}\r\n`);
    say("220 coti-e2e");
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      pending += chunk.toString("latin1");
      let end;
      while ((end = pending.indexOf("\r\n")) >= 0) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 2);
        if (data) {
          if (line !== ".") {
            data.push(line);
            continue;
          }
          // The subject is enough, it carries the code; with accents it arrives encoded (=?UTF-8?Q?…?=).
          emails.push({ to, subject: /^Subject: (.*)$/im.exec(data.join("\n"))?.[1] ?? "" });
          data = null;
          say("250 received");
        } else if (/^(EHLO|HELO)/i.test(line)) say("250 coti-e2e");
        else if (/^RCPT TO:/i.test(line)) {
          to = /<(.+?)>/.exec(line)?.[1] ?? "";
          say("250 ok");
        } else if (/^DATA/i.test(line)) {
          data = [];
          say("354 go ahead");
        } else if (/^QUIT/i.test(line)) {
          say("221 bye");
          socket.end();
        } else say("250 ok");
      }
    });
  })
  .listen(smtp, "127.0.0.1");

http
  .createServer((req, res) => {
    const to = new URL(req.url, "http://localhost").searchParams.get("to");
    const email = emails.findLast((e) => e.to === to);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(email ?? null));
  })
  .listen(web);
