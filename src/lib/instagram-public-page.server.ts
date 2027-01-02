/** Открытые метаданные профиля Instagram. Из РФ - через существующий туннель сервера. */
export async function fetchInstagramViaRelay(
  url: string,
  userAgent: string,
  proxyRaw: string,
  fullPage = false,
): Promise<{ status: number; html: string; location: string | null }> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !["www.instagram.com", "instagram.com"].includes(u.hostname)) {
    throw new Error("bad_host");
  }
  const [{ default: http }, { default: https }, { default: tls }] = await Promise.all([
    import("node:http"),
    import("node:https"),
    import("node:tls"),
  ]);
  const p = new URL(proxyRaw);
  const auth = p.username
    ? Buffer.from(decodeURIComponent(p.username) + ":" + decodeURIComponent(p.password)).toString("base64")
    : null;
  return new Promise((resolve, reject) => {
    let finished = false;
    let socket: import("node:tls").TLSSocket | undefined;
    const timer = setTimeout(() => fail(new Error("timeout")), 6000);
    const fail = (e: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      tunnel.destroy();
      socket?.destroy();
      reject(e);
    };
    const tunnel = http.request({
      host: p.hostname,
      port: Number(p.port || 80),
      method: "CONNECT",
      path: u.hostname + ":443",
      headers: { Host: u.hostname + ":443", ...(auth ? { "Proxy-Authorization": "Basic " + auth } : {}) },
    });
    tunnel.on("error", fail);
    tunnel.on("connect", (res, raw) => {
      if (finished) {
        raw.destroy();
        return;
      }
      if (res.statusCode !== 200) {
        raw.destroy();
        fail(new Error("relay " + String(res.statusCode)));
        return;
      }
      socket = tls.connect({ socket: raw, servername: u.hostname });
      const req = https.request(
        {
          host: u.hostname,
          port: 443,
          method: "GET",
          path: u.pathname + u.search,
          headers: { Accept: "text/html,application/xhtml+xml", "Accept-Language": "ru,en;q=0.8", "User-Agent": userAgent },
          createConnection: () => socket!,
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const done = () => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            resolve({
              status: response.statusCode ?? 0,
              html: Buffer.concat(chunks).toString("utf8"),
              location: typeof response.headers.location === "string" ? response.headers.location : null,
            });
            response.destroy();
            socket?.destroy();
          };
          response.on("data", (chunk: Buffer) => {
            chunks.push(Buffer.from(chunk));
            size += chunk.length;
            const text = Buffer.concat(chunks.slice(-2)).toString("utf8");
            if (size >= 600_000 || (!fullPage && text.includes("</head>"))) done();
          });
          response.on("end", done);
          response.on("error", fail);
        },
      );
      req.on("error", fail);
      req.end();
    });
    tunnel.end();
  });
}
