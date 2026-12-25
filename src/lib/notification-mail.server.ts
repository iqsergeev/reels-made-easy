/**
 * Письма-уведомления xReels. Отправляются через тот же почтовый сервер, которым уходят
 * письма входа (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS в окружении сервера).
 * Без настроек SMTP письма просто не отправляются. Только сервер.
 */
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import { connect as netConnect, type Socket } from "node:net";

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  fromName: string;
};

export function smtpConfig(
  env: Record<string, string | undefined> = process.env,
): SmtpConfig | null {
  const host = (env["SMTP_HOST"] ?? "").trim();
  const user = (env["SMTP_USER"] ?? "").trim();
  const pass = env["SMTP_PASS"] ?? "";
  const port = Number((env["SMTP_PORT"] ?? "465").trim()) || 465;
  if (!host || !user || !pass) return null;
  const from = (env["SMTP_FROM"] ?? "").trim() || user;
  const fromName = (env["SMTP_FROM_NAME"] ?? "").trim() || "xReels";
  return { host, port, user, pass, from, fromName };
}

export type MailMessage = { to: string; subject: string; text: string; html: string };

function encodeHeader(value: string): string {
  return "=?UTF-8?B?" + Buffer.from(value, "utf8").toString("base64") + "?=";
}

function b64lines(value: string): string {
  return (
    Buffer.from(value, "utf8")
      .toString("base64")
      .match(/.{1,76}/g) ?? []
  ).join("\r\n");
}

function validAddress(addr: string): boolean {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(addr) && addr.length <= 254;
}

export function buildMime(cfg: SmtpConfig, msg: MailMessage, now = new Date()): string {
  const boundary = "xr_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const domain = cfg.from.split("@")[1] ?? "xreels.one";
  return [
    "From: " + encodeHeader(cfg.fromName) + " <" + cfg.from + ">",
    "To: <" + msg.to + ">",
    "Subject: " + encodeHeader(msg.subject),
    "Date: " + now.toUTCString(),
    "Message-ID: <" + crypto.randomUUID() + "@" + domain + ">",
    "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    "",
    "--" + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64lines(msg.text),
    "--" + boundary,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    b64lines(msg.html),
    "--" + boundary + "--",
    "",
  ].join("\r\n");
}

type Reply = { code: number; text: string };

class SmtpSession {
  private buf = "";
  private pending: { resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  constructor(private sock: Socket | TLSSocket) {
    sock.setEncoding("utf8");
    sock.on("data", (chunk: string) => {
      this.buf += chunk;
      this.tryResolve();
    });
    sock.on("error", (e: Error) => this.fail(e));
    sock.on("close", () => this.fail(new Error("smtp closed")));
  }
  private fail(e: Error) {
    const p = this.pending;
    this.pending = null;
    p?.reject(e);
  }
  private tryResolve() {
    if (!this.pending) return;
    // Конец ответа: строка вида "250 ..." (пробел после кода), а не "250-...".
    const lines = this.buf.split("\r\n");
    for (let i = 0; i < lines.length - 1; i++) {
      const m = /^(\d{3}) /.exec(lines[i] ?? "");
      if (m) {
        const text = lines.slice(0, i + 1).join("\n");
        this.buf = lines.slice(i + 1).join("\r\n");
        const p = this.pending;
        this.pending = null;
        p.resolve({ code: Number(m[1]), text });
        return;
      }
    }
  }
  read(): Promise<Reply> {
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.tryResolve();
    });
  }
  async cmd(line: string, expect: number[]): Promise<Reply> {
    const wait = this.read();
    this.sock.write(line + "\r\n");
    const r = await wait;
    if (!expect.includes(r.code)) throw new Error("smtp " + r.code);
    return r;
  }
  write(data: string) {
    this.sock.write(data);
  }
}

function openSocket(cfg: SmtpConfig): Promise<Socket | TLSSocket> {
  return new Promise((resolve, reject) => {
    const onErr = (e: Error) => reject(e);
    if (cfg.port === 465) {
      const s = tlsConnect({ host: cfg.host, port: cfg.port, servername: cfg.host }, () => {
        s.off("error", onErr);
        resolve(s);
      });
      s.once("error", onErr);
      s.setTimeout(15000, () => s.destroy(new Error("smtp timeout")));
    } else {
      const s = netConnect({ host: cfg.host, port: cfg.port }, () => {
        s.off("error", onErr);
        resolve(s);
      });
      s.once("error", onErr);
      s.setTimeout(15000, () => s.destroy(new Error("smtp timeout")));
    }
  });
}

function upgradeTls(sock: Socket, host: string): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const s = tlsConnect({ socket: sock, servername: host }, () => resolve(s));
    s.once("error", reject);
  });
}

/** Отправляет одно письмо. true - сервер принял письмо. Никогда не бросает исключений. */
export async function sendSmtpMail(
  msg: MailMessage,
  cfg: SmtpConfig | null = smtpConfig(),
): Promise<boolean> {
  if (!cfg || !validAddress(msg.to) || !validAddress(cfg.from)) return false;
  let sock: Socket | TLSSocket | null = null;
  try {
    sock = await openSocket(cfg);
    let s = new SmtpSession(sock);
    const greet = await s.read();
    if (greet.code !== 220) throw new Error("smtp greeting " + greet.code);
    let ehlo = await s.cmd("EHLO xreels.one", [250]);
    if (cfg.port !== 465 && /STARTTLS/i.test(ehlo.text)) {
      await s.cmd("STARTTLS", [220]);
      sock = await upgradeTls(sock as Socket, cfg.host);
      s = new SmtpSession(sock);
      ehlo = await s.cmd("EHLO xreels.one", [250]);
    }
    await s.cmd("AUTH LOGIN", [334]);
    await s.cmd(Buffer.from(cfg.user, "utf8").toString("base64"), [334]);
    await s.cmd(Buffer.from(cfg.pass, "utf8").toString("base64"), [235]);
    await s.cmd("MAIL FROM:<" + cfg.from + ">", [250]);
    await s.cmd("RCPT TO:<" + msg.to + ">", [250, 251]);
    await s.cmd("DATA", [354]);
    const mime = buildMime(cfg, msg).replace(/\r\n\./g, "\r\n..");
    await s.cmd(mime + "\r\n.", [250]);
    s.write("QUIT\r\n");
    return true;
  } catch (e) {
    console.error(
      "notification email failed: " + (e instanceof Error ? e.message.slice(0, 80) : "error"),
    );
    return false;
  } finally {
    try {
      sock?.destroy();
    } catch {
      // уже закрыт
    }
  }
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Аккуратное письмо в стиле писем входа: белый фон, светлая карточка, тёмная кнопка. */
export function notificationEmailHtml(input: {
  title: string;
  body: string;
  buttonLabel: string;
  url: string;
  footer: string;
}): string {
  return (
    '<!doctype html><html><body style="margin:0;padding:0;background:#ffffff">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff"><tr><td align="center" style="padding:32px 16px">' +
    '<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td style="padding:0 0 16px;color:#0e0f12;font-size:14px;font-weight:bold">xReels.</td></tr>' +
    '<tr><td style="background:#f7f8f4;border:1px solid #eceee6;border-radius:16px;padding:28px">' +
    '<h1 style="margin:0 0 12px;color:#0e0f12;font-size:20px;line-height:1.3">' +
    esc(input.title) +
    "</h1>" +
    '<p style="margin:0 0 20px;color:#15171a;font-size:15px;line-height:1.5">' +
    esc(input.body) +
    "</p>" +
    '<a href="' +
    esc(input.url) +
    '" style="display:inline-block;background:#0e0f12;color:#ffffff;text-decoration:none;border-radius:999px;padding:12px 22px;font-size:15px;font-weight:bold">' +
    esc(input.buttonLabel) +
    "</a>" +
    "</td></tr>" +
    '<tr><td style="padding:16px 4px 0;color:#5b5f66;font-size:12px;line-height:1.5">' +
    esc(input.footer) +
    "</td></tr>" +
    "</table></td></tr></table></body></html>"
  );
}
