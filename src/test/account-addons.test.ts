import { afterEach, describe, expect, it, vi } from "vitest";
import { handleLavaWebhook, isAddonOffer } from "@/lib/lava-webhook.server";
import {
  ADDON_PRICE_RUB,
  ADDON_PRICE_USD,
  accountAccess,
  addonEnforced,
  coveredAccountIds,
  lockedNetworks,
  parseAddonConfig,
  publishAccess,
  unassignedAddon,
  withoutLocked,
  type AddonConfig,
  type AddonRow,
} from "@/lib/account-addons";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

// Автопилот открыт и включён: эти тесты проверяют остальные условия автопостановки.
vi.mock("@/lib/zernio-key.server", () => ({
  // Выбор ключа покрыт в zernio-key.test.ts; здесь ключ - из окружения теста.
  zernioKeyOf: async () => process.env["ZERNIO_API_KEY"] || undefined,
}));
vi.mock("@/lib/gallery-autopilot.server", () => ({
  loadAutopilotFlag: vi.fn(async () => ({ available: true, enabled: true, unlocked: true })),
}));

vi.mock("@/lib/publish-status.server", () => ({
  loadPublications: vi.fn(async () => ({ byOutput: new Map() })),
  upsertPublications: vi.fn(async () => undefined),
  updateOutputPublishStatus: vi.fn(async () => undefined),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const OFFER = "137fddd8-0d90-49aa-9a39-a6108e8ecc4d";
const ON: AddonConfig = { offerId: OFFER, offerName: "Подключить аккаунт", enforce: true };
const OFF_NO_OFFER: AddonConfig = { offerId: null, offerName: "Подключить аккаунт", enforce: true };
const OFF_FLAG: AddonConfig = { offerId: OFFER, offerName: "Подключить аккаунт", enforce: false };
const NOW = Date.parse("2026-11-18T20:00:00Z");
const FUTURE = "2026-12-18T20:00:00Z";
const PAST = "2026-11-10T20:00:00Z";

const row = (patch: Partial<AddonRow>): AddonRow => ({
  platform: "instagram",
  zernio_account_id: "ig1",
  source: "lava",
  status: "active",
  expires_at: FUTURE,
  ...patch,
});

// --- Вебхук: основная подписка и доплата не перезаписывают друг друга ---

const contractId = "32a8f412-2b99-408e-9682-2995971c26fc";
const parentId = "c5a0cacc-3453-44b0-9532-aa492f1ba191";
const timestamp = "2026-11-18T09:48:00Z";
const expires = "2026-12-18T09:48:00Z";
const payment = {
  eventType: "payment.success",
  contractId,
  buyer: { email: "buyer@example.com" },
  status: "subscription-active",
  timestamp,
  amount: 600,
  currency: "RUB",
};

function setup(
  body: unknown,
  opts: { offer?: string; addonResult?: string; noAddon?: boolean } = {},
) {
  const apply = vi.fn().mockResolvedValue("applied");
  const applyAddon = vi.fn().mockResolvedValue(opts.addonResult ?? "not_addon");
  const onPaid = vi.fn().mockResolvedValue("recorded");
  const fetchInvoice = vi.fn().mockResolvedValue(
    Response.json({
      status: "COMPLETED",
      buyer: { email: "buyer@example.com" },
      subscriptionStatus: "ACTIVE",
      subscriptionDetails: { expiredAt: expires },
      product: {
        name: "Subscription iqsergeev",
        offer: opts.offer ?? "Хитрые Reels — базовый доступ",
      },
    }),
  );
  const request = new Request("https://example.com/api/public/lava-webhook", {
    method: "POST",
    headers: { "X-Api-Key": "k" },
    body: JSON.stringify(body),
  });
  const deps = {
    webhookKey: "k",
    apiKey: "a",
    fetchInvoice,
    apply,
    onPaid,
    addonOfferName: "Подключить аккаунт",
    ...(opts.noAddon ? {} : { applyAddon }),
  };
  return { request, deps, apply, applyAddon, onPaid };
}

describe("lava webhook: доплата за аккаунт", () => {
  it("оплата доплаты по своему контракту не трогает основную подписку, пригласившему - 20% с неё", async () => {
    const s = setup(payment, { addonResult: "applied", offer: "Подключить аккаунт " });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.applyAddon).toHaveBeenCalledWith(
      expect.objectContaining({
        p_contract_ids: [contractId],
        p_status: "active",
        p_expires_at: expires,
        p_currency: "RUB",
      }),
    );
    expect(s.apply).not.toHaveBeenCalled();
    expect(s.onPaid).toHaveBeenCalledWith(expect.objectContaining({ amount: 600, paymentId: contractId }));
  });

  it("основная подписка 1 590 ₽ идёт как раньше, с рефералкой", async () => {
    const s = setup({ ...payment, amount: 1590 });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.applyAddon).toHaveBeenCalledWith(expect.objectContaining({ p_by_offer: false }));
    expect(s.apply).toHaveBeenCalledWith(
      expect.objectContaining({ p_status: "active", p_contract_id: contractId }),
    );
    expect(s.onPaid).toHaveBeenCalledWith(expect.objectContaining({ amount: 1590 }));
  });

  it("оффер доплаты по названию (оплата по прямой ссылке) - p_by_offer, основная подписка не меняется, начисление есть", async () => {
    const s = setup(payment, { offer: "подключить аккаунт", addonResult: "applied" });
    await handleLavaWebhook(s.request, s.deps);
    expect(s.applyAddon).toHaveBeenCalledWith(expect.objectContaining({ p_by_offer: true }));
    expect(s.apply).not.toHaveBeenCalled();
    expect(s.onPaid).toHaveBeenCalledWith(expect.objectContaining({ amount: 600, paymentId: contractId }));
  });

  it("продление доплаты находится по parentContractId, начисление пригласившему тоже есть", async () => {
    const s = setup(
      {
        ...payment,
        eventType: "subscription.recurring.payment.success",
        parentContractId: parentId,
      },
      { addonResult: "applied" },
    );
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.applyAddon).toHaveBeenCalledWith(
      expect.objectContaining({ p_contract_ids: [parentId, contractId] }),
    );
    expect(s.apply).not.toHaveBeenCalled();
    expect(s.onPaid).toHaveBeenCalledWith(expect.objectContaining({ amount: 600, paymentId: contractId }));
  });

  it("отмена доплаты не отменяет основную подписку", async () => {
    const s = setup(
      {
        eventType: "subscription.cancelled",
        contractId,
        buyer: payment.buyer,
        cancelledAt: timestamp,
        willExpireAt: expires,
      },
      { addonResult: "applied" },
    );
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.applyAddon).toHaveBeenCalledWith(
      expect.objectContaining({ p_status: "cancelled", p_by_offer: false }),
    );
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("отмена основной подписки (не доплата) - как раньше", async () => {
    const s = setup({
      eventType: "subscription.cancelled",
      contractId,
      buyer: payment.buyer,
      cancelledAt: timestamp,
      willExpireAt: expires,
    });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.apply).toHaveBeenCalledWith(expect.objectContaining({ p_status: "cancelled" }));
  });

  it("оффер доплаты без хранилища доплат - 503, подписку не трогаем", async () => {
    const s = setup(payment, { offer: "Подключить аккаунт", noAddon: true });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(503);
    expect(s.apply).not.toHaveBeenCalled();
    expect(s.onPaid).not.toHaveBeenCalled();
  });

  it("покупатель доплаты ещё не зарегистрирован - 409 для повтора", async () => {
    const s = setup(payment, { offer: "Подключить аккаунт", addonResult: "user_not_found" });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(409);
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("isAddonOffer: без учёта регистра и пробелов, пустое - нет", () => {
    expect(isAddonOffer("Подключить аккаунт ", "подключить аккаунт")).toBe(true);
    expect(isAddonOffer("Хитрые Reels — базовый доступ", "Подключить аккаунт")).toBe(false);
    expect(isAddonOffer(null, "Подключить аккаунт")).toBe(false);
    expect(isAddonOffer("Подключить аккаунт", null)).toBe(false);
  });
});

// --- Проверка доплаты: включена / выключена ---

describe("account addon enforcement", () => {
  it("без оффера или с enforce=false публикация как раньше", () => {
    for (const config of [OFF_NO_OFFER, OFF_FLAG, parseAddonConfig(null)]) {
      expect(addonEnforced(config)).toBe(false);
      expect(
        accountAccess({ config, isOwner: false, rows: [], accountId: "ig1", now: NOW }),
      ).toEqual({ covered: true, reason: "free" });
    }
  });

  it("включена: без доплаты - нельзя, с оплаченной - можно до конца периода", () => {
    expect(
      accountAccess({ config: ON, isOwner: false, rows: [], accountId: "ig1", now: NOW }).covered,
    ).toBe(false);
    expect(
      accountAccess({ config: ON, isOwner: false, rows: [row({})], accountId: "ig1", now: NOW }),
    ).toMatchObject({ covered: true, reason: "paid", until: FUTURE });
    // Отменена, но период ещё идёт.
    expect(
      accountAccess({
        config: ON,
        isOwner: false,
        rows: [row({ status: "cancelled" })],
        accountId: "ig1",
        now: NOW,
      }),
    ).toMatchObject({ covered: true, cancelled: true });
    // Истекла, ещё не оплачена, или оплачен другой аккаунт.
    expect(
      accountAccess({
        config: ON,
        isOwner: false,
        rows: [row({ expires_at: PAST })],
        accountId: "ig1",
        now: NOW,
      }).covered,
    ).toBe(false);
    expect(
      accountAccess({
        config: ON,
        isOwner: false,
        rows: [row({ status: "pending", expires_at: null })],
        accountId: "ig1",
        now: NOW,
      }).covered,
    ).toBe(false);
    expect(
      accountAccess({
        config: ON,
        isOwner: false,
        rows: [row({ zernio_account_id: "tt1" })],
        accountId: "ig1",
        now: NOW,
      }).covered,
    ).toBe(false);
  });

  it("владелец публикует без доплаты", () => {
    expect(
      accountAccess({ config: ON, isOwner: true, rows: [], accountId: "ig1", now: NOW }),
    ).toEqual({ covered: true, reason: "owner" });
  });

  it("каждый аккаунт оплачивается отдельно", () => {
    const access = publishAccess({
      config: ON,
      isOwner: false,
      rows: [row({})],
      ids: { instagram: "ig1", tiktok: "tt1", facebook: null },
      now: NOW,
    });
    expect(access.accounts.instagram?.covered).toBe(true);
    expect(access.accounts.tiktok?.covered).toBe(false);
    expect(access.accounts.facebook).toBeUndefined();
    expect(coveredAccountIds({ instagram: "ig1", tiktok: "tt1", facebook: null }, access)).toEqual({
      instagram: "ig1",
      tiktok: null,
      facebook: null,
    });
    expect(
      lockedNetworks({ instagram: { username: "a" }, tiktok: { username: "b" } }, access),
    ).toEqual(["tiktok"]);
    expect(
      withoutLocked({ instagram: { username: "a" }, tiktok: { username: "b" } }, ["tiktok"]),
    ).toEqual({ instagram: { username: "a" }, tiktok: null });
  });

  it("выключена - ничего не закрываем", () => {
    const access = publishAccess({
      config: OFF_NO_OFFER,
      isOwner: false,
      rows: [],
      ids: { instagram: "ig1" },
      now: NOW,
    });
    expect(lockedNetworks({ instagram: { username: "a" } }, access)).toEqual([]);
    expect(coveredAccountIds({ instagram: "ig1" }, access)).toEqual({ instagram: "ig1" });
  });

  it("оплата без аккаунта (по прямой ссылке) - её можно привязать", () => {
    const free = row({ zernio_account_id: null, platform: null });
    expect(unassignedAddon([row({}), free], NOW)).toBe(free);
    expect(unassignedAddon([row({ zernio_account_id: null, expires_at: PAST })], NOW)).toBeNull();
  });

  it("parseAddonConfig: только валидный uuid оффера", () => {
    expect(
      parseAddonConfig({
        offer_id: OFFER.toUpperCase(),
        offer_name: " Подключить аккаунт ",
        enforce: true,
      }),
    ).toEqual(ON);
    expect(parseAddonConfig({ offer_id: "abc", enforce: true }).offerId).toBeNull();
    expect(parseAddonConfig({ offer_id: OFFER, enforce: "yes" }).enforce).toBe(false);
  });
});

// --- Бесплатный период текущим подписчикам ---

describe("grandfathering", () => {
  it("текущий подписчик публикует в уже подключённый аккаунт до конца оплаченного периода", () => {
    const gf = row({ source: "grandfathered", expires_at: FUTURE });
    expect(
      accountAccess({ config: ON, isOwner: false, rows: [gf], accountId: "ig1", now: NOW }),
    ).toMatchObject({ covered: true, reason: "grandfathered", until: FUTURE });
  });
  it("после конца периода - только с доплатой", () => {
    const gf = row({ source: "grandfathered", expires_at: PAST });
    expect(
      accountAccess({ config: ON, isOwner: false, rows: [gf], accountId: "ig1", now: NOW }).covered,
    ).toBe(false);
    expect(
      accountAccess({
        config: ON,
        isOwner: false,
        rows: [gf, row({})],
        accountId: "ig1",
        now: NOW,
      }),
    ).toMatchObject({ reason: "paid" });
  });
  it("бесплатный период не распространяется на новый аккаунт", () => {
    const gf = row({ source: "grandfathered", zernio_account_id: "ig-old" });
    expect(
      accountAccess({ config: ON, isOwner: false, rows: [gf], accountId: "ig-new", now: NOW })
        .covered,
    ).toBe(false);
  });
});

// --- Автопубликация по расписанию уважает доплату ---

function fakeAdmin(tables: Record<string, unknown>) {
  const from = (table: string) => {
    const data = tables[table];
    const builder: Record<string, unknown> = {};
    const self = () => builder;
    for (const m of ["select", "eq", "in", "order", "update"]) builder[m] = self;
    builder["maybeSingle"] = async () => ({
      data: Array.isArray(data) ? data[0] : data,
      error: null,
    });
    builder["then"] = (resolve: (v: unknown) => unknown) =>
      resolve({ data: Array.isArray(data) ? data : data === undefined ? [] : [data], error: null });
    return builder;
  };
  return {
    from,
    storage: {
      from: () => ({
        createSignedUrl: async () => ({ data: { signedUrl: "https://example.com/s.mp4" } }),
      }),
    },
  };
}

describe("autoScheduleFreshOutputs и доплата", () => {
  const future = new Date(Date.now() + 3 * 3600_000).toISOString();
  const tables = (extra: Record<string, unknown>) => ({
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
    },
    reel_batch_outputs: [
      {
        id: "o1",
        batch_id: "b1",
        sequence: 1,
        hook_text: "Хук",
        object_path: "u/o1.mp4",
        publish_status: "none",
        scheduled_for: future,
        caption: null,
      },
    ],
    reel_batches: [{ id: "b1", lang: "ru", kind: "regular" }],
    reel_batch_assets: [{ batch_id: "b1", code_word: null, code_word_reward: null }],
    ...extra,
  });
  const enabled = {
    app_settings: { value: { offer_id: OFFER, offer_name: "Подключить аккаунт", enforce: true } },
  };

  function zernio() {
    const fn = vi.fn(
      async () =>
        new Response(JSON.stringify({ post: { _id: "p1", status: "scheduled", platforms: [] } }), {
          status: 201,
        }),
    );
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  it("доплата включена и не оплачена - в Zernio ничего не уходит, ролик остаётся в календаре", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({
      admin: fakeAdmin(tables({ ...enabled, account_addons: [] })) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    expect(res.scheduled).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("доплата оплачена - ставится как раньше", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const paid = [
      {
        platform: "instagram",
        zernio_account_id: "ig1",
        source: "lava",
        status: "active",
        expires_at: new Date(Date.now() + 86400_000).toISOString(),
      },
    ];
    const res = await autoScheduleFreshOutputs({
      admin: fakeAdmin(tables({ ...enabled, account_addons: paid })) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    expect(res.scheduled).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("доплата выключена (нет оффера) - как раньше, без доплаты", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({
      admin: fakeAdmin(
        tables({ app_settings: { value: { offer_id: null, enforce: false } } }),
      ) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    expect(res.scheduled).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("владелец - без доплаты", async () => {
    vi.stubEnv("ZERNIO_API_KEY", "k");
    const fetchMock = zernio();
    const { autoScheduleFreshOutputs } = await import("@/lib/auto-schedule.server");
    const res = await autoScheduleFreshOutputs({
      admin: fakeAdmin(
        tables({ ...enabled, account_addons: [], user_features: { is_admin: true } }),
      ) as never,
      userId: "u1",
      outputIds: ["o1"],
    });
    expect(res.scheduled).toBe(1);
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe("тексты доплаты", () => {
  it("цена 600 ₽ и $7.32, короткое тире, без длинного", () => {
    expect(ADDON_PRICE_RUB).toBe("600 ₽");
    expect(ADDON_PRICE_USD).toBe("$7.32");
    expect(ru.addons.payCta(ADDON_PRICE_RUB)).toBe("Оплатить автопубликацию - 600 ₽/мес");
    expect(en.addons.payCta(ADDON_PRICE_USD)).toBe("Pay for autoposting - $7.32/mo");
    const all =
      JSON.stringify(ru.addons) +
      ru.addons.hint("600 ₽") +
      ru.addons.grandfatheredUntil("1 декабря", "600 ₽");
    expect(all).not.toMatch(/[—–]/);
    expect(all).not.toMatch(/парти/i);
  });
});
