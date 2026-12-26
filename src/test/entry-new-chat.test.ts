import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  isEntryNewChatUrl,
  resetEntryNewChatForTests,
  shouldOpenEntryNewChat,
} from "@/lib/entry-new-chat";
import { OKI_CHAT_PATH, shouldRedirectHomeToOkiChat } from "@/lib/home-redirect";
import { AFTER_LOGIN_PATH } from "@/lib/credentials";

const read = (f: string) => readFileSync(f, "utf8");

describe("открытие сайта: / для вошедшего и гостя", () => {
  it("вошедший с / уходит в чат OKI, гость остаётся на лендинге", () => {
    expect(shouldRedirectHomeToOkiChat("", "", true)).toBe(true);
    expect(shouldRedirectHomeToOkiChat("", "", false)).toBe(false);
    expect(shouldRedirectHomeToOkiChat("?landing=1", "", true)).toBe(false);
  });

  it("адрес чата после главной и после входа - это вход в «Новый чат»", () => {
    for (const path of [OKI_CHAT_PATH, AFTER_LOGIN_PATH]) {
      const u = new URL(path, "https://xreels.one");
      expect(isEntryNewChatUrl(u.pathname, u.search)).toBe(true);
    }
    expect(AFTER_LOGIN_PATH).not.toContain("production");
    expect(AFTER_LOGIN_PATH).not.toContain("factory");
  });
});

describe("открытие /cabinet: свежий «Новый чат»", () => {
  it("базовый /cabinet и ?section=chat открывают «Новый чат»", () => {
    expect(isEntryNewChatUrl("/cabinet", "")).toBe(true);
    expect(isEntryNewChatUrl("/cabinet/", "")).toBe(true);
    expect(isEntryNewChatUrl("/cabinet", "?section=chat")).toBe(true);
    expect(isEntryNewChatUrl("/cabinet", "?utm_source=tg")).toBe(true);
    expect(isEntryNewChatUrl("/cabinet", "?payment=success")).toBe(true);
  });

  it("прямые ссылки на разделы, день, возврат из соцсети и явный диалог не сбрасываются", () => {
    for (const s of [
      "?section=content",
      "?section=mediaplan",
      "?section=trends",
      "?section=stats",
      "?section=modules",
      "?section=analysis",
      "?section=billing",
      "?day=2026-12-26",
      "?ig=chat&connected=instagram",
      "?settings=profile",
      "?thread=abc",
      "?chat=abc",
      "?tab=templates",
    ]) {
      expect(isEntryNewChatUrl("/cabinet", s), s).toBe(false);
    }
    expect(isEntryNewChatUrl("/cabinet/other", "")).toBe(false);
    expect(isEntryNewChatUrl("/", "")).toBe(false);
  });

  it("решение одно на загрузку страницы (StrictMode и переходы внутри кабинета)", () => {
    resetEntryNewChatForTests();
    expect(shouldOpenEntryNewChat("/cabinet", "?section=chat")).toBe(true);
    expect(shouldOpenEntryNewChat("/cabinet", "?section=content")).toBe(true);
    resetEntryNewChatForTests();
    expect(shouldOpenEntryNewChat("/cabinet", "?section=content")).toBe(false);
    expect(shouldOpenEntryNewChat("/cabinet", "")).toBe(false);
  });

  it("кабинет заранее открывает «Новый чат» и не рисует чат до этого", () => {
    const cab = read("src/routes/_authenticated/cabinet.tsx");
    expect(cab).toContain(
      "shouldOpenEntryNewChat(window.location.pathname, window.location.search)",
    );
    expect(cab).toContain('loaded && entryNewChatReady && screen === "chat" && !startGuideOpen');
    // Новый пользователь на базовом /cabinet больше не уходит в «Разбор аккаунта».
    expect(cab).not.toMatch(/if \(fresh\) \{\s*\/\/ Сразу «Разбор аккаунта»/);
  });

  it("пустой «Новый чат» не показывается в «Мои чаты» до первого сообщения", () => {
    expect(read("src/components/cabinet/OkiChatList.tsx")).toContain("filter((x) => !x.empty)");
    expect(read("src/lib/oki-conversations.server.ts")).toContain(
      "parseHelpTurns(r.turns).length === 0 ? { empty: true }",
    );
  });
});
