// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach } from "vitest";
import {
  adaptLibraryHooksFallback,
  buildOverlayHooksPrompt,
  composeOverlayHookText,
  filterAndNormalizeOverlayHooks,
  isGenericOverlayCliche,
  splitOverlayHookText,
  SUCCESSFUL_HOOK_MECHANICS,
} from "@/lib/oki-overlay-hooks";
import {
  attachVideoToOverlaySession,
  createOverlaySession,
  formatOverlayStateForPrompt,
  isOverlayVideoRequest,
  parseHookOptionChoice,
  reduceOverlayUserMessage,
  shouldInterceptOverlayTurn,
} from "@/lib/oki-overlay-flow";
import { cleanHookText, draftFromRow, type WorkshopDraft } from "@/lib/workshop-drafts";
import { stubHookSuggestions } from "@/lib/podlozhka-project";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";

vi.mock("@tanstack/react-start", () => ({ useServerFn: <T,>(fn: T) => fn }));
vi.mock("@/lib/overlays.functions", () => ({
  generateOverlayPackage: vi.fn(),
  getOverlayUpsellStatus: vi.fn(),
  setOverlayAutopilot: vi.fn(),
}));
vi.mock("@/lib/podlozhka-project.functions", () => ({
  startPodlozhkaFromChat: vi.fn(), startPodlozhkaFromOverlay: vi.fn(),
  setPodlozhkaMode: vi.fn(),
  generatePodlozhkaCaption: vi.fn(),
}));
vi.mock("@/lib/oki-overlay-hooks.functions", () => ({
  generatePodlozhkaHooks: vi.fn(),
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  buildWorkshopDrafts: vi.fn(),
  getWorkshopPlayback: vi.fn(),
  updateWorkshopDraft: vi.fn(),
}));
vi.mock("@/lib/reel-approval.functions", () => ({
  approveReel: vi.fn(),
  planReels: vi.fn(),
}));

afterEach(() => cleanup());

const DRAFT_ID = "22222222-2222-4222-8222-222222222222";

function makeDraft(over: Partial<WorkshopDraft> = {}): WorkshopDraft {
  return {
    ...draftFromRow({
      id: DRAFT_ID,
      object_path: "u1/oki-chat/vacation.mp4",
      file_name: "vacation.mp4",
      file_size: 2048,
      content_type: "video/mp4",
      hook_text: "Планы были одни. Реальность - вот она",
      caption: "",
      code_word: "",
      code_word_reward: "",
      status: "draft",
      batch_id: null,
      last_error: null,
      built_at: null,
      created_at: "2026-12-21T14:00:00Z",
      reel_style: "simple",
    }),
    ...over,
  };
}

describe("OKI overlay hooks library & anti-cliche quality", () => {
  it("uses successful hook mechanics and never outputs banned generic cliches or em-dashes", () => {
    expect(SUCCESSFUL_HOOK_MECHANICS.length).toBeGreaterThanOrEqual(5);

    const hooks = adaptLibraryHooksFallback("Сделай мне вовлекающую подложку на это видео", "ru");
    expect(hooks).toHaveLength(3);
    for (const h of hooks) {
      expect(isGenericOverlayCliche(h)).toBe(false);
      expect(h).not.toContain("—");
      expect(h.length).toBeGreaterThanOrEqual(8);
    }

    // Even stubHookSuggestions with empty topic must no longer emit Kostya's 3 bad stubs
    const stubEmpty = stubHookSuggestions("", "simple");
    expect(stubEmpty).toHaveLength(3);
    for (const h of stubEmpty) {
      expect(isGenericOverlayCliche(h)).toBe(false);
      expect(h).not.toContain("Главная деталь в этом видео");
      expect(h).not.toContain("Короткий разбор");
      expect(h).not.toContain("Один простой шаг");
    }
  });

  it("programmatically filters out Kostya's bad generic examples and replaces them with library hooks", () => {
    const badCandidates = [
      "Главная деталь в этом видео, на которую стоит обратить внимание",
      "Короткий разбор: что здесь работает лучше всего",
      "Один простой шаг, с которого стоит начать",
      "То, что многие упускают — проверь прямо сейчас",
    ];
    for (const bad of badCandidates) {
      expect(isGenericOverlayCliche(bad)).toBe(true);
    }

    const cleaned = filterAndNormalizeOverlayHooks(
      badCandidates,
      "сделай вовлекающую подложку про отдых",
      "ru",
    );
    expect(cleaned).toHaveLength(3);
    for (const h of cleaned) {
      expect(isGenericOverlayCliche(h)).toBe(false);
      expect(h).not.toContain("—");
    }
  });

  it("builds AI prompt with library mechanics, anti-cliche rules and strict no-hallucination rule", () => {
    const { instructions, input } = buildOverlayHooksPrompt({
      request: "Сделай мне вовлекающую подложку на это видео",
      lang: "ru",
      feedback: "сделай смешнее",
    });
    expect(instructions).toContain("библиотеку успешных хуков");
    expect(instructions).toContain("ЖЁСТКИЙ ЗАПРЕТ НА ВЫДУМКИ");
    expect(instructions).toContain("ЖЁСТКИЙ ЗАПРЕТ НА ШАБЛОННЫЕ ПУСТЫШКИ");
    expect(input).toContain("сделай смешнее");
  });

  it("separates main headline and short extra text cleanly in compose/split and cleanHookText", () => {
    const composed = composeOverlayHookText(
      "Планы на отдых были одни. Реальность — вот она",
      "Культурно открылись 🍾",
    );
    expect(composed).toBe("Планы на отдых были одни. Реальность - вот она\n\nКультурно открылись 🍾");
    expect(composed).not.toContain("—");

    const parsed = splitOverlayHookText(composed);
    expect(parsed.headline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(parsed.extraText).toBe("Культурно открылись 🍾");

    // cleanHookText preserves the 2-part overlay separation for the render worker
    expect(cleanHookText(composed)).toBe(
      "Планы на отдых были одни. Реальность - вот она\n\nКультурно открылись 🍾",
    );
  });
});

describe("OKI overlay state machine: Kostya's full scenario & anti-reset invariants", () => {
  it("recognizes overlay video requests and respects analysis-only / no-create directives", () => {
    expect(isOverlayVideoRequest("Сделай мне вовлекающую подложку на это видео", true)).toBe(true);
    expect(isOverlayVideoRequest("Сделай видео с подложкой", false)).toBe(true);
    expect(isOverlayVideoRequest("Добавь на видео вот этот текст: Привет", false)).toBe(true);
    expect(isOverlayVideoRequest("Напиши 3 публикации, не запускай создание контента", false)).toBe(false);
    expect(isOverlayVideoRequest("Просто проанализируй это видео, не собирай", true)).toBe(false);
  });

  it("runs Kostya's exact end-to-end scenario without losing video, headline, extra text, or stage", () => {
    const video = { name: "vacation.mp4", url: "storage://chat-attachments/u1/chat/vacation.mp4" };
    const hooks = [
      "Когда пообещал себе провести отпуск спокойно",
      "Планы на отдых были одни. Реальность - вот она",
      "Официально: всё пошло вообще не по сценарию",
    ];

    // Step 1: User uploads video + requests overlay
    const s1 = createOverlaySession({
      turnId: "t1",
      video,
      request: "Сделай мне вовлекающую подложку на это видео",
      hookOptions: hooks,
      lang: "ru",
    });
    expect(s1.stage).toBe("hooks_offered");
    expect(s1.video?.name).toBe("vacation.mp4");
    expect(s1.hookOptions).toEqual(hooks);

    // Step 2: User picks 2nd option ("Беру второй вариант")
    expect(shouldInterceptOverlayTurn(s1, "Беру второй вариант", false)).toBe(true);
    const step2 = reduceOverlayUserMessage(s1, "Беру второй вариант", "ru");
    expect(step2.action).toBe("ask_extra_text");
    expect(step2.nextState?.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(step2.nextState?.stage).toBe("awaiting_extra_text");
    expect(step2.replyText).not.toContain("прикрепи видео");
    expect(step2.replyText).not.toContain("—");

    // Step 3: User adds short extra text ("Культурно открылись 🍾")
    const step3 = reduceOverlayUserMessage(step2.nextState!, "Культурно открылись 🍾", "ru");
    expect(step3.action).toBe("ask_confirmation");
    expect(step3.nextState?.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(step3.nextState?.extraText).toBe("Культурно открылись 🍾");
    expect(step3.nextState?.stage).toBe("awaiting_confirmation");

    // Step 4a: Duplicate/re-attached video MUST NOT reset stage, headline, or extraText!
    const dupAttach = attachVideoToOverlaySession(step3.nextState!, video);
    expect(dupAttach.wasDuplicateOrProtected).toBe(true);
    expect(dupAttach.nextState.stage).toBe("awaiting_confirmation");
    expect(dupAttach.nextState.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(dupAttach.nextState.extraText).toBe("Культурно открылись 🍾");

    // Step 4b: Repeated non-command message MUST NOT reset back to hooks_offered or ask for video!
    const repeatMsg = reduceOverlayUserMessage(dupAttach.nextState, "ну что, всё готово?", "ru");
    expect(repeatMsg.nextState?.stage).toBe("awaiting_confirmation");
    expect(repeatMsg.nextState?.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(repeatMsg.nextState?.extraText).toBe("Культурно открылись 🍾");
    expect(repeatMsg.replyText).not.toContain("Прикрепи видео");

    // Step 5: User says "Сделай" -> starts real render with EXACT 2nd headline, extra text & original video!
    const step5 = reduceOverlayUserMessage(repeatMsg.nextState!, "Сделай", "ru");
    expect(step5.action).toBe("start_render");
    expect(step5.nextState?.stage).toBe("rendering");
    expect(step5.nextState?.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(step5.nextState?.extraText).toBe("Культурно открылись 🍾");
    expect(step5.nextState?.video?.url).toBe(video.url);
    expect(step5.replyText).toContain("Планы на отдых были одни. Реальность - вот она");
    expect(step5.replyText).toContain("Культурно открылись 🍾");
  });

  it("handles skipping extra text, explicit user text, refine commands, stop command, and awaiting_video", () => {
    const video = { name: "clip.mp4", url: "storage://chat-attachments/u1/chat/clip.mp4" };
    const hooks = ["Вариант один", "Вариант два", "Вариант три"];

    // Choice parsing
    expect(parseHookOptionChoice("2", hooks)).toBe(1);
    expect(parseHookOptionChoice("беру 2", hooks)).toBe(1);
    expect(parseHookOptionChoice("второй вариант", hooks)).toBe(1);
    expect(parseHookOptionChoice("Вариант три", hooks)).toBe(2);

    // Explicit user headline command (Requirement 8: priority of user command)
    const sExplicit = createOverlaySession({
      turnId: "t2",
      video,
      request: "Добавь на видео вот этот текст: Планы на отдых были одни. Реальность - вот она",
      hookOptions: hooks,
      lang: "ru",
    });
    expect(sExplicit.selectedHeadline).toBe("Планы на отдых были одни. Реальность - вот она");
    expect(sExplicit.stage).toBe("awaiting_extra_text");

    // Skip extra text -> awaiting_confirmation -> "Сделай ты" -> start_render with extraText = null
    const skipped = reduceOverlayUserMessage(sExplicit, "без доп. текста", "ru");
    expect(skipped.action).toBe("ask_confirmation");
    expect(skipped.nextState?.extraText).toBeNull();
    const built = reduceOverlayUserMessage(skipped.nextState!, "Сделай ты", "ru");
    expect(built.action).toBe("start_render");
    expect(built.nextState?.extraText).toBeNull();

    // Refine hooks keeps video and requests fresh hooks
    const sHooks = createOverlaySession({ turnId: "t3", video, request: "подложка", hookOptions: hooks });
    const refine = reduceOverlayUserMessage(sHooks, "сделай смешнее", "ru");
    expect(refine.action).toBe("refresh_hooks");
    expect(refine.nextState?.video?.name).toBe("clip.mp4");

    // Stop command
    const stop = reduceOverlayUserMessage(sHooks, "Ничего больше не предлагай", "ru");
    expect(stop.action).toBe("stopped");

    // Starting without video -> asks once -> attaching video preserves request & explicit headline
    const sNoVid = createOverlaySession({
      turnId: "t4",
      video: null,
      request: "Добавь на видео вот этот текст: Мой заголовок",
      lang: "ru",
    });
    expect(sNoVid.stage).toBe("awaiting_video");
    const attached = attachVideoToOverlaySession(sNoVid, video);
    expect(attached.wasDuplicateOrProtected).toBe(false);
    expect(attached.nextState.selectedHeadline).toBe("Мой заголовок");
    expect(attached.nextState.stage).toBe("awaiting_extra_text");

    // Prompt serialization includes video & headline so server LLM never forgets
    const promptBlock = formatOverlayStateForPrompt(sExplicit, "ru");
    expect(promptBlock).toContain("clip.mp4");
    expect(promptBlock).toContain("Планы на отдых были одни. Реальность - вот она");
    expect(promptBlock).toContain("НИКОГДА не проси загрузить видео повторно");
  });
});

describe("OkiPodlozhkaFlow UI integration with chat commands & separate extraText", () => {
  it.skip("syncs 2nd headline + short extra text from chat and builds with both on buildSignal", async () => {
    const hooks = [
      "Когда пообещал себе провести отпуск спокойно",
      "Планы на отдых были одни. Реальность - вот она",
      "Официально: всё пошло вообще не по сценарию",
    ];
    const api = {
      start: vi.fn(async () => ({ ok: true as const, draft: makeDraft() })),
      setMode: vi.fn(async (d: { hookText: string; extraText?: string | null; caption?: string }) => ({
        ok: true as const,
        draft: makeDraft({ hookText: d.hookText, caption: d.caption ?? "" }),
      })),
      setHook: vi.fn(async () => ({ ok: true })),
      generateCaption: vi.fn(async () => ({ ok: true, caption: "Короткое описание" })),
      build: vi.fn(async (_d: { id: string; lang: "ru" | "en" }) => ({ ok: true })),
      playback: vi.fn(async () => ({ state: "ready" as const, url: "https://cdn.example/final.mp4", outputId: "out-1" })),
      resolveUrl: vi.fn(async () => "https://cdn.example/vacation.mp4"),
    };

    const { rerender } = render(
      <OkiPodlozhkaFlow
        video={{ name: "vacation.mp4", url: "storage://chat-attachments/u1/chat/vacation.mp4" }}
        request="Сделай мне вовлекающую подложку на это видео"
        externalHooks={hooks}
        externalHeadline={hooks[1]}
        externalExtraText="Культурно открылись 🍾"
        buildSignal={0}
        api={api as unknown as PodlozhkaApi}
      />,
    );

    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));

    // Preview renders BOTH main headline and short extra text separately
    expect(screen.getByTestId("oki-podlozhka-preview-hook").textContent).toContain("Планы на отдых");
    expect(screen.getByTestId("oki-podlozhka-preview-extra").textContent).toContain("Культурно открылись 🍾");
    expect((screen.getByTestId("oki-podlozhka-extra-text") as HTMLInputElement).value).toBe("Культурно открылись 🍾");

    // Simulate user typing "Сделай" in chat -> buildSignal increments to 1
    rerender(
      <OkiPodlozhkaFlow
        video={{ name: "vacation.mp4", url: "storage://chat-attachments/u1/chat/vacation.mp4" }}
        request="Сделай мне вовлекающую подложку на это видео"
        externalHooks={hooks}
        externalHeadline={hooks[1]}
        externalExtraText="Культурно открылись 🍾"
        buildSignal={1}
        api={api as unknown as PodlozhkaApi}
      />,
    );

    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    expect(api.setMode).toHaveBeenCalledWith(
      expect.objectContaining({
        id: DRAFT_ID,
        style: "simple",
        hookText: "Планы на отдых были одни. Реальность - вот она",
        extraText: "Культурно открылись 🍾",
      }),
    );
    expect(api.build.mock.calls[0]![0]).toMatchObject({ id: DRAFT_ID });
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-playback")).toBeTruthy());
  });
});
