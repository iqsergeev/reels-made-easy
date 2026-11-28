import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/unpack.functions", () => ({
  getUnpack: vi.fn(),
  analyzeUnpack: vi.fn(),
  confirmUnpack: vi.fn(),
  saveUnpackDraft: vi.fn(async () => ({ ok: true })),
}));

/** Строка profiles для requireUnpack: меняем в тестах. */
let profileRow: Record<string, unknown> | null = null;
let profileError: { code?: string; message?: string } | null = null;
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: profileRow, error: profileError }) }),
      }),
    }),
  },
}));

import { UnpackBanner, UnpackGateCard, UnpackScreenView } from "@/components/cabinet/UnpackScreen";
import { LangProvider } from "@/lib/i18n";
import {
  EMPTY_UNPACK_ANSWERS,
  freshHooks,
  parseUnpackProfile,
  unpackAnswersReady,
  unpackBlocks,
  unpackDone,
  unpackPromptBlock,
  unpackRequiredError,
  type UnpackProfile,
} from "@/lib/unpack";
import { requireUnpack } from "@/lib/unpack.server";
import { briefHooksInput } from "@/lib/niche-hooks.server";
import { scenarioPrompt } from "@/lib/scenario-reels.server";
import { NICHE_HOOKS } from "@/lib/cabinet-content";
import type { UnpackState } from "@/lib/unpack.functions";

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

const PROFILE: UnpackProfile = {
  summary: "Ты риелтор в Казани и помогаешь семьям с первой квартирой в ипотеку.",
  direction: "Недвижимость, риелтор",
  positioning:
    "Для семей с детьми, которые боятся ипотеки, - сделка без переплат и нервов, в отличие от агентств-конвейеров.",
  idealClient: "Семья 28-35 лет, снимает жильё, ждёт второго ребёнка.",
  pains: ["боятся переплатить банку", "не понимают, с чего начать"],
  desires: ["въехать до осени"],
  objections: ["риелтор - лишние расходы"],
  triggers: ["рождение ребёнка"],
  language: ["отдаём за аренду как за ипотеку"],
  competitors: [{ name: "Крупные агентства", gap: "не ведут клиента лично" }],
  differentiators: ["лично веду до ключей"],
  voice: { tone: "спокойно и по-дружески", words: ["без нервов"], avoid: ["выгодное предложение"] },
  hookAngles: [
    "Ты платишь за аренду как за ипотеку - и вот почему",
    "3 ошибки семьи перед первой ипотекой",
  ],
  assumptions: [],
  generatedAt: "2026-11-28T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  profileRow = null;
  profileError = null;
});

describe("full unpacking is mandatory", () => {
  it("blocks only when the migration exists and the unpacking is not confirmed", () => {
    expect(unpackBlocks(null)).toBe(false);
    expect(unpackBlocks({ available: false, done: false })).toBe(false);
    expect(unpackBlocks({ available: true, done: true })).toBe(false);
    expect(unpackBlocks({ available: true, done: false })).toBe(true);
  });

  it("counts as done only with a confirmation and a usable profile", () => {
    expect(unpackDone({ unpack_completed_at: null, unpack_profile: PROFILE })).toBe(false);
    expect(
      unpackDone({ unpack_completed_at: "2026-11-28", unpack_profile: { summary: "x" } }),
    ).toBe(false);
    expect(unpackDone({ unpack_completed_at: "2026-11-28", unpack_profile: PROFILE })).toBe(true);
  });

  it("server gate: new builds and generation are refused without the unpacking", async () => {
    profileRow = { unpack_answers: null, unpack_profile: null, unpack_completed_at: null };
    const blocked = await requireUnpack("u1");
    expect(blocked).toEqual(unpackRequiredError("ru"));
    expect(blocked?.error).toMatch(/полную распаковку/);
  });

  it("server gate: passes after the unpacking", async () => {
    profileRow = {
      unpack_answers: null,
      unpack_profile: PROFILE,
      unpack_completed_at: "2026-11-28T10:00:00Z",
    };
    await expect(requireUnpack("u1")).resolves.toBeNull();
  });

  it("server gate: never blocks before the migration (missing column) - existing users keep working", async () => {
    profileError = { code: "42703", message: "column profiles.unpack_answers does not exist" };
    await expect(requireUnpack("u1")).resolves.toBeNull();
  });

  it("requires the main answers before analysis", () => {
    expect(unpackAnswersReady(EMPTY_UNPACK_ANSWERS)).toBe(false);
    expect(
      unpackAnswersReady({
        ...EMPTY_UNPACK_ANSWERS,
        about: "риелтор",
        audience: "семьи",
        pains: "боятся",
        desires: "квартира",
        difference: "лично",
      }),
    ).toBe(true);
  });

  it("drops a model answer without pains or positioning and never says «ниша»", () => {
    expect(parseUnpackProfile({ ...PROFILE, pains: [] })).toBeNull();
    expect(
      parseUnpackProfile({ ...PROFILE, direction: "ниша недвижимости" })!.direction,
    ).not.toMatch(/ниш/i);
    expect(parseUnpackProfile({ ...PROFILE, summary: "Тест — длинное тире" })!.summary).not.toMatch(
      /—/,
    );
  });
});

describe("hooks are personal and do not repeat", () => {
  it("prompts carry pains, audience language, difference and tone; no generic templates with unpacking", () => {
    const input = briefHooksInput(
      {
        niche: "realty",
        codeWord: "",
        product: "",
        audience: "",
        tone: "ty",
        notes: [],
        lang: "ru",
        unpack: PROFILE,
        avoid: ["Старый хук про ипотеку"],
      },
      5,
    );
    expect(input).toMatch(/боятся переплатить банку/);
    expect(input).toMatch(/«отдаём за аренду как за ипотеку»/);
    expect(input).toMatch(/лично веду до ключей/);
    expect(input).toMatch(/спокойно и по-дружески/);
    expect(input).toMatch(/Старый хук про ипотеку/);
    for (const generic of NICHE_HOOKS.realty.ru) expect(input).not.toContain(generic);
    const plain = briefHooksInput(
      {
        niche: "realty",
        codeWord: "",
        product: "",
        audience: "",
        tone: "ty",
        notes: [],
        lang: "ru",
      },
      5,
    );
    expect(plain).toContain(NICHE_HOOKS.realty.ru[0]!);
  });

  it("scenario prompt uses the unpacking and the hook history", () => {
    const text = scenarioPrompt(
      {
        niche: "realty",
        product: "",
        audience: "",
        tone: "ty",
        notes: [],
        lang: "ru",
        unpack: PROFILE,
        history: ["Был такой хук"],
      },
      "семья",
      [],
    );
    expect(text).toMatch(/Полная распаковка автора/);
    expect(text).toMatch(/Был такой хук/);
  });

  it("removes hooks this person already used, also with other case and punctuation, and fills from the reserve", () => {
    const out = freshHooks({
      candidates: ["Ипотека без нервов!", "Новый хук", "новый хук"],
      used: ["ипотека без нервов"],
      count: 3,
      reserve: ["Запас 1", "Запас 2"],
    });
    expect(out).toEqual(["Новый хук", "Запас 1", "Запас 2"]);
  });

  it("prompt block is empty without unpacking", () => {
    expect(unpackPromptBlock(null)).toBe("");
  });
});

const baseState: UnpackState = {
  ok: true,
  available: true,
  done: false,
  answers: { ...EMPTY_UNPACK_ANSWERS, about: "риелтор в Казани" },
  profile: null,
  completedAt: null,
};

describe("unpacking screen", () => {
  it("walks the steps: Next is disabled until the required answers are filled", () => {
    const onAnalyze = vi.fn();
    wrap(
      <UnpackScreenView
        state={baseState}
        busy={null}
        error={null}
        onAnalyze={onAnalyze}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Полная распаковка");
    expect(screen.getByText("Шаг 1 из 5")).toBeInTheDocument();
    const next = screen.getByTestId("unpack-next");
    expect(next).toBeDisabled();
    const audience = document.querySelector("textarea[name=audience]") as HTMLTextAreaElement;
    expect(audience.className).toMatch(/text-\[16px\]/);
    fireEvent.change(audience, { target: { value: "семьи с детьми" } });
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    expect(screen.getByTestId("unpack-step-title")).toHaveTextContent("Боли и желания");
    expect(document.body.textContent).not.toMatch(/ниш/i);
    expect(document.body.textContent).not.toMatch(/—/);
  });

  it("shows the result and asks to confirm it", () => {
    const onConfirm = vi.fn();
    wrap(
      <UnpackScreenView
        state={{ ...baseState, profile: PROFILE }}
        busy={null}
        error={null}
        onAnalyze={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByText("Вот как я тебя понял")).toBeInTheDocument();
    expect(screen.getByTestId("unpack-profile")).toHaveTextContent("боятся переплатить банку");
    fireEvent.click(screen.getByTestId("unpack-confirm"));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("banner and the blocked-build card lead to the unpacking", () => {
    const open = vi.fn();
    wrap(
      <>
        <UnpackBanner onOpen={open} autopilot />
        <UnpackGateCard onOpen={open} />
      </>,
    );
    expect(screen.getByTestId("unpack-banner")).toHaveTextContent("Сделай распаковку");
    expect(screen.getByTestId("unpack-banner")).toHaveTextContent(/Автопилот продолжает работать/);
    expect(screen.getByTestId("unpack-gate")).toHaveTextContent("Сначала полная распаковка");
    fireEvent.click(screen.getByTestId("unpack-banner-cta"));
    fireEvent.click(screen.getByTestId("unpack-gate-cta"));
    expect(open).toHaveBeenCalledTimes(2);
  });
});
