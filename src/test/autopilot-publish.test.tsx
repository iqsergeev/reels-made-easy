import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { autopilotPublishMissing } from "@/lib/autopilot-publish";

// «Публиковать сам» (1.470). Zernio везде подменён: настоящих запросов нет.
const keyMock = vi.hoisted(() => ({ own: "own-key" as string | null }));
vi.mock("@/lib/zernio-key.server", () => ({
  zernioKeyOf: async () => "platform-key",
  loadUserZernioKey: async () => keyMock.own,
}));
vi.mock("@/lib/gallery-autopilot.server", () => ({
  loadAutopilotFlag: vi.fn(async () => ({ available: true, enabled: true, unlocked: true, planOnly: true, autoPublish: true })),
}));
vi.mock("@/lib/publish-status.server", () => ({
  loadPublications: vi.fn(async () => ({ byOutput: new Map() })),
  upsertPublications: vi.fn(async () => undefined),
  updateOutputPublishStatus: vi.fn(async () => undefined),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  keyMock.own = "own-key";
});

const future = new Date(Date.now() + 3 * 3600_000).toISOString();

function fakeAdmin(tables: Record<string, unknown>) {
  const updates: { table: string; patch: unknown }[] = [];
  const from = (table: string) => {
    const data = tables[table];
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    for (const m of ["select", "eq", "in", "order", "gt", "is", "limit"]) builder[m] = self;
    builder["update"] = (patch: unknown) => {
      updates.push({ table, patch });
      return builder;
    };
    builder["maybeSingle"] = async () => ({ data: Array.isArray(data) ? data[0] : data, error: null });
    builder["then"] = (resolve: (v: unknown) => unknown) =>
      resolve({ data: Array.isArray(data) ? data : data === undefined ? [] : [data], error: null });
    return builder;
  };
  return {
    updates,
    from,
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://example.com/s.mp4" } }) }) },
  };
}

const tables = (patch: Record<string, unknown> = {}) => ({
  profiles: {
    subscription_status: "active",
    subscription_expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
    zernio_account_id: "ig1",
    zernio_tiktok_account_id: null,
    brief_tone: "ty",
    instagram_reels_mode: "feed",
    instagram_trial_graduation: "SS_PERFORMANCE",
    autopilot_music_mode: "none",
    autopilot_music_keep_video_sound: false,
    ...patch,
  },
  reel_batch_outputs: [
    { id: "o1", batch_id: "b1", sequence: 1, hook_text: "Хук", object_path: "u/o1.mp4", publish_status: "none", scheduled_for: future, caption: null },
  ],
  reel_batches: [{ id: "b1", lang: "ru", kind: "regular" }],
  reel_batch_assets: [{ batch_id: "b1", code_word: null, code_word_reward: null }],
  app_settings: { value: { offer_id: null, enforce: false } },
});

function zernio() {
  const fn = vi.fn(async (_url: unknown, init?: { headers?: Record<string, string> }) => {
    void init;
    return new Response(JSON.stringify({ post: { _id: "p1", status: "scheduled", platforms: [] } }), { status: 201 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("«Публиковать сам»: сервер", () => {
  it("чего не хватает - по порядку: подписка, автопостинг, аккаунт, оплата аккаунта", () => {
    expect(autopilotPublishMissing({ paid: false, hasKey: false, accounts: 0, coveredAccounts: 0 })).toBe("subscription");
    expect(autopilotPublishMissing({ paid: true, hasKey: false, accounts: 1, coveredAccounts: 1 })).toBe("key");
    expect(autopilotPublishMissing({ paid: true, hasKey: true, accounts: 0, coveredAccounts: 0 })).toBe("account");
    expect(autopilotPublishMissing({ paid: true, hasKey: true, accounts: 1, coveredAccounts: 0 })).toBe("addon");
    expect(autopilotPublishMissing({ paid: true, hasKey: true, accounts: 1, coveredAccounts: 1 })).toBeNull();
  });

  it("ставит пост своим ключом человека и помечает его как поставленный автопилотом", async () => {
    const fetchMock = zernio();
    const admin = fakeAdmin(tables());
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({ admin: admin as never, userId: "u1", outputIds: ["o1"] });
    expect(res.scheduled).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
    const auth = JSON.stringify(fetchMock.mock.calls.map((c) => c[1]?.headers ?? {}));
    expect(auth).toContain("own-key");
    expect(auth).not.toContain("platform-key");
    expect(admin.updates.some((u) => u.table === "reel_batch_outputs" && (u.patch as Record<string, unknown>)["autopilot_scheduled"] === true)).toBe(true);
  });

  it("нет своего ключа - общий ключ сайта не берётся, в Zernio ничего не уходит", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "platform-key");
    keyMock.own = null;
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({ admin: fakeAdmin(tables()) as never, userId: "u1", outputIds: ["o1"] });
    expect(res.scheduled).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("без подписки не публикует, админ без подписки - публикует", async () => {
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const noSub = tables({ subscription_status: null, subscription_expires_at: null });
    expect((await autoScheduleFreshOutputs({ admin: fakeAdmin(noSub) as never, userId: "u1", outputIds: ["o1"] })).scheduled).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    const asAdmin = { ...noSub, user_features: { is_admin: true } };
    expect((await autoScheduleFreshOutputs({ admin: fakeAdmin(asAdmin) as never, userId: "u1", outputIds: ["o1"] })).scheduled).toBe(1);
  });

  it("миграция 0096 никому публикацию не включает, выключение снимает только посты автопилота", () => {
    const sql = readFileSync("drizzle/migrations/0096_autopilot_publish.sql", "utf8");
    expect(sql).not.toMatch(/\bUPDATE\b/i);
    expect(sql).toMatch(/autopilot_scheduled boolean NOT NULL DEFAULT false/);
    const cancel = readFileSync("src/lib/gallery-autopilot.server.ts", "utf8");
    const body = cancel.slice(cancel.indexOf("export async function cancelScheduledAutoPublish"));
    expect(body).toMatch(/\.eq\("autopilot_scheduled"/);
    expect(body).toContain("loadUserZernioKey");
    expect(body).not.toContain("zernioKeyOf");
  });
});

function renderPanel(patch: Record<string, unknown> = {}) {
  const onTogglePublish = vi.fn<(publish: boolean) => void>();
  const onConnectAccount = vi.fn<() => void>();
  const onOpenPlan = vi.fn<() => void>();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotPanel
        planOnly
        state={{ enabled: true, available: true, tomorrowReady: 0, tomorrowNeeded: 0, shortage: false, planOnly: true, ...patch }}
        onToggle={vi.fn()}
        onTogglePublish={onTogglePublish}
        onConnectAccount={onConnectAccount}
        onOpenPlan={onOpenPlan}
      />
    </LangProvider>,
  );
  return { onTogglePublish, onConnectAccount, onOpenPlan };
}

describe("«Публиковать сам»: панель", () => {
  it("по умолчанию выключено; включение - только после подтверждения", () => {
    const { onTogglePublish } = renderPanel();
    const sw = screen.getByTestId("autopilot-publish-switch");
    expect(sw).not.toBeChecked();
    expect(screen.getByText(ru.backings.autopilotPublishOffHint)).toBeInTheDocument();
    fireEvent.click(sw);
    expect(onTogglePublish).not.toHaveBeenCalled();
    expect(screen.getByText(ru.backings.autopilotPublishConfirmText)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-publish-confirm-no"));
    expect(onTogglePublish).not.toHaveBeenCalled();
    expect(screen.queryByTestId("autopilot-publish-confirm")).toBeNull();
    fireEvent.click(screen.getByTestId("autopilot-publish-switch"));
    fireEvent.click(screen.getByTestId("autopilot-publish-confirm-yes"));
    expect(onTogglePublish).toHaveBeenCalledWith(true);
  });

  it("выключение - сразу, без подтверждения", () => {
    const { onTogglePublish } = renderPanel({ publish: true, publishMissing: null });
    expect(screen.getByText(ru.backings.autopilotPublishOnHint)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-publish-switch"));
    expect(onTogglePublish).toHaveBeenCalledWith(false);
  });

  it("нет аккаунта - понятный текст и «Подключи аккаунт»", () => {
    const { onConnectAccount } = renderPanel({ publish: true, publishMissing: "account" });
    expect(screen.getByText(ru.backings.autopilotPublishMissing.account)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("autopilot-publish-connect"));
    expect(onConnectAccount).toHaveBeenCalled();
  });

  it("нет подписки - «Оформить подписку»", () => {
    const { onOpenPlan } = renderPanel({ publish: true, publishMissing: "subscription" });
    expect(screen.getByText(ru.backings.autopilotPublishMissing.subscription)).toBeInTheDocument();
    fireEvent.click(screen.getByText(ru.profile.toPlan));
    expect(onOpenPlan).toHaveBeenCalled();
  });

  it("тексты без «тариф», длинного тире и сторонних названий", () => {
    const texts = JSON.stringify([
      ru.backings.autopilotPublish,
      ru.backings.autopilotPublishOnHint,
      ru.backings.autopilotPublishOffHint,
      ru.backings.autopilotPublishIdleHint,
      ru.backings.autopilotPublishConfirmTitle,
      ru.backings.autopilotPublishConfirmText,
      ru.backings.autopilotPublishMissing,
      ru.backings.autopilotPlanOn,
      ru.backings.autopilotPlanOnPublishLabel,
      ru.mediaplan.autopilotHint,
      ru.mediaplan.autopilotStatusPublishing,
    ]);
    expect(texts).not.toMatch(/тариф|—|Zernio|Grok|xAI/i);
  });
});
