import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(`src/${p}`, "utf8");

describe("свой ключ Zernio у всех, включая админов", () => {
  it("сервер не выбирает ключ по is_admin и не читает ключ сайта", () => {
    const server = read("lib/zernio-key.server.ts");
    expect(server).not.toContain("is_admin");
    expect(server).not.toContain("ZERNIO_API_KEY");
    expect(server).not.toContain("isZernioOwner");
  });
  it("сохранение и удаление ключа не запрещены админу, текста про ключ сайта нет", () => {
    const fn = read("lib/zernio-key.functions.ts");
    expect(fn).not.toContain("ключ сайта");
    expect(fn).not.toContain("owner");
    expect(read("lib/zernio-key.server.ts")).not.toContain('"owner"');
  });
  it("платность аккаунта Zernio считается по своему ключу и у админа", () => {
    expect(read("lib/zernio-paid.server.ts")).not.toContain("isZernioOwner");
  });
  it("в кабинете нет статуса ключа «владелец»", () => {
    expect(read("routes/_authenticated/cabinet.tsx")).not.toContain('? "owner" : zernioKeyStatus');
    expect(read("lib/zernio-module-live.ts")).not.toContain('| "owner" |');
  });
});
