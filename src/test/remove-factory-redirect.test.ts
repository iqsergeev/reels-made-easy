import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AFTER_LOGIN_PATH } from "@/lib/credentials";
import {
  isRemovedFactorySection,
  okiChatSectionUrl,
  parseCabinetSection,
} from "@/lib/cabinet-section";

const read = (f: string) => readFileSync(f, "utf8");

describe("после входа по коду - всегда чат OKI, а не «Контент-завод»", () => {
  it("адрес после входа - чат OKI", () => {
    expect(AFTER_LOGIN_PATH).toBe("/cabinet?section=chat");
    expect(parseCabinetSection("?section=chat")).toBe("chat");
  });

  it("форма входа и ссылка из письма уводят в чат OKI", () => {
    const form = read("src/components/auth/AuthForm.tsx");
    expect(form).not.toMatch(/navigate\(\{ to: "\/cabinet"/);
    expect(form).toContain("href: AFTER_LOGIN_PATH");
    const cred = read("src/lib/credentials.ts");
    expect(cred).toContain("path = AFTER_LOGIN_PATH");
    expect(read("src/lib/auth.ts")).toContain("/cabinet?section=chat");
  });

  it("обычный вход в /cabinet без раздела открывает чат OKI", () => {
    const cab = read("src/routes/_authenticated/cabinet.tsx");
    expect(cab).toContain('useState<Screen>("chat")');
    expect(cab).not.toContain('useState<Screen>("start")');
    // Ни ранний показ, ни полная загрузка больше не ставят «Цех» по умолчанию.
    expect(cab).not.toMatch(/else setScreen\("start"\);/);
  });
});

describe("убранный «Контент-завод»: старые ссылки ведут в чат OKI", () => {
  it("распознаёт ?section=production и все старые имена", () => {
    for (const s of [
      "?section=production",
      "?section=studio",
      "?section=workshop",
      "?section=ceh",
      "?section=factory",
      "?section=content-factory",
      "section=production&studio=cuts",
    ]) {
      expect(isRemovedFactorySection(s)).toBe(true);
    }
    for (const s of ["", "?section=chat", "?section=content", "?section=mediaplan", "?section=stats"]) {
      expect(isRemovedFactorySection(s)).toBe(false);
    }
  });

  it("собирает адрес чата OKI и сохраняет остальные параметры", () => {
    expect(okiChatSectionUrl("/cabinet", "?section=production")).toBe("/cabinet?section=chat");
    expect(okiChatSectionUrl("/cabinet", "?section=factory&x=1")).toBe("/cabinet?section=chat&x=1");
    expect(okiChatSectionUrl("/cabinet", "")).toBe("/cabinet?section=chat");
  });

  it("кабинет не открывает «Цех» по прямой ссылке и по кнопкам назад/вперёд", () => {
    const cab = read("src/routes/_authenticated/cabinet.tsx");
    expect(cab).not.toContain("productionSectionUrl(");
    expect(cab).toContain('isRemovedSection(window.location.search) || section === "studio"');
  });

  it("сетка «Что создаём?» больше не рисуется: вместо неё переход в чат OKI", () => {
    const cab = read("src/routes/_authenticated/cabinet.tsx");
    expect(cab).toContain("const productionGrid = false;");
    expect(cab).toContain("if (!factoryGridRequested) return;");
    // Ссылка помощника на «Контент-завод» остаётся в чате.
    expect(cab).toContain('if (id === "studio") go("chat");');
  });
});
