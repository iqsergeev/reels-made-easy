import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { AUTH_USER_TTL_MS, forgetAuthUser, getAuthUser } from "@/lib/auth-user";
import { lazyNamed } from "@/lib/lazy-named";

const read = (p: string) => readFileSync(p, "utf8");

function handler(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} = createServerFn`);
  expect(start).toBeGreaterThan(-1);
  const next = src.indexOf("\nexport const ", start + 10);
  return src.slice(start, next < 0 ? undefined : next);
}

describe("«Цех», вторая волна: загрузка кабинета только читает", () => {
  const src = read("src/lib/cabinet.functions.ts");
  const state = handler(src, "getCabinetState");

  it("getCabinetState не пишет в базу и не ставит публикации", () => {
    expect(state).not.toMatch(/\.update\(/);
    expect(state).not.toMatch(
      /applyReslotChanges|autoScheduleFreshOutputs|scheduleSlottedAutopilotOutputs/,
    );
    expect(state).not.toMatch(/\.insert\(|\.upsert\(|\.delete\(/);
  });

  it("ролики, подтверждение и превью - одним запросом (с откатом, если колонок нет)", () => {
    expect(state).toMatch(/select\(`\$\{outputCols\}, approved_at, poster_path`\)/);
    expect(state).toMatch(/loadOutputApproval/);
  });

  it("расстановка календаря - отдельная POST-функция с ограничением частоты", () => {
    const plan = handler(src, "planCabinetCalendar");
    expect(plan).toMatch(/method: "POST"/);
    expect(plan).toMatch(/claimPublicationSync\(lastCalendarPlan/);
    const server = read("src/lib/cabinet-plan.server.ts");
    expect(server).toMatch(/autoScheduleFreshOutputs/);
    expect(server).toMatch(/scheduleSlottedAutopilotOutputs/);
    expect(server).toMatch(/SLOTTED_RETRY_MS/);
  });

  it("лёгкое состояние «Цеха» без календаря, соцсетей и автопилота", () => {
    const light = handler(src, "getWorkshopState");
    expect(light).toMatch(/method: "GET"/);
    expect(light).not.toMatch(
      /createSignedUrls|loadSocialAccounts|loadPublishAccess|loadAutopilotLibrary|loadTomorrowBuffer|\.update\(/,
    );
  });

  it("автопостинг по расписанию не зависит от кабинета: воркер и complete расставляют сами", () => {
    expect(read("src/lib/autopilot-refill.server.ts")).toMatch(/autoScheduleFreshOutputs/);
    expect(read("src/lib/render-worker.server.ts")).toMatch(/placeAutopilotReadyOutputs/);
  });
});

describe("кабинет в браузере", () => {
  const page = read("src/routes/_authenticated/cabinet.tsx");

  it("первый показ - по лёгкому состоянию, расстановка - в фоне и после «Подтвердить»/«В план»", () => {
    expect(page).toMatch(/useServerFn\(getWorkshopState\)/);
    expect(page).toMatch(/useServerFn\(planCabinetCalendar\)/);
    expect(page.match(/void planThenRefresh\(\)/g)?.length).toBe(2);
    expect(page).toMatch(/useServerFn\(getUnpackGate\)/);
  });

  it("разделы не из первого экрана - отдельные чанки", () => {
    for (const name of [
      "AutopostCalendar",
      "StatsScreen",
      "KeywordBotsScreen",
      "ProfileSettings",
      "AssistantChat",
      "AuthorUnpack",
      "VideoCutsStudio",
      "ReachStudio",
    ]) {
      expect(page).toMatch(new RegExp(`const ${name} = lazyNamed\\(`));
      expect(page).not.toMatch(new RegExp(`^import \\{[^}]*\\b${name}\\b[^}]*\\} from`, "m"));
    }
  });

  it("список изменений и библиотека докачки не входят в первый чанк", () => {
    expect(read("src/components/cabinet/ProfileMenu.tsx")).not.toMatch(/from "@\/lib\/changelog"/);
    expect(read("src/lib/resumable-upload.ts")).not.toMatch(
      /^import \* as tus from "tus-js-client"/m,
    );
  });
});

describe("один запрос «кто вошёл»", () => {
  const user = { id: "u1" } as never;
  const makeClient = () => {
    const getUser = vi.fn(async () => ({ data: { user }, error: null }));
    let cb: ((event: string) => void) | null = null;
    return {
      client: { auth: { getUser, onAuthStateChange: (f: (event: string) => void) => (cb = f) } },
      getUser,
      fire: (event: string) => cb?.(event),
    };
  };

  it("повторные вызовы берут тот же ответ", async () => {
    const { client, getUser } = makeClient();
    const now = 1_000_000;
    await Promise.all([
      getAuthUser(client, { now }),
      getAuthUser(client, { now }),
      getAuthUser(client, { now: now + 10 }),
    ]);
    expect(getUser).toHaveBeenCalledTimes(1);
    await getAuthUser(client, { now: now + AUTH_USER_TTL_MS + 1 });
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("выход, вход и смена почты сбрасывают кэш; fresh - всегда запрос", async () => {
    const { client, getUser, fire } = makeClient();
    const now = 2_000_000;
    await getAuthUser(client, { now });
    fire("TOKEN_REFRESHED");
    await getAuthUser(client, { now });
    expect(getUser).toHaveBeenCalledTimes(1);
    fire("SIGNED_OUT");
    await getAuthUser(client, { now });
    expect(getUser).toHaveBeenCalledTimes(2);
    await getAuthUser(client, { now, fresh: true });
    expect(getUser).toHaveBeenCalledTimes(3);
    forgetAuthUser(client);
    await getAuthUser(client, { now });
    expect(getUser).toHaveBeenCalledTimes(4);
  });

  it("язык из аккаунта берёт тот же ответ, что защита маршрута", () => {
    const auth = read("src/lib/auth.ts");
    const fn = auth.slice(auth.indexOf("export async function savedLocale"));
    expect(fn.slice(0, 200)).toMatch(/getAuthUser\(supabase\)/);
  });

  it("неудачный ответ не кэшируется", async () => {
    const getUser = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null }, error: { status: 503 } })
      .mockResolvedValue({ data: { user }, error: null });
    const client = { auth: { getUser } };
    await getAuthUser(client as never, { now: 5 });
    await Promise.resolve();
    const res = await getAuthUser(client as never, { now: 6 });
    expect(res.data.user).toBe(user);
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});

describe("lazyNamed", () => {
  it("грузит модуль один раз и для preload, и для показа", async () => {
    const Comp = () => null;
    const load = vi.fn(async () => ({ Comp }));
    const Lazy = lazyNamed(load, "Comp");
    await Lazy.preload();
    await Lazy.preload();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
