import { EMPTY_PRODUCTION_TEXT_NOTE, manualScenarioBriefError, preparedWorkshopStoryBrief, productionTextBriefInput } from "@/lib/production-text-brief";
import { ProductionTextSource } from "./ProductionTextSource";
import type { ChatAccount } from "@/lib/chat-account";
import { selectedProductionAccount } from "@/lib/production-author-copy";
import { CONFIRMED_AUTHOR_SOURCE } from "./ProductionAuthorPicker";
import { ProductionVideoMemory } from "./ProductionVideoMemory";
import { isPlanLimitError } from "@/lib/plan-limit";
import { PlanLimitDialog } from "./PlanLimitCard";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Bot,
  Check,
  Film,
  FileText,
  Hammer,
  Lock,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { cleanSubtype, type Brief } from "@/lib/cabinet-content";
import {
  CODE_WORD_MAX,
  CODE_WORD_REWARD_MAX,
  HOOK_TEXT_MAX,
  hookForVideo,
  optionalCodeWord,
  reelCaption,
} from "@/lib/hook-text";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { SCENARIO_TEXT_MAX, splitScenarioText } from "@/lib/scenario-samples";
import { reviewedWorkshopScenario, type ReviewedWorkshopScenario } from "@/lib/workshop-scenario-review";
import {
  getWorkshopScenario,
  makeScenarioDrafts,
  regenerateScenarioDraft,
  setWorkshopScenario,
} from "@/lib/scenario-samples.functions";
import { generateHookPreview } from "@/lib/hook-preview.functions";
import type { ReachBacking } from "@/lib/reach-section.functions";
import {
  addWorkshopDrafts,
  buildWorkshopDrafts,
  deleteWorkshopDraft,
  fillWorkshopDrafts,
  listWorkshopDrafts,
  updateWorkshopDraft,
} from "@/lib/workshop-drafts.functions";
import {
  HOOK_VARIANTS_PER_BACKING,
  WORKSHOP_ADD_MAX,
  WORKSHOP_DRAFTS_MAX,
  draftReady,
  retargetCaption,
  splitHookVariants,
  visibleDrafts,
  type WorkshopDraft,
} from "@/lib/workshop-drafts";
import { UPLOAD_MAX } from "@/lib/upload-limits";
import type { CabinetBatch, CabinetCalendarItem } from "@/lib/cabinet.functions";
import { workshopReels } from "@/lib/workshop-stages";
import { failedDrafts as failedDraftList, resumableDraftIds } from "@/lib/workshop-resume";
import { Switch } from "@/components/ui/switch";
import { ScenarioReaderButton } from "./ScenarioReaderButton";
import { BackingThumb } from "./BackingThumb";
import {
  WorkshopReelsList,
  type WorkshopApprove,
  type WorkshopSaveCaption,
} from "./WorkshopReelsList";
import { useKeywordBotCovers } from "./keyword-bots/words-context";
import { HookModeSwitch } from "./HookModeSwitch";
import { NativeBackingWizard } from "./NativeBackingWizard";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { TextStyleControls } from "./TextStyleControls";
import { DEFAULT_TEXT_POSITION, resolveTextStyle, serializeTextStyle, type TextStyle, type TextStyleMode } from "@/lib/text-style";
import { samplePreviewText, type WorkshopDraftFocus } from "@/lib/podlozhka-project";
import { readScenarioUnbound, writeScenarioUnbound } from "@/lib/scenario-unbound";
import { WORKSHOP_STORY_IDEAS, workshopStoryIdea, type WorkshopStoryIdea } from "@/lib/workshop-story-ideas";

/**
 * «Цех» - заготовки, которые ещё не собраны (0054): подложка, текст на видео, описание,
 * кодовое слово и то, что получит подписчик. «Собрать ролик» ставит их в обычную очередь
 * сборки, готовый ролик попадает в «Мой контент». Собранные заготовки, автосборка и старые
 * ролики в «Цехе» не показываются (1.164): всё готовое - в «Моём контенте».
 */
export function WorkshopDrafts({
  backings,
  brief,
  activeBatches,
  retrySignal = 0,
  onQueued,
  onOpenPlan,
  onOpenUnpack,
  backingsSlot,
  selected,
  useAllBackings = false,
  onUseAllBackings,
  autoBackings = false,
  onAutoBackings,
  autoBackingsBusy = false,
  onMade,
  batches = [],
  items = [],
  onApprove,
  onSaveCaption,
  captionEditable = true,
  autoApprove,
  onOpenLibrary,
  onOpenMediaplan,
  demoRemaining,
  active = true,
  onBusyChange,
  authorAccounts,
  focusDraft,
  onFocusDraftClose,
  nativeWizard,
  nativeBackingsSlot,
  // С 1.436 черновиков нет: «Собрать» всегда сразу собирает, флаг остался только в пропсах для совместимости.
  autoAccept: _autoAccept = false,
}: {
  backings: readonly ReachBacking[];
  brief: Brief;
  authorAccounts?: readonly ChatAccount[];
  nativeWizard?: { ownerId: string; show: boolean } | undefined;
  nativeBackingsSlot?: ReactNode;
  focusDraft?: WorkshopDraftFocus | null | undefined;
  onFocusDraftClose?: (() => void) | undefined;
  /** Сколько партий сейчас в работе: меняется - перечитываем статусы заготовок. */
  activeBatches: number;
  /** «Повторить» в полосе сборки: при каждом увеличении снова собираем заготовки после сбоя. */
  retrySignal?: number;
  onQueued: () => void;
  /** Демо закончилось - кнопка «Оформить подписку» рядом с ошибкой сборки. */
  onOpenPlan?: (() => void) | undefined;
  /** Сценарные закрыты без «Распаковки» - кнопка ведёт в этот раздел. */
  onOpenUnpack?: (() => void) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
  /** Шаг 1: блок «Подложки для видео» (загрузка и выбор галочкой). */
  backingsSlot?: ReactNode;
  /** Отмеченные подложки - из них шаг 2 делает заготовки. */
  selected: readonly ReachBacking[];
  /** Тумблер «Сделать со всеми подложками». */
  useAllBackings?: boolean;
  onUseAllBackings?: ((on: boolean) => void) | undefined;
  /** Тумблер «Делать все подложки на автопилоте» (profiles.autopilot_accept_backings): пока включён, «Сделать со всеми подложками» применяется сам. */
  autoBackings?: boolean;
  onAutoBackings?: ((on: boolean) => void) | undefined;
  autoBackingsBusy?: boolean;
  /** Заготовки сделаны - снять отметки с подложек, из которых они собраны (пути подложек). */
  onMade?: ((paths: string[]) => void) | undefined;
  /** Сколько роликов ещё доступно в демо; без значения - подписка, лимит только технический. */
  demoRemaining?: number | undefined;
  /**
   * Экран «Цеха» сейчас открыт. Компонент живёт в кабинете всё время после первого входа в «Цех»
   * (скрытый, когда человек на другой странице), поэтому заготовки, отметки и идущая сборка
   * не теряются при переходах. Закреплённая кнопка сборки показывается только на открытом экране.
   */
  active?: boolean;
  /** Идёт загрузка списка или сборка: для индикатора у пункта «Цех» в меню. */
  onBusyChange?: ((busy: boolean) => void) | undefined;
  /**
   * Флаг автопилота «Автоматически принимать подложки без подтверждения» (0068).
   * Включён - «Собрать» сразу отправляет новые черновики в сборку, как раньше.
   * Выключен (по умолчанию) - сначала черновики с редактируемым текстом на видео, сборка только по «Подтвердить и собрать».
   */
  autoAccept?: boolean | undefined;
  /** Партии в работе (очередь / монтаж) - для карточек «Производится». */
  batches?: readonly CabinetBatch[];
  /** Собранные ролики кабинета - для карточек «Ждёт проверки» и строки «ушло в Библиотеку». */
  items?: readonly CabinetCalendarItem[];
  /** «Подтвердить»: ролик уходит в «Мой контент» без публикации (approveReel). */
  onApprove?: WorkshopApprove | undefined;
  /** Правка описания готового ролика. */
  onSaveCaption?: WorkshopSaveCaption | undefined;
  captionEditable?: boolean;
  /** Переключатель «Автоподтверждение». Без него (до миграции 0061) не показываем. */
  autoApprove?: { enabled: boolean; onChange: (on: boolean) => Promise<boolean> } | undefined;
  onOpenLibrary?: (() => void) | undefined;
}) {
  const t = useT();
  const w = t.workshop;
  const f = t.workshopFlow;
  const { lang } = useLang();
  const list = useServerFn(listWorkshopDrafts);
  const add = useServerFn(addWorkshopDrafts);
  const build = useServerFn(buildWorkshopDrafts);
  const generate = useServerFn(generateHookPreview);
  const fill = useServerFn(fillWorkshopDrafts);
  const loadScenario = useServerFn(getWorkshopScenario);
  const saveScenario = useServerFn(setWorkshopScenario);
  const makeScenario = useServerFn(makeScenarioDrafts);

  /** Подтверждённые в этой сессии: карточка остаётся с пометкой «В библиотеке» и ссылкой. */
  const [justApproved, setJustApproved] = useState<ReadonlySet<string>>(() => new Set());
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoError, setAutoError] = useState(false);
  const [drafts, setDrafts] = useState<WorkshopDraft[] | null>(null);
  const [state, setState] = useState<"ok" | "load" | "not_ready">("ok");
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeStage, setNativeStage] = useState<1 | 2 | 3>(1);
  const [nativeReviewIds, setNativeReviewIds] = useState<string[]>([]);
  const [building, setBuilding] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [queuedNote, setQueuedNote] = useState(0);
  const [needPlan, setNeedPlan] = useState(false);
  /** Почему «Подтвердить и собрать» не сработало у конкретного черновика (id -> короткая причина). */
  const [refusals, setRefusals] = useState<Readonly<Record<string, string>>>({});
  const [filling, setFilling] = useState(false);
  const [making, setMaking] = useState(false);
  const collecting = useRef(false);
  const creationRequest = useRef<{ scope: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [textWrites, setTextWrites] = useState<ReadonlySet<string>>(() => new Set());
  const trackTextWrite = useCallback((id: string, pending: boolean) => {
    setTextWrites((current) => {
      const next = new Set(current);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const [makeError, setMakeError] = useState("");
  /** Что делает «Собрать» прямо сейчас: пишет тексты или отправляет в сборку. */
  const [phase, setPhase] = useState<"idle" | "writing" | "sending">("idle");
  /** Подложки, для которых пишутся тексты: сразу видны в списке как «Производится». */
  const [pendingPicks, setPendingPicks] = useState<ReachBacking[]>([]);
  /** Панель «Черновики» (1.297): открывается кнопкой в шаге 1, сама - после «Сгенерировать хуки». */
  const reviewSources = useRef(new Map<string, string>());
  const reviewEdits = useRef(new Map<string, ReviewEdit>());
  const [reviewIds, setReviewIds] = useState<string[] | null>(null);
  const textStep = useRef<HTMLDivElement>(null);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [focusLoad, setFocusLoad] = useState<{
    request: WorkshopDraftFocus; state: "ready" | "unavailable";
  } | null>(null);
  const [focusSource, setFocusSource] = useState<{
    request: WorkshopDraftFocus; source: string; note: import("@/lib/production-text-brief").ProductionTextNote;
  } | null>(null);
  const focusing = active && Boolean(focusDraft);
  /** Сколько черновиков только что сделано и ждут проверки текста (без автопринятия). */
  const [reviewNote, setReviewNote] = useState(0);
  const [preparedReview, setPreparedReview] = useState(false);
  const [storyIdea, setStoryIdea] = useState<WorkshopStoryIdea>(WORKSHOP_STORY_IDEAS[0]);
  const [previewIdx, setPreviewIdx] = useState(0);
  const fillTries = useRef(0);
  /** Сколько роликов собрать за один раз: null - все отмеченные (в пределах лимита). */
  const [wantedCount, setWantedCount] = useState<number | null>(null);
  /** Сохранение правок открытых карточек перед общей сборкой: id заготовки -> «дописать то, что ещё не ушло». */
  const flushers = useRef(new Map<string, () => Promise<void>>());
  const scenarioApprovals = useRef(new Map<string, () => ReviewedWorkshopScenario | null>());
  // Сценарные ролики: открываются после подтверждённого профиля в «Распаковке».
  const [scenarioSamples, setScenarioSamples] = useState<"loading" | "ready" | "unavailable">("loading");
  const [scenarioAvailable, setScenarioAvailable] = useState(false);
  const [scenarioUnpacked, setScenarioUnpacked] = useState(false);
  const [scenarioOn, setScenarioOn] = useState(false);
  // Выбор для одного Instagram не изменяет общий переключатель автопилота.
  const [scopedScenarioOn, setScopedScenarioOn] = useState<boolean | null>(null);
  const [scenarioUnbound, setScenarioUnbound] = useState(false);
  /** Профиль из экспресс-распаковки - черновик: сценарии идут с припиской про нишу. */
  const [scenarioDraft, setScenarioDraft] = useState(false);
  const [scenarioKit, setScenarioKit] = useState(false);
  /** Окно «Сценарные ролики - после «Базы знаний о тебе»»: открывается нажатием на закрытый «Сценарный» с замочком. */
  const [scenarioLockOpen, setScenarioLockOpen] = useState(false);
  /** Варианты хуков на отмеченные подложки: после «Сгенерировать хуки», до сборки. */
  const [hookChoices, setHookChoices] = useState<HookChoice[] | null>(null);
  const [memorySource, setMemorySource] = useState("");
  const [memoryNote, setMemoryNote] = useState({ source: "", value: EMPTY_PRODUCTION_TEXT_NOTE });
  const [choiceScope, setChoiceScope] = useState("");
  const [memoryHooks, setMemoryHooks] = useState<{ source: string; pickedKey: string; texts: string[] } | null>(null);
  const activeMemorySource = memorySource === CONFIRMED_AUTHOR_SOURCE
    ? memorySource
    : selectedProductionAccount(authorAccounts ?? [], memorySource)?.id ?? "";
  const accountId = authorAccounts === undefined ? undefined
    : activeMemorySource && activeMemorySource !== CONFIRMED_AUTHOR_SOURCE ? activeMemorySource : null;
  const note = memoryNote.source === activeMemorySource ? memoryNote.value : EMPTY_PRODUCTION_TEXT_NOTE;
  const scopedInstagram = typeof accountId === "string";
  const manualScenario = accountId === null && !activeMemorySource;
  // Guided scenarios can use the exact account report or ready text without a
  // topic form, saved knowledge base about you, sample-library readiness or a browser opt-in.
  // Explicit use of Personal Memory stays on its existing path.
  const guided = authorAccounts !== undefined;
  const preparedStoryMode = guided && (scopedInstagram || manualScenario);
  const canChooseScenario = scenarioAvailable || preparedStoryMode;
  const localScenarioChoice = guided;
  const profile = selectedProductionAccount(authorAccounts ?? [], accountId ?? "");
  const scenarioPicked = canChooseScenario && (localScenarioChoice ? scopedScenarioOn ?? scenarioOn : scenarioOn);
  const requestScope = useRef(activeMemorySource);
  requestScope.current = activeMemorySource;
  const currentHookChoices = choiceScope === activeMemorySource ? hookChoices : null;
  const changeMemorySource = (source: string) => {
    setMemorySource(source);
    setMemoryNote({ source, value: EMPTY_PRODUCTION_TEXT_NOTE });
    setStoryIdea(WORKSHOP_STORY_IDEAS[0]);
    setScopedScenarioOn(null);
    setHookChoices(null);
    setMakeError("");
  };
  useEffect(() => {
    if (memorySource && !activeMemorySource) {
      setMemorySource("");
      setMemoryNote({ source: "", value: EMPTY_PRODUCTION_TEXT_NOTE });
    }
  }, [memorySource, activeMemorySource]);

  /** Вид текста на ролике (фон и выравнивание) - свой для простого и сценарного режима; нет - прежний вид. */
  const [textStyles, setTextStyles] = useState<Partial<Record<TextStyleMode, TextStyle>>>({});

  useEffect(() => {
    let alive = true;
    loadScenario()
      .then((res) => {
        if (!alive) return;
        setScenarioSamples(res.samplesOk ? "ready" : "unavailable");
        const unbound = readScenarioUnbound() && res.samplesOk;
        setScenarioUnbound(unbound && !res.unpacked);
        setScenarioAvailable(res.available || unbound);
        setScenarioUnpacked(res.unpacked);
        setScenarioDraft(Boolean(res.unpacked && res.draft));
        setScenarioKit(Boolean(res.unpacked && res.draft && res.kit));
        setScenarioOn((res.available || unbound) && (res.enabled || unbound));
      })
      .catch(() => {
        if (alive) setScenarioSamples("unavailable");
      });
    return () => {
      alive = false;
    };
  }, [loadScenario]);

  const toggleScenario = (next: boolean) => {
    if (localScenarioChoice) {
      setScopedScenarioOn(next);
      return;
    }
    setScenarioOn(next);
    void saveScenario({ data: { enabled: next } }).catch(() => undefined);
  };

  const reload = useCallback(async () => {
    try {
      const res = await list();
      if (res.ok) {
        setDrafts(res.drafts);
        setState("ok");
      } else setState(res.error);
    } catch {
      setState("load");
    }
  }, [list]);

  useEffect(() => {
    if (!focusing) void reload();
  }, [reload, activeBatches, focusing]);

  useEffect(() => {
    if (!active || !focusDraft) return;
    let alive = true;
    setDraftsOpen(false);
    // This is a navigation handoff, never a generation request. Re-read the owner's list
    // after the chat mutation; a missing/already submitted ID must never open a neighbour.
    void Promise.resolve().then(() => list()).then((res) => {
      if (!alive) return;
      if (res.ok) {
        setDrafts(res.drafts);
        setState("ok");
      }
      setFocusLoad({ request: focusDraft, state: res.ok ? "ready" : "unavailable" });
    }).catch(() => { if (alive) setFocusLoad({ request: focusDraft, state: "unavailable" }); });
    return () => { alive = false; };
  }, [active, focusDraft, list]);

  /** Кодовое слово, оффер и описание подбираются сами - и у новых, и у прежних заготовок (только пустые поля). */
  const runFill = useCallback(async () => {
    setFilling(true);
    try {
      const res = await fill({
        data: {
          niche: brief.niche || null,
          nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
          codeWord: brief.codeWordMode === "none" ? "" : optionalCodeWord(brief.codeWord),
          product: brief.product.slice(0, 200),
          audience: brief.audience.slice(0, 200),
          tone: brief.tone,
          notes: brief.notes.slice(0, 5).map((n) => n.slice(0, 300)),
          about: brief.about.slice(0, 600),
          lang,
        },
      });
      if (res.ok) setDrafts(res.drafts);
    } catch {
      // Не вышло - поля остаются пустыми, их можно заполнить руками.
    } finally {
      setFilling(false);
    }
  }, [fill, brief, lang]);
  const hasPendingFill = Boolean(drafts?.some((d) => d.autofillPending));
  useEffect(() => {
    if (focusing || scopedInstagram || !hasPendingFill || filling || fillTries.current >= 4) return;
    fillTries.current += 1;
    void runFill();
  }, [hasPendingFill, filling, runFill, scopedInstagram, focusing]);

  // Пока что-то собирается, раз в 20 секунд сверяем статусы (как обновляется «Сейчас в работе»).
  const hasBuilding = Boolean(drafts?.some((d) => d.status === "building"));
  useEffect(() => {
    if (!hasBuilding) return;
    const id = window.setInterval(() => void reload(), 20000);
    return () => window.clearInterval(id);
  }, [hasBuilding, reload]);

  const byPath = useMemo(() => new Map(backings.map((b) => [b.path, b])), [backings]);
  const shown = useMemo(() => visibleDrafts(drafts ?? [], Date.now()), [drafts]);
  // Заготовки с пометкой «нажато Собрать» уже в пути: в «Производится», а не в «Текстах без сборки».
  const pending = shown.filter((d) => d.status !== "built" && (!d.buildRequested || d.style === "scenario"));
  const ready = pending.filter(draftReady);
  const plainReady = ready.filter((draft) => draft.style !== "scenario");

  // «Повторить» из полосы сборки (1.172): сверяем статусы и собираем заготовки, которые не собрались.
  const retryDone = useRef(retrySignal);
  useEffect(() => {
    if (!retrySignal || retrySignal === retryDone.current) return;
    retryDone.current = retrySignal;
    void (async () => {
      let fresh = drafts ?? [];
      try {
        const res = await list();
        if (res.ok) {
          setDrafts(res.drafts);
          fresh = res.drafts;
        }
      } catch {
        // берём то, что уже на экране
      }
      const again = fresh
        .filter((d) => d.style !== "scenario" && d.status === "draft" && d.failed && draftReady(d) && !d.nativeReview && !nativeReviewIds.includes(d.id))
        .map((d) => d.id);
      if (again.length) void runBuild(again);
      else setDraftsOpen(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retrySignal]);

  const runBuild = async (ids: string[], approvedScenarios?: Record<string, ReviewedWorkshopScenario>) => {
    setBuilding(ids);
    setError("");
    setNeedPlan(false);
    setRefusals((cur) => {
      const next = { ...cur };
      for (const id of ids) delete next[id];
      return next;
    });
    try {
      const res = await build({
        data: {
          ids,
          niche: brief.niche || null,
          lang,
          ...(approvedScenarios && Object.keys(approvedScenarios).length ? { approvedScenarios } : {}),
        },
      });
      if (res.drafts) setDrafts(res.drafts);
      const skipped = res.skipped ?? [];
      if (skipped.length) {
        // Часть черновиков не взята: у каждого своя причина на карточке, а не молчание.
        console.warn("[workshop-build] skipped", skipped.map((s) => s.reason));
        setRefusals((cur) => ({
          ...cur,
          ...Object.fromEntries(skipped.map((s) => [s.id, f.buildRefusal(s.reason)])),
        }));
      }
      if (res.ok) {
        setQueuedNote(res.built);
        onQueued();
        if (skipped.length) setError(f.buildPartial(res.built, skipped.length));
      } else {
        // Отказ сервера: код причины - в консоль, понятный текст - в панель черновиков и на карточку.
        console.warn("[workshop-build] refused", { reason: res.reason, drafts: ids.length });
        if (res.built) {
          setQueuedNote(res.built);
          onQueued();
        }
        setError(res.error);
        setNeedPlan(Boolean(res.paymentRequired));
        if (!skipped.length) {
          setRefusals((cur) => ({
            ...cur,
            ...Object.fromEntries(ids.map((id) => [id, f.buildRefusal(res.reason)])),
          }));
        }
      }
    } catch {
      // Сеть или сервер не ответили: заявка не дошла, это видно в консоли и на карточке.
      console.warn("[workshop-build] request failed", { drafts: ids.length });
      setError(w.buildError);
      setRefusals((cur) => ({ ...cur, ...Object.fromEntries(ids.map((id) => [id, w.buildError])) }));
    } finally {
      setBuilding(null);
    }
  };

  // После перезагрузки страницы цепочка «Собрать» оборвана, а заготовки уже в базе с пометкой «нажато Собрать»:
  // довозим их до сборки сами (1.391). Пока идёт обычная цепочка в этой вкладке, не мешаем ей.
  const resumedIds = useRef(new Set<string>());
  useEffect(() => {
    if (focusing || !drafts || making || building !== null || filling) return;
    if (!scopedInstagram && hasPendingFill && fillTries.current < 4) return;
    const resumable = drafts.filter((draft) => draft.style !== "scenario" && (!scopedInstagram || !draft.autofillPending));
    const ids = resumableDraftIds(resumable).filter((id) => !resumedIds.current.has(id));
    if (!ids.length) return;
    for (const id of ids) resumedIds.current.add(id);
    void runBuild(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, making, building, filling, hasPendingFill, scopedInstagram, focusing]);

  const registerFlush = useCallback((id: string, fn: (() => Promise<void>) | null) => {
    if (fn) flushers.current.set(id, fn);
    else flushers.current.delete(id);
  }, []);

  const registerScenarioApproval = useCallback((id: string, fn: (() => ReviewedWorkshopScenario | null) | null) => {
    if (fn) scenarioApprovals.current.set(id, fn);
    else scenarioApprovals.current.delete(id);
  }, []);

  /** Scenario approval only exists in an opened editor, never in auto-resume. */
  const buildAllDrafts = async (reviewVisible = false) => {
    const visible = new Set(sheetReady.map((d) => d.id));
    const approvals: Record<string, ReviewedWorkshopScenario> = {};
    if (reviewVisible) {
      for (const draft of sheetReady) {
        if (draft.style !== "scenario") continue;
        const approved = scenarioApprovals.current.get(draft.id)?.();
        if (!approved) {
          setError(lang === "en" ? "Complete the three story blocks and caption before building." : "Заполни три части сценария и описание перед сборкой.");
          return;
        }
        approvals[draft.id] = approved;
      }
    }
    try {
      await Promise.all([...visible].map((id) => flushers.current.get(id)?.()));
    } catch {
      setError(w.saveError);
      return;
    }
    let fresh = drafts ?? [];
    try {
      const res = await list();
      if (res.ok) {
        setDrafts(res.drafts);
        fresh = res.drafts;
      }
    } catch {
      // берём то, что уже на экране
    }
    const ids = fresh
      .filter((d) => visible.has(d.id) && draftReady(d))
      .filter((d) => d.style !== "scenario" || approvals[d.id])
      .map((d) => d.id);
    const confirmed = Object.fromEntries(ids.filter((id) => approvals[id]).map((id) => [id, approvals[id]!]));
    setReviewNote(0);
    if (ids.length) await runBuild(ids, confirmed);
  };

  /** Выбор вида текста для сервера; совпал с нынешним видом - поле не шлём, заготовка остаётся «как раньше». */
  const textStyleField = (mode: TextStyleMode) => {
    // Простой хук: позицию плашки пишем всегда (даже «По центру»), чтобы воркер поставил её как в превью.
    const textStyle =
      mode === "simple"
        ? { ...resolveTextStyle(textStyles[mode], mode), position: textStyles[mode]?.position ?? DEFAULT_TEXT_POSITION }
        : serializeTextStyle(textStyles[mode], mode);
    return textStyle ? { textStyle } : {};
  };

  const addDrafts = async (
    all: readonly ReachBacking[],
    allHooks?: readonly string[],
    requestId?: string,
  ): Promise<MadeDrafts> => {
    if (all.length > WORKSHOP_ADD_MAX) {
      // Сервер принимает до WORKSHOP_ADD_MAX подложек за раз: «со всеми подложками» шлём частями.
      let drafts: WorkshopDraft[] = [];
      const createdIds: string[] = [];
      for (let from = 0; from < all.length; from += WORKSHOP_ADD_MAX) {
        const part = await addDrafts(
          all.slice(from, from + WORKSHOP_ADD_MAX),
          allHooks ? allHooks.slice(from, from + WORKSHOP_ADD_MAX) : undefined,
          requestId,
        );
        drafts = mergeWorkshopDrafts(drafts, part.drafts);
        createdIds.push(...(part.createdIds ?? []));
        if (part.error) return { error: part.error, drafts, createdIds };
      }
      return { error: "", drafts, createdIds: createdIds.length ? createdIds : undefined };
    }
    const picked = all;
    const chosenHooks = allHooks;
    const codeWord =
      guided || brief.codeWordMode === "none" ? "" : optionalCodeWord(brief.codeWord);
    let hooks: string[] = chosenHooks ? [...chosenHooks] : [];
    if (!hooks.length) {
      try {
        const res = await generate({
          data: {
            ...productionTextBriefInput(brief, lang, accountId, note, manualScenario),
            codeWord: codeWord || "",
            count: picked.length,
          },
        });
        if ("error" in res && res.error) return { error: res.error, drafts: [] };
        hooks = res.hooks;
      } catch {
        // Без текста заготовка всё равно добавится: текст можно написать самому или нажать «Другой текст».
      }
    }
    const res = await add({
      data: {
        ...(guided
          ? {
              ...(requestId ? { requestId } : {}),
              skipAutofill: true,
              captionBrief: productionTextBriefInput(brief, lang, accountId, note, manualScenario),
            }
          : { buildRequested: true }),
        items: picked.map((b, i) => ({
          path: b.path,
          name: b.name,
          size: b.size,
          contentType: b.contentType,
          hookText: hookForVideo(hooks[i] ?? ""),
          ...textStyleField("simple"),
          caption: "",
          codeWord: "",
          reward: "",
        })),
      },
    });
    if (!res.ok) return { error: res.error, drafts: [] };
    setDrafts((previous) => guided ? mergeWorkshopDrafts(previous ?? [], res.drafts) : res.drafts);
    setState("ok");
    if (!guided) {
      fillTries.current = 0;
      await runFill();
    }
    return { error: "", drafts: res.drafts, createdIds: res.createdIds };
  };

  const addScenarioDrafts = async (all: readonly ReachBacking[], requestId?: string): Promise<MadeDrafts> => {
    if (requestScope.current !== activeMemorySource) return { error: "", drafts: [] };
    if (all.length > WORKSHOP_ADD_MAX) {
      // Сервер принимает до WORKSHOP_ADD_MAX подложек за раз: «со всеми подложками» шлём частями.
      let drafts: WorkshopDraft[] = [];
      const createdIds: string[] = [];
      let usedPreparedStory = false;
      for (let from = 0; from < all.length; from += WORKSHOP_ADD_MAX) {
        const part = await addScenarioDrafts(all.slice(from, from + WORKSHOP_ADD_MAX), requestId);
        drafts = mergeWorkshopDrafts(drafts, part.drafts);
        createdIds.push(...(part.createdIds ?? []));
        usedPreparedStory ||= Boolean(part.usedPreparedStory);
        if (part.error) return { error: part.error, drafts, createdIds, usedPreparedStory };
      }
      return { error: "", drafts, createdIds: createdIds.length ? createdIds : undefined, usedPreparedStory };
    }
    const picked = all;
    const res = await makeScenario({
      data: {
        items: picked.map((b) => ({
          path: b.path,
          name: b.name,
          size: b.size,
          contentType: b.contentType,
        })),
        brief: preparedStoryMode
          ? preparedWorkshopStoryBrief(accountId ?? null, storyIdea, lang, brief.tone)
          : productionTextBriefInput(brief, lang, accountId, note, manualScenario),
        ...(requestId ? { requestId } : {}),
        ...textStyleField("scenario"),
        ...(scenarioUnbound || (!scenarioUnpacked && readScenarioUnbound())
          ? { allowUnbound: true }
          : {}),
      },
    });
    if (!res.ok) return { error: res.error, drafts: [] };
    setDrafts((previous) => guided ? mergeWorkshopDrafts(previous ?? [], res.drafts) : res.drafts);
    setState("ok");
    return { error: "", drafts: res.drafts, createdIds: res.createdIds, usedPreparedStory: res.usedPreparedStory };
  };

  /** В кабинете открываем только что созданные черновики на проверку. */
  const afterMade = async (fresh: string[]) => {
    if (!fresh.length) return;
    if (guided) {
      fresh.forEach((id) => reviewSources.current.set(id, activeMemorySource));
      setReviewIds(fresh);
      setDraftsOpen(true);
      return;
    }
    // Старый интерфейс без выбора источника сразу отправляет заготовки в сборку.
    // Запись заготовки в базе остаётся технической - сервер собирает по ней и продолжит после перезагрузки.
    setPhase("sending");
    await runBuild(fresh);
  };

  /** «Подтвердить и собрать» у одного черновика: дописываем его правки и отправляем в сборку. */
  const buildOne = async (id: string, scenario: boolean) => {
    if (submitting.current) return;
    submitting.current = true;
    try {
      if (scenario) {
        const approved = scenarioApprovals.current.get(id)?.();
        if (!approved) return;
        setReviewNote(0);
        await runBuild([id], { [id]: approved });
        return;
      }
      try {
        await flushers.current.get(id)?.();
      } catch {
        setError(w.saveError);
        return;
      }
      setReviewNote(0);
      await runBuild([id]);
    } finally {
      submitting.current = false;
    }
  };

  /** Подготовка текстов. В кабинете отправка в сборку требует отдельного подтверждения. */
  const collect = async () => {
    const picked = selected.slice(0, buildCount);
    if (collecting.current || submitting.current || !picked.length ||
      (activeMemoryHooks && !activeMemoryHooks.texts.every((t) => t.trim()))) return;
    if (manualScenario && !scenarioPicked) {
      const incomplete = manualScenarioBriefError(note.topic, note.audience, lang);
      if (incomplete) { setMakeError(incomplete); return; }
    }
    const scope = requestScope.current;
    const before = new Set((drafts ?? []).map((d) => d.id));
    // Stable within a failed/retried creation (including partially accepted chunks).
    const requestKey = JSON.stringify([scope, scenarioPicked, note.topic, note.audience, lang, scenarioPicked ? storyIdea : null]);
    if (guided && creationRequest.current?.scope !== requestKey)
      creationRequest.current = { scope: requestKey, id: crypto.randomUUID() };
    const requestId = guided ? creationRequest.current?.id : undefined;
    collecting.current = true;
    setMaking(true);
    setMakeError("");
    setPreparedReview(false);
    setPhase("writing");
    setPendingPicks([...picked]);
    try {
      if (scenarioPicked) {
        const res = await addScenarioDrafts(picked, requestId);
        if (scope !== requestScope.current) return;
        if (res.error) setMakeError(res.error);
        else creationRequest.current = null;
        setWantedCount(null);
        setHookChoices(null);
        setPendingPicks([]);
        const fresh = res.drafts.filter(
          (d) =>
            (res.createdIds?.includes(d.id) ??
              (!before.has(d.id) && picked.some((video) => video.path === d.path))) &&
            d.style === "scenario",
        );
        if (fresh.length) {
          setPreparedReview(Boolean(res.usedPreparedStory));
          onMade?.([...new Set(picked.filter((b) => fresh.some((d) => d.path === b.path)).map((b) => b.path))]);
          if (guided) {
            fresh.forEach((d) => reviewSources.current.set(d.id, activeMemorySource));
            setReviewIds(fresh.map((d) => d.id));
          }
          setReviewNote(fresh.length);
          setDraftsOpen(true);
        }
        return;
      }
      const readyChoices = choicesMatch(currentHookChoices, picked);
      if (!activeMemoryHooks && !readyChoices) {
        const codeWord =
          guided || brief.codeWordMode === "none" ? "" : optionalCodeWord(brief.codeWord);
        // Генератор хуков отдаёт до 10 текстов за раз, поэтому больше 3 подложек (по 3 варианта)
        // запрашиваем группами: так «со всеми подложками» получает варианты для каждой.
        const perRequest = Math.max(1, Math.floor(10 / HOOK_VARIANTS_PER_BACKING));
        const groups: string[][] = [];
        for (let from = 0; from < picked.length; from += perRequest) {
          const size = Math.min(perRequest, picked.length - from);
          const res = await generate({
            data: {
              ...productionTextBriefInput(brief, lang, accountId, note, manualScenario),
              codeWord: codeWord || "",
              count: size * HOOK_VARIANTS_PER_BACKING,
            },
          });
          if (scope !== requestScope.current) return;
          if ("error" in res && res.error) {
            setMakeError(res.error);
            return;
          }
          groups.push(...splitHookVariants(res.hooks, size));
        }
        if (groups.every((g) => g.length === 0)) {
          setMakeError(w.generateError);
          return;
        }
        setChoiceScope(scope);
        setHookChoices(
          picked.map((b, i) => ({
            path: b.path,
            name: b.name,
            variants: groups[i] ?? [],
            picked: 0,
          })),
        );
        return;
      }
      const chosen = activeMemoryHooks?.texts ?? currentHookChoices!.map((c) => c.variants[c.picked] ?? "");
      const res = await addDrafts(picked, chosen, requestId);
      if (scope !== requestScope.current) return;
      if (res.error) setMakeError(res.error);
      else creationRequest.current = null;
      setWantedCount(null);
      setHookChoices(null);
      setMemoryHooks(null);
      setPendingPicks([]);
      const fresh = res.drafts
        .filter(
          (d) =>
            (res.createdIds?.includes(d.id) ??
              (!before.has(d.id) && picked.some((video) => video.path === d.path))) &&
            draftReady(d),
        );
      onMade?.([...new Set(picked.filter((b) => fresh.some((d) => d.path === b.path)).map((b) => b.path))]);
      await afterMade(fresh.map((d) => d.id));
    } catch {
      if (scope === requestScope.current) setMakeError(w.generateError);
    } finally {
      collecting.current = false;
      setMaking(false);
      setPhase("idle");
      setPendingPicks([]);
    }
  };

  // Сколько роликов можно собрать за раз: отмеченные видео, потолок партии (UPLOAD_MAX) и остаток демо
  // (но не меньше одного, чтобы при исчерпанном демо сервер показал оплату, а не молча блокировал кнопку).
  // «Сделать со всеми подложками»: потолок партии не действует, берём все загруженные
  // (до WORKSHOP_DRAFTS_MAX - столько несобранных заготовок держит «Цех»), остаток демо учитываем как раньше.
  const perRunMax = useAllBackings ? WORKSHOP_DRAFTS_MAX : UPLOAD_MAX;
  const maxCount = selected.length
    ? Math.max(1, Math.min(selected.length, perRunMax, demoRemaining ?? perRunMax))
    : 0;
  const buildCount = maxCount ? Math.min(Math.max(1, wantedCount ?? maxCount), maxCount) : 0;
  const pickedCount = buildCount;
  const pickedKey = selected
    .slice(0, buildCount)
    .map((b) => b.path)
    .join("|");
  const activeMemoryHooks = !scenarioPicked && activeMemorySource && memoryHooks?.source === activeMemorySource
    && memoryHooks.pickedKey === pickedKey && memoryHooks.texts.length === buildCount ? memoryHooks : null;
  useEffect(() => {
    setHookChoices(null);
    setMemoryHooks(null);
  }, [pickedKey, scenarioPicked, activeMemorySource]);
  const failedDrafts = pending.some((d) => d.failed);
  // Подтверждение одно - на черновике («Подтвердить и собрать», 1.305): готовый ролик сам уходит в «Мой контент».
  // Идущую сборку (очередь, монтаж, «пишу описание») показываем карточкой «Производится» (1.391): после перезагрузки
  // страница находит её по базе, а не по памяти вкладки, и человек видит, что ролик собирается.
  const reels = useMemo(
    () => workshopReels({ drafts: drafts ?? [], batches, items, nowMs: Date.now(), justApproved }),
    [drafts, batches, items, justApproved],
  );
  // Не собралось (сбой воркера, оборванная сборка): карточка с «Собрать заново» - она в базе и переживает перезагрузку.
  const failedReels = useMemo(() => failedDraftList(shown), [shown]);
  // Подложка, у которой заготовка уже записана и показана «Производится», вторую карточку «Пишу текст» не получает.
  const pendingCards = useMemo(() => {
    const covered = new Set(
      reels.flatMap((r) => (r.stage === "producing" && r.draft ? [r.draft.path] : [])),
    );
    return pendingPicks.filter((b) => !covered.has(b.path));
  }, [pendingPicks, reels]);
  const approveOne: WorkshopApprove | undefined = onApprove
    ? async (id) => {
        const res = await onApprove(id);
        if (res.ok) setJustApproved((prev) => new Set([...prev, id]));
        return res;
      }
    : undefined;
  const toggleAutoApprove = async (on: boolean) => {
    if (!autoApprove || autoBusy) return;
    setAutoBusy(true);
    setAutoError(false);
    try {
      const ok = await autoApprove.onChange(on);
      if (!ok) setAutoError(true);
    } catch {
      setAutoError(true);
    } finally {
      setAutoBusy(false);
    }
  };
  const workBusy =
    making ||
    building !== null ||
    filling ||
    (drafts === null && state === "ok") ||
    Boolean(drafts?.some((d) => d.status === "building"));
  const busyCb = useRef(onBusyChange);
  busyCb.current = onBusyChange;
  useEffect(() => {
    busyCb.current?.(nativeBusy || workBusy);
  }, [workBusy, nativeBusy]);
  useEffect(() => () => busyCb.current?.(false), []);
  const unbuilt = pending.filter((d) => d.status === "draft");
  const otherUnbuilt = unbuilt.filter((d) => !d.nativeReview && !nativeReviewIds.includes(d.id));
  const focusedReady = Boolean(focusDraft && focusLoad?.request === focusDraft && focusLoad.state === "ready");
  const sheetDrafts = focusing
    ? focusedReady ? otherUnbuilt.filter((d) => d.id === focusDraft?.id && !d.buildRequested) : []
    : reviewIds
      ? otherUnbuilt.filter((d) => reviewIds.includes(d.id))
      : otherUnbuilt;
  const sheetReady = sheetDrafts.filter(draftReady);
  useEffect(() => {
    if (!draftsOpen || (reviewIds && !sheetDrafts.length)) {
      setReviewIds(null);
      setPreparedReview(false);
      if (draftsOpen) setDraftsOpen(false);
    }
  }, [draftsOpen, reviewIds, sheetDrafts.length]);
  const scopedFocus = focusDraft
    ? focusSource?.request === focusDraft ? focusSource : {
      request: focusDraft, source: focusDraft.accountId ?? "",
      note: { ...EMPTY_PRODUCTION_TEXT_NOTE, topic: focusDraft.topic },
    }
    : null;
  const focusedAccount = scopedFocus?.source && scopedFocus.source !== CONFIRMED_AUTHOR_SOURCE ? scopedFocus.source : null;
  const focusedManualScenario = Boolean(focusing && focusedAccount === null && scopedFocus?.source === "");
  const focusedAccountUnavailable = Boolean(focusedAccount && !selectedProductionAccount(authorAccounts ?? [], focusedAccount));
  const focusedNote = scopedFocus?.note ?? EMPTY_PRODUCTION_TEXT_NOTE;
  const focusedBrief = focusedAccount ? brief : {
    ...brief, product: focusedNote.topic || brief.product, audience: focusedNote.audience || brief.audience,
  };
  // Keep the focused sheet explicit even when the draft cannot be found, never show another draft.
  const sheetOpen = active && (focusing || (draftsOpen && sheetDrafts.length > 0));
  const waitReason = (id: string): string | undefined =>
    making ? f.waitMaking : building !== null && !building.includes(id) ? f.waitSending : undefined;
  // Живое превью: выбранный/редактируемый хук активной подложки, пока вариантов нет - пример текста.
  const activePreviewIdx = selected.length > 0 ? Math.min(previewIdx, selected.length - 1) : 0;
  const previewBacking = selected[activePreviewIdx] ?? selected[0];
  const firstChoice =
    currentHookChoices?.find((c) => c.path === previewBacking?.path) ??
    currentHookChoices?.find((c) => c.path === selected[0]?.path);
  const previewText = scenarioPicked
    ? manualScenario && preparedStoryMode
      ? joinBlocks(workshopStoryIdea(storyIdea, lang).paragraphs)
      : samplePreviewText("scenario")
    : activeMemoryHooks ? hookForVideo(activeMemoryHooks.texts[activePreviewIdx] ?? activeMemoryHooks.texts[0] ?? "")
      : firstChoice?.variants[firstChoice.picked] ?? samplePreviewText("simple");
  // Текст на превью - ровно тот, что уйдёт в ролик (addDrafts пишет hookForVideo).
  const awaitingPick = Boolean(currentHookChoices?.length) && !scenarioPicked && !activeMemoryHooks;
  const buildLabel =
    phase === "writing"
      ? f.buildWriting
      : phase === "sending"
        ? f.buildSending
        : scenarioPicked
          ? manualScenario && preparedStoryMode
            ? (lang === "en" ? "Review story and caption" : "К сценарию и описанию")
            : (lang === "en" ? "Write story and caption" : "Написать сценарий и описание")
          : awaitingPick || activeMemoryHooks
            ? guided
              ? lang === "en"
                ? "Continue to caption"
                : "К описанию"
              : f.build
            : f.pickHooks;

  return (
    <section className="min-w-0 max-w-[1100px]" aria-label={f.title} data-testid="workshop-drafts">
      {nativeWizard && (
        <div className={nativeWizard.show && !focusing ? "mb-4 min-w-0" : "hidden"}>
          <NativeBackingWizard ownerId={nativeWizard.ownerId} active={active && nativeWizard.show && !focusing}
            selected={selected} backings={backings} savedDrafts={drafts} accounts={authorAccounts ?? []} demoRemaining={demoRemaining}
            slot={<>
              {nativeBackingsSlot}
              {(onUseAllBackings || onAutoBackings || autoApprove) && nativeWizard.show && (
                <details className="mt-3 space-y-2 rounded-xl border border-border bg-background p-3 text-sm" data-testid="native-backing-settings">
                  <summary className="cursor-pointer font-semibold">
                    {lang === "en" ? "Batch settings" : "Настройки партии"}
                  </summary>
                  {onUseAllBackings && <label className="mt-2 flex min-h-10 items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{lang === "en" ? "Use all uploaded clips" : "Взять все подложки"}</span>
                      <small className="block text-xs text-muted-foreground">{lang === "en" ? "Include every uploaded clip in one batch" : "Не отмечать каждую вручную - взять все загруженные"}</small>
                    </span>
                    <Switch checked={useAllBackings} onCheckedChange={onUseAllBackings} disabled={autoBackings}
                      aria-label={f.useAllBackings} />
                  </label>}
                  {onAutoBackings && <label className="flex min-h-10 items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{lang === "en" ? "Auto-queue new clips" : "Автосборка новых подложек"}</span>
                      <small className="block text-xs text-muted-foreground" id="native-backing-auto-hint">{f.autoBackingsHint}</small>
                    </span>
                    <Switch checked={autoBackings} onCheckedChange={onAutoBackings} disabled={autoBackingsBusy}
                      aria-label={f.autoBackings} aria-describedby="native-backing-auto-hint" />
                  </label>}
                  {autoApprove && <label className="flex min-h-10 items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{f.autoApprove}</span>
                      <small className="block text-xs text-muted-foreground">{f.autoApproveHint}</small>
                      {autoError && <small role="alert" className="block text-xs text-destructive">{f.autoApproveError}</small>}
                    </span>
                    <Switch checked={autoApprove.enabled} disabled={autoBusy} onCheckedChange={(on) => void toggleAutoApprove(on)}
                      aria-label={f.autoApprove} />
                  </label>}
                </details>
              )}
            </>} onBusy={setNativeBusy} onStepChange={setNativeStage} onReviewIds={setNativeReviewIds} onOpenPlan={onOpenPlan} onOpenMediaplan={onOpenMediaplan} onOpenLibrary={onOpenLibrary} onMade={onMade} onQueued={onQueued}
            onSaved={(fresh) => setDrafts((previous) => mergeWorkshopDrafts(previous ?? [], fresh))} />
        </div>
      )}
      {nativeWizard?.show && !focusing && nativeStage === 1 && otherUnbuilt.some((d) => !d.nativeReview) && (
        <Button type="button" variant="outline" size="sm" onClick={() => setDraftsOpen(true)} className="mb-3"
          data-testid="native-backing-saved-drafts">
          {f.draftsTitle(otherUnbuilt.filter((d) => !d.nativeReview).length)}
        </Button>
      )}
      {!nativeWizard?.show && <ol className="min-w-0 space-y-3" aria-label={f.stepsAria}>
        <StepCard
          n={1}
          title={guided ? (lang === "en" ? "Video" : "Видео") : f.step1Title}
          done={selected.length > 0}
          testId="workshop-step-1"
          aside={
            selected.length > 0
              ? useAllBackings
                ? f.allBackingsAside(selected.length)
                : f.selected(selected.length)
              : undefined
          }
        >
          <p className="text-sm text-muted-foreground">
            {useAllBackings ? f.useAllBackingsHint : f.step1Hint}
          </p>
          {unbuilt.length > 0 && (
            <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                type="button"
                variant="outline"
                className={cn("h-11 min-w-0 gap-2", failedDrafts && "border-destructive/60")}
                onClick={() => setDraftsOpen(true)}
                aria-haspopup="dialog"
                aria-label={f.draftsOpenAria(unbuilt.length, failedDrafts)}
                data-testid="workshop-drafts-open"
                data-failed={failedDrafts ? "true" : undefined}
              >
                <FileText aria-hidden="true" /> {f.draftsButton}
                <span
                  className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-foreground"
                  data-testid="workshop-drafts-count"
                >
                  {unbuilt.length}
                </span>
                {failedDrafts && (
                  <span
                    className="size-2.5 shrink-0 rounded-full bg-destructive ring-2 ring-destructive/25"
                    aria-hidden="true"
                    data-testid="workshop-drafts-failed-dot"
                  />
                )}
              </Button>
              {failedDrafts && (
                <span
                  className="min-w-0 text-xs font-medium text-destructive"
                  data-testid="workshop-drafts-failed"
                >
                  {f.draftsFailedMark}
                </span>
              )}
            </div>
          )}
          <div className="mt-3 min-w-0">{backingsSlot}</div>
          {/* Тумблер «Сделать со всеми подложками» - под блоком подложек. */}
          {onUseAllBackings ? (
            <label
              className="mt-3 flex min-h-11 min-w-0 cursor-pointer items-center gap-2"
              data-testid="workshop-use-all"
            >
              <Switch
                checked={useAllBackings}
                onCheckedChange={onUseAllBackings}
                aria-label={f.useAllBackings}
                disabled={autoBackings}
                className="data-[state=checked]:bg-brand"
              />
              <span className="min-w-0 text-sm font-medium">{f.useAllBackings}</span>
            </label>
          ) : null}
          {/* Тумблер «Делать все подложки на автопилоте» - сразу под «Сделать со всеми подложками». Ничего не запускает: только включает «со всеми подложками» и запоминает выбор. */}
          {onAutoBackings ? (
            <div className="min-w-0" data-testid="workshop-auto-backings-row">
              <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2" data-testid="workshop-auto-backings">
                <Switch
                  checked={autoBackings}
                  disabled={autoBackingsBusy}
                  onCheckedChange={onAutoBackings}
                  aria-label={f.autoBackings}
                  aria-describedby="workshop-auto-backings-hint"
                  className="data-[state=checked]:bg-brand"
                />
                <span className="min-w-0 text-sm font-medium">{f.autoBackings}</span>
              </label>
              <p
                id="workshop-auto-backings-hint"
                title={f.autoBackingsHint}
                className="min-w-0 pl-[52px] text-[13px] leading-snug text-muted-foreground"
              >
                {f.autoBackingsHint}
              </p>
            </div>
          ) : null}
          {useAllBackings && selected.length > 0 ? (
            <p
              className="mt-2 flex min-w-0 items-start gap-1.5 text-sm font-medium text-brand"
              data-testid="workshop-use-all-status"
              role="status"
            >
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {buildCount < selected.length
                  ? f.allBackingsLimited(buildCount, selected.length)
                  : f.allBackingsStatus(selected.length)}
              </span>
            </p>
          ) : null}
          {authorAccounts && (pickedCount > 0 || shown.length > 0) && (
            <div className="mt-3 min-w-0">
              <ProductionTextSource
                accounts={authorAccounts}
                source={activeMemorySource}
                onSource={changeMemorySource}
                note={note}
                showManualScenario={manualScenario}
                hideTopicFields={scenarioPicked && preparedStoryMode}
                onNote={(value) => {
                  setHookChoices(null);
                  setMemoryHooks(null);
                  setMemoryNote({ source: activeMemorySource, value });
                  setMakeError("");
                }}
                disabled={!active || making || building !== null || textWrites.size > 0}
              />
              {scopedInstagram && !scenarioPicked && (
                <p
                  className="mt-1 text-xs text-muted-foreground"
                  data-testid="workshop-caption-optional"
                >
                  {lang === "en"
                    ? "The caption is optional. You can add it before building the Reel."
                    : "Описание необязательно. Его можно добавить перед сборкой ролика."}
                </p>
              )}
            </div>
          )}
          {guided && selected.length > 0 && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {profile
                  ? (lang === "en" ? "Selected account" : "Выбранный аккаунт") +
                    " @" +
                    profile.username.replace(/^@/, "")
                  : activeMemorySource
                    ? lang === "en"
                      ? "Knowledge base about you"
                      : "База знаний о тебе"
                    : lang === "en"
                      ? scenarioPicked ? "Ready story example" : "Your topic and audience"
                      : scenarioPicked ? "Готовый пример сценария" : "Твоя тема и аудитория"}
              </p>
              <Button
                type="button"
                disabled={making}
                onClick={() => textStep.current?.scrollIntoView?.({ behavior: "smooth" })}
              >
                {lang === "en" ? "Continue to text" : "К тексту"}
              </Button>
            </div>
          )}
        </StepCard>

        <StepCard
          n={2}
          title={guided ? (lang === "en" ? "Text" : "Текст") : f.step2Title}
          done={selected.length > 0}
          testId="workshop-step-2"
        >
          <div
            className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,300px)] md:items-start"
            ref={textStep}
            data-testid="workshop-podlozhka"
          >
            <div className="order-2 min-w-0 space-y-3 md:order-1">
              <HookModeSwitch
                value={scenarioPicked ? "scenario" : "simple"}
                disabled={making}
                scenarioLocked={!canChooseScenario}
                labels={{ simple: f.modeSimple, scenario: f.modeScenario, aria: f.typeAria }}
                onChange={(mode) => toggleScenario(mode === "scenario")}
                onLockedScenario={() => setScenarioLockOpen(true)}
                testId="workshop-hook-mode"
              />
              <p className="min-w-0 text-xs text-muted-foreground" data-testid="workshop-hook-mode-hint">
                {scenarioPicked
                  ? f.typeScenarioHint
                  : canChooseScenario
                    ? f.typeHooksHint
                    : scenarioUnpacked
                      ? f.typeScenarioLater
                      : f.typeHooksHint}
              </p>
              {scenarioPicked && preparedStoryMode && selected.length > 0 && (
                <fieldset className="space-y-2" disabled={making} data-testid="workshop-story-ideas">
                  <legend className="text-sm font-medium">
                    {lang === "en" ? "Ready story examples" : "Готовые варианты сценария"}
                  </legend>
                  <p className="text-xs text-muted-foreground">
                    {scopedInstagram
                      ? lang === "en"
                        ? "We'll use the selected account's recent analysis if available. Otherwise, start with a ready example."
                        : "Если есть свежий разбор выбранного аккаунта, возьмём его. Иначе можно начать с готового примера."
                      : lang === "en"
                        ? "Choose an example or continue with the first one. We haven't analyzed the video. You can edit both texts next."
                        : "Выбери пример или оставь первый. Видео не анализировали. Текст и описание можно поправить дальше."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {WORKSHOP_STORY_IDEAS.map((idea) => (
                      <label key={idea} className="flex min-h-10 items-center gap-2 rounded-lg border px-2 py-1 text-xs">
                        <input type="radio" name="workshop-story-idea" value={idea} checked={storyIdea === idea}
                          onChange={() => { setStoryIdea(idea); setMakeError(""); }} />
                        {workshopStoryIdea(idea, lang).label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <details open={!guided || undefined}>
                <summary className="cursor-pointer py-2 text-sm">
                  {lang === "en" ? "Customize" : "Настроить"}
                </summary>
              <TextStyleControls
                mode={scenarioPicked ? "scenario" : "simple"}
                value={textStyles[scenarioPicked ? "scenario" : "simple"]}
                onChange={(next) =>
                  setTextStyles((cur) => ({ ...cur, [scenarioPicked ? "scenario" : "simple"]: next }))
                }
                disabled={making}
                labels={{
                  title: f.textStyleTitle,
                  backgroundAria: f.textBackgroundAria,
                  alignAria: f.textAlignAria,
                  background: { none: f.textBgNone, semi: f.textBgSemi, solid: f.textBgSolid },
                  align: { left: f.textAlignLeft, center: f.textAlignCenter, right: f.textAlignRight },
                  positionAria: f.textPositionAria,
                  position: { top: f.textPosTop, center: f.textPosCenter, bottom: f.textPosBottom },
                  pendingNote: f.textStylePending,
                }}
              />
              </details>
          {scenarioUnpacked && scenarioDraft && (
            <div
              className="mt-2 flex min-w-0 flex-col gap-2"
              data-testid="workshop-scenario-draft-note"
            >
              <p className="min-w-0 text-xs text-muted-foreground">
                {scenarioKit ? f.typeScenarioKit : f.typeScenarioUnbound}
              </p>
              {onOpenUnpack ? (
                <button
                  type="button"
                  className="shrink-0 text-left text-xs font-semibold text-brand underline-offset-4 hover:underline"
                  onClick={onOpenUnpack}
                  data-testid="workshop-open-unpack"
                >
                  {f.toUnpack}
                </button>
              ) : null}
            </div>
          )}
          {!scopedInstagram && !manualScenario && !scenarioUnpacked && scenarioUnbound && (
            <div
              className="mt-2 flex min-w-0 flex-col gap-2"
              data-testid="workshop-scenario-unpack"
            >
              <p
                className="min-w-0 text-xs text-muted-foreground"
                data-testid="workshop-scenario-unbound-note"
              >
                {f.typeScenarioUnbound}
              </p>
              {onOpenUnpack ? (
                <button
                  type="button"
                  className="shrink-0 text-left text-xs font-semibold text-brand underline-offset-4 hover:underline"
                  onClick={onOpenUnpack}
                  data-testid="workshop-open-unpack"
                >
                  {f.toUnpack}
                </button>
              ) : null}
            </div>
          )}
            </div>
            <div className="order-1 mx-auto w-full max-w-[200px] min-w-0 md:order-2 md:max-w-[300px]">
              <div className="relative">
              <PodlozhkaPreview
                videoUrl={previewBacking?.url}
                posterUrl={previewBacking?.posterUrl ?? previewBacking?.fallbackPosterUrl}
                text={previewText}
                mode={scenarioPicked ? "scenario" : "simple"}
                textStyle={textStyles[scenarioPicked ? "scenario" : "simple"]}
                emptyLabel={f.previewEmpty}
                testId="workshop-live-preview"
              />
                {guided && (awaitingPick || activeMemoryHooks) && (
                  <button
                    type="button"
                    className="absolute inset-0 rounded-xl focus-visible:ring-2"
                    aria-label={lang === "en" ? "Edit headline" : "Изменить заголовок"}
                    onClick={() =>
                      textStep.current?.parentElement
                        ?.querySelector<HTMLTextAreaElement>(
                          '[data-testid="workshop-memory-headline"], [data-testid="workshop-edit-headline"]',
                        )
                        ?.focus()
                    }
                  />
                )}
              </div>
              {guided && awaitingPick && firstChoice && (
                <Textarea
                  rows={2}
                  maxLength={HOOK_TEXT_MAX}
                  disabled={making}
                  data-testid="workshop-edit-headline"
                  aria-label={lang === "en" ? "Headline" : "Заголовок"}
                  value={firstChoice.variants[firstChoice.picked] ?? ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    setHookChoices(
                      (cur) =>
                        cur?.map((c) =>
                          c.path === firstChoice.path
                            ? {
                                ...c,
                                variants: c.variants.map((v, i) => (i === c.picked ? next : v)),
                              }
                            : c,
                        ) ?? null,
                    );
                  }}
                />
              )}
              {selected.length > 1 && (
                <div
                  className="mt-2 flex flex-wrap justify-center gap-1"
                  role="radiogroup"
                  aria-label={lang === "en" ? "Preview video" : "Видео на превью"}
                  data-testid="workshop-preview-switcher"
                >
                  {selected.map((b, idx) => (
                    <button
                      key={b.path}
                      type="button"
                      role="radio"
                      aria-checked={idx === activePreviewIdx}
                      onClick={() => setPreviewIdx(idx)}
                      data-testid={`workshop-preview-pick-${idx}`}
                      className={cn(
                        "inline-flex h-7 min-w-7 cursor-pointer items-center justify-center rounded-full border px-2 text-xs font-medium transition-colors",
                        idx === activePreviewIdx
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-[var(--pill)] text-foreground hover:border-foreground/40",
                      )}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              )}
              {guided && selected.length > 0 && !awaitingPick && !activeMemoryHooks && (
                <p className="text-center text-xs text-muted-foreground">
                  {lang === "en" ? "Sample layout" : "Пример оформления"}
                </p>
              )}
            </div>
          </div>
          {authorAccounts && activeMemorySource && !scenarioPicked && pickedCount > 0 && (
            <div className="mt-3 min-w-0 space-y-2" data-testid="workshop-memory-headlines">
              <ProductionVideoMemory
                accounts={authorAccounts}
                format="hook"
                value={activeMemorySource}
                showPicker={false}
                edited={JSON.stringify([pickedKey, activeMemoryHooks?.texts, currentHookChoices])}
                count={pickedCount}
                disabled={!active || making || building !== null}
                onDraft={(source, _text, texts) => setMemoryHooks({ source, pickedKey, texts })}
              />
              {activeMemoryHooks?.texts.map((text, i) => (
                <label key={selected[i]?.path ?? i} className="block min-w-0 space-y-1 text-sm">
                  <span>{lang === "en" ? "Headline" : "Заголовок"} {i + 1}</span>
                  <Textarea
                    rows={2}
                    value={text}
                    maxLength={HOOK_TEXT_MAX}
                    disabled={making || building !== null}
                    data-testid="workshop-memory-headline"
                    onFocus={() => setPreviewIdx(i)}
                    onChange={(event) => {
                      const next = event.target.value;
                      setPreviewIdx(i);
                      setMemoryHooks((current) => current && current === activeMemoryHooks
                        ? { ...current, texts: current.texts.map((saved, j) => j === i ? next : saved) }
                        : current);
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          {awaitingPick && currentHookChoices ? (
            <HookVariantPicker
              choices={currentHookChoices}
              backings={selected}
              disabled={making}
              onPick={(path, index) => {
                const idx = selected.findIndex((b) => b.path === path);
                if (idx >= 0) setPreviewIdx(idx);
                setHookChoices((cur) =>
                  cur ? cur.map((c) => (c.path === path ? { ...c, picked: index } : c)) : cur,
                );
              }}
            />
          ) : null}
          <p className="text-xs text-muted-foreground">
            {selected.length === 0 && !making ? w.pickHint : scenarioPicked
              ? (lang === "en" ? "Review and edit both texts before rendering the Reel." : "Проверь и при необходимости поправь оба текста перед сборкой ролика.")
              : f.buildNoteReview}
          </p>
          {makeError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {makeError}
            </p>
          )}
          {!sheetOpen && error && !(needPlan || isPlanLimitError(error)) && (
            <p role="alert" className="mt-2 min-w-0 text-sm text-destructive">
              {error}
            </p>
          )}
          {!sheetOpen && queuedNote > 0 && !error && (
            <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
              {w.queuedLine(queuedNote)}
            </p>
          )}
        </StepCard>
      </ol>}

      <Sheet open={sheetOpen} onOpenChange={(open) => {
        if (!open && focusing) onFocusDraftClose?.();
        else setDraftsOpen(open);
      }}>
        <SheetContent
          side="right"
          className="flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-xl"
          data-testid="workshop-drafts-sheet"
        >
          <div className="min-w-0 border-b border-border px-4 pb-3 pt-4 pr-12">
            <SheetTitle className="text-base font-semibold">
              {focusing
                ? lang === "en"
                  ? "Reel draft from OKI"
                  : "Черновик ролика из OKI"
                : guided
                  ? lang === "en"
                    ? "3. Caption and review"
                    : "3. Описание и сборка"
                  : f.draftsTitle(unbuilt.length)}
            </SheetTitle>
            <SheetDescription className="mt-1 text-xs" data-testid="workshop-drafts-hint">
              {focusing
                ? lang === "en" ? "Review the scenario and caption, then confirm the render separately." : "Проверь сценарий и описание. Сборку подтверди отдельно."
                : guided
                  ? (lang === "en" ? "Videos to render" : "Роликов к сборке") +
                    " - " +
                    sheetReady.length +
                    (demoRemaining != null
                      ? (lang === "en" ? " · Trial balance " : " · Осталось пробных ") +
                        demoRemaining
                      : "") +
                    (lang === "en" ? " · No publishing" : " · Без публикации")
                : failedDrafts ? f.draftsHint : f.draftsReviewHint}
            </SheetDescription>
          </div>
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
            {!focusing && preparedReview && (
              <p className="mb-2 text-xs text-muted-foreground" data-testid="workshop-prepared-story-note">
                {lang === "en"
                  ? "Ready examples are not based on video or account analysis. You can edit the story and caption before rendering."
                  : "Готовые примеры не основаны на разборе видео или аккаунта. Текст и описание можно отредактировать перед сборкой."}
              </p>
            )}
            {focusing && sheetDrafts.length === 0 && (
              <p className="text-sm text-muted-foreground" role="status" data-testid="workshop-focus-status">
                {focusLoad?.request !== focusDraft
                  ? t.nav.loading
                  : lang === "en" ? "This draft is unavailable or has already been submitted." : "Этот черновик недоступен или уже отправлен в сборку."}
              </p>
            )}
            {focusing && sheetDrafts.length > 0 && scopedFocus && (
              <div className="mb-3 min-w-0">
                <ProductionTextSource accounts={authorAccounts ?? []} source={scopedFocus.source}
                  onSource={(source) => setFocusSource({ ...scopedFocus, source, note: { ...EMPTY_PRODUCTION_TEXT_NOTE, topic: focusDraft?.topic ?? "" } })}
                  note={scopedFocus.note} onNote={(next) => setFocusSource({ ...scopedFocus, note: next })}
                  disabled={building !== null || textWrites.size > 0}
                  showManualScenario={focusedManualScenario} />
                {focusedAccountUnavailable && (
                  <p role="status" className="mt-2 text-xs text-muted-foreground">
                    {lang === "en" ? "This Instagram account is no longer available. Pick a different source or write your own text."
                      : "Этот Instagram-аккаунт больше недоступен. Выбери другой источник или впиши свой текст."}
                  </p>
                )}
              </div>
            )}
            {!focusing && unbuilt.some((d) => d.style === "scenario") &&
              !scopedInstagram && !manualScenario && (scenarioUnbound || (scenarioDraft && !scenarioKit)) && (
                <p
                  className="mb-3 min-w-0 rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground"
                  data-testid="workshop-drafts-niche-note"
                >
                  {f.typeScenarioUnbound}
                </p>
              )}
            {!focusing && reviewNote > 0 && !failedDrafts && (
              <p
                className="mb-3 min-w-0 rounded-xl bg-muted px-3 py-2 text-sm"
                aria-live="polite"
                data-testid="workshop-review-note"
              >
                {lang === "en" ? "The story and caption are ready to review." : "Сценарий и описание готовы. Проверь их перед сборкой."}
              </p>
            )}
            {error && !(needPlan || isPlanLimitError(error)) && (
                <div className="mb-3 min-w-0" data-testid="workshop-drafts-error">
                  <p role="alert" className="min-w-0 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                  </p>
                </div>
            )}
            {!focusing && !error && queuedNote > 0 && (
              <p
                className="mb-3 min-w-0 rounded-xl bg-muted px-3 py-2 text-sm"
                aria-live="polite"
                data-testid="workshop-drafts-queued"
              >
                {w.queuedLine(queuedNote)}
              </p>
            )}
            <ul className="grid min-w-0 gap-3">
              {sheetDrafts.map((d) => (
                <li key={d.id} className="min-w-0">
                  <DraftCard
                    draft={d}
                    reviewEdits={reviewEdits.current}
                    guided={guided && !focusing}
                    username={
                      selectedProductionAccount(
                        authorAccounts ?? [],
                        reviewSources.current.get(d.id) ?? "",
                      )?.username ?? ""
                    }
                    backing={byPath.get(d.path) ?? (focusing && focusDraft?.previewUrl ? {
                      path: d.path, name: d.name, size: d.size, contentType: d.contentType, url: focusDraft.previewUrl,
                    } : undefined)}
                    brief={focusing ? focusedBrief : brief}
                    accountId={focusing ? focusedAccount : accountId}
                    manualScenario={focusing ? focusedManualScenario : manualScenario}
                    preparedStoryIdea={!focusing && preparedStoryMode ? storyIdea : undefined}
                    noteInput={focusing ? focusedNote : note}
                    focused={focusing}
                    generationDisabled={
                      focusing
                        ? focusedAccountUnavailable
                        : reviewSources.current.has(d.id) &&
                          reviewSources.current.get(d.id) !== activeMemorySource
                    }
                    onTextWrite={trackTextWrite}
                    busy={building !== null && building.includes(d.id)}
                    filling={filling && d.autofillPending}
                    registerFlush={registerFlush}
                    registerScenarioApproval={registerScenarioApproval}
                    onBuild={building !== null || making ? undefined : () => void buildOne(d.id, d.style === "scenario")}
                    waitReason={waitReason(d.id)}
                    note={refusals[d.id]}
                    onChange={(next) =>
                      setDrafts((cur) => (cur ?? []).map((x) => (x.id === next.id ? next : x)))
                    }
                    onRemoved={() => setDrafts((cur) => (cur ?? []).filter((x) => x.id !== d.id))}
                  />
                </li>
              ))}
            </ul>
          </div>
          {!focusing && sheetReady.length > 1 && (
            <div className="min-w-0 border-t border-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4">
              <Button
                variant="hero"
                size="xl"
                className="h-12 w-full min-w-0 text-base"
                disabled={building !== null || making}
                onClick={() => void buildAllDrafts(true)}
                data-testid="workshop-drafts-build-all"
              >
                {building ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{" "}
                {f.confirmAll(sheetReady.length)}
              </Button>
              {(making || building !== null) && (
                <p
                  className="mt-2 text-center text-xs text-muted-foreground"
                  role="status"
                  data-testid="workshop-drafts-build-all-reason"
                >
                  {making ? f.waitMaking : f.waitSending}
                </p>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {state === "load" && drafts === null && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
          <span>{w.loadError}</span>
          <Button variant="outline" className="h-12" onClick={() => void reload()}>
            <RefreshCw /> {w.retry}
          </Button>
        </div>
      )}
      {state === "not_ready" && (
        <p className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
          {w.notReady}
        </p>
      )}
      {drafts === null && state === "ok" ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> {t.nav.loading}
        </div>
      ) : (
        <>
          {autoApprove && !nativeWizard?.show && (
            <div
              className="mt-6 flex min-w-0 items-start justify-between gap-3 rounded-2xl border border-border bg-card p-4"
              data-testid="workshop-auto-approve"
            >
              <label htmlFor="workshop-auto-approve-switch" className="min-w-0 cursor-pointer">
                <span className="block text-[15px] font-semibold leading-tight">
                  {f.autoApprove}
                </span>
                <span className="mt-1 block text-[13px] text-muted-foreground">
                  {f.autoApproveHint}
                </span>
                {autoError && (
                  <span role="alert" className="mt-1 block text-[13px] text-destructive">
                    {f.autoApproveError}
                  </span>
                )}
              </label>
              <span className="flex min-h-11 shrink-0 items-center">
                <Switch
                  id="workshop-auto-approve-switch"
                  checked={autoApprove.enabled}
                  disabled={autoBusy}
                  onCheckedChange={(on) => void toggleAutoApprove(on)}
                  data-testid="workshop-auto-approve-switch"
                />
              </span>
            </div>
          )}
          {(!nativeWizard?.show || nativeStage === 1) && <WorkshopReelsList
            reels={reels.filter((r) => !("draft" in r) || !r.draft || r.draft.status !== "draft" ||
              (!r.draft.nativeReview && !nativeReviewIds.includes(r.draft.id)))}
            pending={pendingCards}
            failed={failedReels.filter((draft) => !draft.nativeReview && !nativeReviewIds.includes(draft.id))}
            onRebuild={building !== null || making ? undefined : (id) => {
                    if (guided && pending.some((d) => d.id === id)) {
                      setReviewIds([id]);
                      setDraftsOpen(true);
                    } else if (pending.some((d) => d.id === id && d.style === "scenario"))
                      setDraftsOpen(true);
              else void buildOne(id, false);
            }}
            rebuildBusy={building}
            backings={byPath}
            onApprove={approveOne}
            onSaveCaption={onSaveCaption}
            captionEditable={captionEditable}
            onOpenLibrary={onOpenLibrary}
            onOpenMediaplan={onOpenMediaplan}
          />}
        </>
      )}

      {/* Главная кнопка «Цеха» закреплена внизу видимой области (sticky в прокручиваемом main): всегда видна на телефоне
          и компьютере, остаётся в колонке контента справа от меню. Панель - в потоке, поэтому последние карточки под ней не прячутся. */}
      {active && !nativeWizard?.show && (
        <div
          // Нижний отступ main («Цех» прокручивается в нём) - max(2rem, safe-area): липкая граница считается от него,
          // поэтому сдвигаем панель на этот отступ вниз, чтобы она стояла вплотную к низу экрана, и сами держим safe-area.
          className="sticky bottom-[calc(-1*max(2rem,env(safe-area-inset-bottom)))] z-30 -mb-[max(2rem,env(safe-area-inset-bottom))] mt-6 min-w-0 border-t border-border bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 max-sm:pb-[calc(env(safe-area-inset-bottom)+0.375rem)] max-sm:pt-2"
          data-testid="workshop-sticky-build"
        >
          <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            {plainReady.length > 0 && (
              <Button
                variant="hero"
                size="xl"
                className="h-14 w-full min-w-0 text-base max-sm:h-11 max-sm:text-[15px] sm:w-auto sm:min-w-[300px]"
                disabled={building !== null || making}
                onClick={() => (guided ? setDraftsOpen(true) : void buildAllDrafts())}
                data-testid="workshop-build-all"
              >
                {building ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{" "}
                {guided
                  ? lang === "en"
                    ? "Review drafts"
                    : "Проверить черновики"
                  : f.confirmAll(plainReady.length)}
              </Button>
            )}
            {(plainReady.length === 0 || selected.length > 0 || making) && (
              <Button
                variant={plainReady.length > 0 ? "outline" : "hero"}
                size="xl"
                className="h-14 w-full min-w-0 text-base max-sm:h-11 max-sm:text-[15px] sm:w-auto sm:min-w-[300px]"
                disabled={
                  making ||
                  selected.length === 0 ||
                  Boolean(
                    awaitingPick && currentHookChoices?.some((c) => !c.variants[c.picked]?.trim()),
                  ) ||
                  Boolean(activeMemoryHooks?.texts.some((text) => !text.trim()))
                }
                onClick={() => void collect()}
                data-testid="workshop-make"
              >
                {making ? <LoaderCircle className="animate-spin" /> : <Hammer />} {buildLabel}
                {!making && pickedCount > 0 ? (
                  <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs">
                    {pickedCount}
                  </span>
                ) : null}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Отказ по подписке - окном поверх экрана, а не карточкой внутри «Собери». */}
      <PlanLimitDialog
        error={needPlan && !error ? t.planLimit.leadPlan : error}
        force={needPlan}
        onOpenPlan={
          onOpenPlan
            ? () => {
                setDraftsOpen(false);
                if (focusing) onFocusDraftClose?.();
                onOpenPlan();
              }
            : () => setDraftsOpen(false)
        }
      />

      {/* Закрытый «Сценарный» с замочком: понятно, что для сценарных роликов нужна «База знаний о тебе». */}
      <Dialog open={scenarioLockOpen} onOpenChange={setScenarioLockOpen}>
        <DialogContent
          className="max-h-[90dvh] w-[min(92vw,420px)] max-w-none overflow-y-auto rounded-2xl p-5 pt-10"
          data-testid="workshop-scenario-lock-dialog"
        >
          <DialogTitle className="flex min-w-0 items-center gap-2 pr-6 text-base font-semibold leading-snug">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            {scenarioSamples === "ready" && !manualScenario ? f.scenarioLockTitle : f.modeScenario}
          </DialogTitle>
          <DialogDescription className="min-w-0 text-sm leading-snug" data-testid="workshop-scenario-unpack">
            {scenarioSamples === "ready"
              ? manualScenario
                ? (lang === "en" ? "No account or knowledge base about you needed. Enter a topic and audience to write a story." : "Аккаунт и база знаний о тебе не нужны. Укажи тему и для кого, чтобы написать сценарий.")
                : f.scenarioLockText
              : scenarioSamples === "loading"
                ? t.nav.loading
                : f.typeScenarioLater}
          </DialogDescription>
          {scenarioSamples === "ready" && (
            <div className="flex min-w-0 flex-col gap-2">
              {onOpenUnpack ? (
                <Button
                  type="button"
                  variant="hero"
                  className="h-12 w-full min-w-0 whitespace-normal"
                  onClick={() => {
                    setScenarioLockOpen(false);
                    onOpenUnpack();
                  }}
                  data-testid="workshop-open-unpack"
                >
                  {f.toUnpack}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="h-12 w-full min-w-0 whitespace-normal"
                onClick={() => {
                  writeScenarioUnbound(true);
                  setScenarioUnbound(true);
                  setScenarioAvailable(true);
                  setScenarioOn(true);
                  setScenarioLockOpen(false);
                  if (localScenarioChoice) setScopedScenarioOn(true);
                  else void saveScenario({ data: { enabled: true } }).catch(() => undefined);
                }}
                data-testid="workshop-assemble-unbound"
              >
                {f.assembleUnbound}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

type MadeDrafts = {
  error: string;
  drafts: WorkshopDraft[];
  createdIds?: string[] | undefined;
  usedPreparedStory?: boolean | undefined;
};

function mergeWorkshopDrafts(before: readonly WorkshopDraft[], incoming: readonly WorkshopDraft[]): WorkshopDraft[] {
  const grouped = new Map(incoming.map((draft) => [draft.id, draft]));
  for (const draft of before) if (!grouped.has(draft.id)) grouped.set(draft.id, draft);
  return [...grouped.values()];
}

type HookChoice = { path: string; name: string; variants: string[]; picked: number };

function choicesMatch(choices: HookChoice[] | null, picked: readonly ReachBacking[]): boolean {
  if (!choices || choices.length !== picked.length) return false;
  return choices.every((c, i) => c.path === picked[i]?.path && c.variants.length > 0);
}

/** Шаг потока: крупная карточка с номером; пройденный шаг - галочка вместо номера. */
function StepCard({
  n,
  title,
  done,
  aside,
  testId,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  aside?: string | undefined;
  testId: string;
  children: ReactNode;
}) {
  return (
    <li
      className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"
      data-testid={testId}
    >
      <div className="mb-3 flex min-w-0 items-center gap-3">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
            done
              ? "bg-emerald-600 text-white"
              : "bg-peach text-peach-foreground ring-1 ring-border",
          )}
          aria-hidden="true"
        >
          {done ? <Check className="size-4" /> : n}
        </span>
        <h3 className="min-w-0 flex-1 text-base font-semibold leading-tight sm:text-lg">
          <span className="sr-only">{n}. </span>
          {title}
        </h3>
        {aside ? (
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
            {aside}
          </span>
        ) : null}
      </div>
      {children}
    </li>
  );
}

/** Выбор типа роликов: крупная карточка-переключатель (зона касания не меньше 64px). */
function HookVariantPicker({
  choices,
  backings,
  disabled,
  onPick,
}: {
  choices: HookChoice[];
  backings: readonly ReachBacking[];
  disabled: boolean;
  onPick: (path: string, index: number) => void;
}) {
  const f = useT().workshopFlow;
  const byPath = new Map(backings.map((b) => [b.path, b]));
  return (
    <div className="mt-3 min-w-0 space-y-3" data-testid="workshop-hook-variants">
      <p className="text-xs text-muted-foreground">{f.hookVariantsLead}</p>
      {choices.map((c, i) => {
        const backing = byPath.get(c.path);
        return (
          <div
            key={c.path}
            className="min-w-0 rounded-xl border border-border bg-background p-3"
            data-testid={`workshop-hook-backing-${i}`}
          >
            <div className="flex min-w-0 items-start gap-3">
              <div className="relative aspect-[9/16] w-14 shrink-0 overflow-hidden rounded-md bg-muted sm:w-16">
                {backing ? (
                  <BackingThumb backing={backing} />
                ) : (
                  <span className="flex size-full items-center justify-center text-muted-foreground">
                    <Film className="size-5" aria-hidden="true" />
                  </span>
                )}
              </div>
              <div
                role="radiogroup"
                aria-label={f.hookVariantsAria(c.name)}
                className="min-w-0 flex-1 space-y-1.5"
              >
                {c.variants.map((text, j) => {
                  const checked = c.picked === j;
                  return (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      disabled={disabled}
                      key={j}
                      data-testid={`workshop-hook-variant-${i}-${j}`}
                      className={cn(
                        "flex w-full min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-sm leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-55",
                        checked
                          ? "border-foreground bg-accent"
                          : "border-border hover:bg-accent/60",
                      )}
                      onClick={() => onPick(c.path, j)}
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2",
                          checked ? "border-foreground" : "border-muted-foreground/50",
                        )}
                        aria-hidden="true"
                      >
                        {checked ? <span className="size-2 rounded-full bg-foreground" /> : null}
                      </span>
                      <span className="min-w-0 break-words">
                        <span className="sr-only">{f.hookVariantN(j + 1)}: </span>
                        {text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Абзацы сценарного текста как поля: не меньше трёх (три плашки на видео). */
function scenarioBlocks(text: string): string[] {
  const parts = splitScenarioText(text);
  while (parts.length < 3) parts.push("");
  return parts;
}

function joinBlocks(blocks: readonly string[]): string {
  return blocks
    .map((b) => b.trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Превью черновика - чистая подложка (1.297). Текст на видео сюда не накладываем: в черновике подложка и текст
 * хранятся отдельно, текст правится в полях рядом и вшивается в ролик только при «Подтвердить и собрать».
 */
function DraftPreview({
  draft,
  backing,
}: {
  draft: WorkshopDraft;
  backing: ReachBacking | undefined;
}) {
  const w = useT().workshop;
  return (
    <div
      className="relative aspect-[9/16] w-28 shrink-0 overflow-hidden rounded-md bg-muted sm:w-36"
      aria-label={w.previewAria(draft.name)}
      role="img"
      data-testid="workshop-draft-preview"
    >
      {backing ? (
        <BackingThumb backing={backing} />
      ) : (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <Film className="size-6" aria-hidden="true" />
        </span>
      )}
    </div>
  );
}

type ReviewEdit = {
  action: "none" | "mention" | "keyword";
  body: string;
  handle: string;
  word: string;
  reward: string;
};

function DraftCard({
  guided,
  username,
  reviewEdits,
  draft,
  backing,
  brief,
  accountId,
  manualScenario,
  preparedStoryIdea,
  noteInput: textBriefNote,
  focused = false,
  generationDisabled = false,
  onTextWrite,
  busy,
  filling,
  registerFlush,
  registerScenarioApproval,
  onBuild,
  waitReason,
  note,
  onChange,
  onRemoved,
}: {
  draft: WorkshopDraft;
  backing: ReachBacking | undefined;
  brief: Brief;
  guided: boolean;
  reviewEdits: Map<string, ReviewEdit>;
  username: string;
  accountId?: string | null | undefined;
  manualScenario: boolean;
  preparedStoryIdea?: WorkshopStoryIdea | undefined;
  noteInput: import("@/lib/production-text-brief").ProductionTextNote;
  focused?: boolean;
  generationDisabled?: boolean;
  onTextWrite: (id: string, pending: boolean) => void;
  busy: boolean;
  /** Слово, оффер и описание сейчас подбираются. */
  filling: boolean;
  /** Общая кнопка сборки просит дописать правки этой карточки перед отправкой. */
  registerFlush: (id: string, fn: (() => Promise<void>) | null) => void;
  registerScenarioApproval: (id: string, fn: (() => ReviewedWorkshopScenario | null) | null) => void;
  /** «Подтвердить и собрать» только этот черновик; без него кнопка неактивна (идёт другая сборка). */
  onBuild?: (() => void) | undefined;
  /** Почему кнопка сейчас неактивна (отправляется другой черновик, пишутся тексты). */
  waitReason?: string | undefined;
  /** Почему сервер не взял этот черновик в сборку. */
  note?: string | undefined;
  onChange: (next: WorkshopDraft) => void;
  onRemoved: () => void;
}) {
  const t = useT();
  const w = t.workshop;
  const f = t.workshopFlow;
  const { lang } = useLang();
  const update = useServerFn(updateWorkshopDraft);
  const remove = useServerFn(deleteWorkshopDraft);
  const generate = useServerFn(generateHookPreview);
  const regenerateScenario = useServerFn(regenerateScenarioDraft);
  const scenario = draft.style === "scenario";
  const [hook, setHook] = useState(draft.hookText);
  /** Сценарный ролик: каждый абзац - отдельная плашка на видео и отдельное поле. */
  const [blocks, setBlocks] = useState<string[]>(() => scenarioBlocks(draft.hookText));
  const previous = guided ? reviewEdits.get(draft.id) : undefined;
  const initialCall = draft.codeWord
    ? reelCaption(hook, draft.codeWord, lang, brief.tone, draft.reward)
    : "";
  const initialBody =
    guided && initialCall && draft.caption.endsWith(initialCall)
      ? draft.caption.slice(0, -initialCall.length).trimEnd()
      : draft.caption;
  const [body, setCaption] = useState(previous?.body ?? initialBody);
  const [action, setAction] = useState<ReviewEdit["action"]>(
    previous?.action ?? (draft.codeWord ? "keyword" : "none"),
  );
  const [handle, setHandle] = useState(previous?.handle ?? username.replace(/^@/, ""));
  const [word, setWord] = useState(previous?.word ?? draft.codeWord);
  const [reward, setReward] = useState(previous?.reward ?? draft.reward);
  useEffect(() => {
    if (guided) reviewEdits.set(draft.id, { action, body, handle, word, reward });
  }, [guided, draft.id, reviewEdits, action, body, handle, word, reward]);
  const [saving, setSaving] = useState(false);
  const [writing, setWriting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [err, setErr] = useState("");
  const latestEdit = useRef(0);
  const locked = draft.status !== "draft";
  const covered = useKeywordBotCovers(optionalCodeWord(word));

  const keyword = optionalCodeWord(word);
  const ending = !guided
    ? ""
    : action === "mention" && handle
      ? "@" + handle
      : action === "keyword" && keyword && covered && reward.trim()
        ? reelCaption(hook, keyword, lang, brief.tone, reward)
        : "";
  const caption =
    ending && !body.trimEnd().endsWith(ending)
      ? [body.trimEnd(), ending].filter(Boolean).join("\n\n")
      : body;
  const invalidAction =
    guided &&
    ((action === "mention" && !handle) ||
      (action === "keyword" && (!keyword || !covered || !reward.trim())) ||
      caption.length > SCENARIO_CAPTION_MAX);
  const loadedDraft = useRef({ id: draft.id, scenario });
  useEffect(() => {
    const sameEditor = loadedDraft.current.id === draft.id && loadedDraft.current.scenario === scenario;
    loadedDraft.current = { id: draft.id, scenario };
    // A blur-save updates the persisted row asynchronously. Rehydrating an already
    // open scenario from that response can overwrite a newer visible edit.
    // Generation is explicit and applies its own pair below; background refreshing
    // may update status but cannot replace the text being reviewed.
    if ((scenario || guided) && sameEditor) return;
    setHook(draft.hookText);
    setBlocks(scenarioBlocks(draft.hookText));
    setCaption(draft.caption);
    setWord(draft.codeWord);
    setReward(draft.reward);
  }, [guided, draft.id, scenario, draft.hookText, draft.caption, draft.codeWord, draft.reward]);

  const inFlight = useRef(Promise.resolve(true));
  const save = async (patch: {
    hookText?: string;
    caption?: string;
    codeWord?: string;
    reward?: string;
  }) => {
    const changed =
      (patch.hookText !== undefined && patch.hookText !== draft.hookText) ||
      (patch.caption !== undefined && patch.caption !== draft.caption) ||
      (patch.codeWord !== undefined && optionalCodeWord(patch.codeWord) !== draft.codeWord) ||
      (patch.reward !== undefined && patch.reward !== draft.reward);
    if (!changed || locked) return true;
    const edit = latestEdit.current;
    setSaving(true);
    setErr("");
    try {
      const result = inFlight.current.then(() => update({ data: { id: draft.id, ...patch } }));
      inFlight.current = result.then(
        (res) => res.ok,
        () => false,
      );
      const res = await result;
      if (res.ok) {
        if (!scenario || edit === latestEdit.current) onChange(res.draft);
        return true;
      } else setErr(res.error);
      return false;
    } catch {
      setErr(w.saveError);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  flushRef.current = async () => {
    await inFlight.current;
    if (
      invalidAction ||
      !hook.trim() ||
      writing ||
      removing ||
      !(await save({ hookText: hook, caption, codeWord: optionalCodeWord(word), reward }))
    ) {
      throw new Error(w.saveError);
    }
  };
  const review = reviewedWorkshopScenario.safeParse({ hookText: joinBlocks(blocks), caption });
  const approvalRef = useRef<ReviewedWorkshopScenario | null>(null);
  approvalRef.current =
    review.success && !invalidAction && !writing && !removing ? review.data : null;
  useEffect(() => {
    if (scenario) {
      registerScenarioApproval(draft.id, () => approvalRef.current);
      return () => registerScenarioApproval(draft.id, null);
    }
    registerFlush(draft.id, () => flushRef.current());
    return () => registerFlush(draft.id, null);
  }, [draft.id, registerFlush, registerScenarioApproval, scenario]);

  const currentAccount = useRef({ accountId, manualScenario, preparedStoryIdea, generation: 0 });
  if (currentAccount.current.accountId !== accountId ||
      currentAccount.current.manualScenario !== manualScenario || currentAccount.current.preparedStoryIdea !== preparedStoryIdea)
    currentAccount.current = { accountId, manualScenario, preparedStoryIdea, generation: currentAccount.current.generation + 1 };
  const another = async () => {
    const requestedScope = currentAccount.current.generation;
    setWriting(true);
    onTextWrite(draft.id, true);
    setErr("");
    if (scenario) {
      try {
        const incomplete = manualScenario && !preparedStoryIdea
          ? manualScenarioBriefError(textBriefNote.topic, textBriefNote.audience, lang) : null;
        if (incomplete) { setErr(incomplete); return; }
        const res = await regenerateScenario({
          data: { id: draft.id, brief: preparedStoryIdea
            ? preparedWorkshopStoryBrief(accountId ?? null, preparedStoryIdea, lang, brief.tone)
            : productionTextBriefInput(brief, lang, accountId, textBriefNote, manualScenario) },
        });
        if (currentAccount.current.generation !== requestedScope) return;
        if (res.ok && res.draft.id === draft.id && res.draft.style === "scenario") {
          latestEdit.current += 1;
          setHook(res.draft.hookText);
          setBlocks(scenarioBlocks(res.draft.hookText));
          setCaption(res.draft.caption);
          onChange(res.draft);
        } else setErr(res.ok ? w.generateError : res.error);
      } catch {
        setErr(w.generateError);
      } finally {
        setWriting(false);
        onTextWrite(draft.id, false);
      }
      return;
    }
    try {
      const res = await generate({
        data: {
          ...productionTextBriefInput(brief, lang, accountId, textBriefNote, manualScenario),
          codeWord: typeof accountId === "string" ? "" : optionalCodeWord(word),
          count: 1,
        },
      });
      if (currentAccount.current.generation !== requestedScope) return;
      if ("error" in res && res.error) {
        setErr(res.error);
        return;
      }
      const next = hookForVideo(res.hooks[0] ?? "");
      if (next) {
        setHook(next);
        await save({ hookText: next });
      }
    } catch {
      setErr(w.generateError);
    } finally {
      setWriting(false);
      onTextWrite(draft.id, false);
    }
  };

  const autoCaption = reelCaption(hook, word, lang, brief.tone, reward);
  const status =
    draft.status === "building"
      ? w.statusBuilding
      : draft.status === "built"
        ? w.statusBuilt
        : w.statusDraft;
  const fieldId = (k: string) => `wd-${draft.id}-${k}`;

  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3"
      data-testid="workshop-draft"
      data-draft-id={draft.id}
      data-status={draft.status}
    >
      <div className="flex min-w-0 gap-3">
        {guided ? (
          <button
            type="button"
            className="w-28 shrink-0 self-start sm:w-40"
            aria-label={lang === "en" ? "Edit video text" : "Изменить текст на видео"}
            onClick={() => document.getElementById(fieldId(scenario ? "block-0" : "hook"))?.focus()}
          >
            <PodlozhkaPreview
              videoUrl={backing?.url}
              posterUrl={backing?.posterUrl ?? backing?.fallbackPosterUrl}
              text={scenario ? joinBlocks(blocks) : hook}
              mode={scenario ? "scenario" : "simple"}
              textStyle={draft.textStyle}
              emptyLabel={f.previewEmpty}
              testId={"review-" + draft.id}
            />
          </button>
        ) : (
          <DraftPreview draft={draft} backing={backing} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                draft.status === "building"
                  ? "bg-peach text-peach-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {draft.status === "building" && (
                <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
              )}
              <span className="truncate">{status}</span>
            </span>
            {scenario && (
              <span
                className="inline-flex shrink-0 items-center rounded-full bg-peach px-2 py-0.5 text-[11px] font-semibold text-peach-foreground"
                data-testid="workshop-scenario-badge"
              >
                {w.scenarioBadge}
              </span>
            )}
            {saving && <span className="text-[11px] text-muted-foreground">{w.saving}</span>}
          </div>
          {scenario ? (
            <fieldset className="min-w-0 space-y-2" data-testid="workshop-scenario-blocks">
              <legend className="text-xs text-muted-foreground">{w.scenarioHookLabel}</legend>
              {blocks.map((b, i) => (
                <div key={i} className="min-w-0">
                  <label
                    htmlFor={fieldId(`block-${i}`)}
                    className="text-[11px] text-muted-foreground"
                  >
                    {f.blockLabel(i + 1)}
                  </label>
                  <Textarea
                    id={fieldId(`block-${i}`)}
                    value={b}
                    maxLength={SCENARIO_TEXT_MAX}
                    rows={3}
                    disabled={locked || writing}
                    onChange={(e) => {
                      const next = blocks.map((x, j) =>
                        j === i ? e.target.value.replace(/\s*\n\s*/g, " ") : x,
                      );
                      latestEdit.current += 1;
                      setBlocks(next);
                      setHook(joinBlocks(next));
                    }}
                    onBlur={() => void save({ hookText: joinBlocks(blocks), caption })}
                    className="mt-0.5 min-h-0 text-sm"
                    data-testid="workshop-scenario-block"
                  />
                </div>
              ))}
            </fieldset>
          ) : (
            <>
              <label htmlFor={fieldId("hook")} className="text-xs text-muted-foreground">
                {w.hookLabel}
              </label>
              <Textarea
                id={fieldId("hook")}
                value={hook}
                maxLength={HOOK_TEXT_MAX}
                rows={3}
                disabled={locked || writing}
                onChange={(e) => setHook(e.target.value)}
                onBlur={() => void save({ hookText: hook })}
                className="min-h-0 text-sm"
              />
            </>
          )}
          {!locked && <p className="text-[11px] text-muted-foreground">{f.textOnVideoNote}</p>}
          {!locked && (
            <Button
              variant="ghost"
              size="sm"
              className="self-start px-2"
              disabled={writing || saving || generationDisabled}
              onClick={() => void another()}
              data-testid="workshop-write-draft"
            >
              {writing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{" "}
              {focused && scenario
                ? lang === "en" ? "Write a scenario and caption" : "Написать сценарий и описание"
                : w.another}
            </Button>
          )}
        </div>
      </div>

      {scenario && (
        <ScenarioReaderButton script={joinBlocks(blocks)} disabled={writing} />
      )}

      {draft.failed && draft.status === "draft" && (
        <p className="text-xs text-destructive">{w.failed}</p>
      )}

      {guided && (
        <fieldset disabled={locked || filling || writing || busy} className="space-y-2">
          <legend className="text-sm font-medium">
            {lang === "en" ? "Call to action" : "Призыв"}
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {(["none", "mention", "keyword"] as const).map((choice, index) => (
              <Button
                key={choice}
                size="sm"
                variant={action === choice ? "secondary" : "outline"}
                aria-pressed={action === choice}
                type="button"
                onClick={() => {
                  if (choice === action) return;
                  setAction(choice);
                  if (choice !== "keyword") {
                    setWord("");
                    setReward("");
                  }
                }}
              >
                {
                  (lang === "en"
                    ? ["No CTA", "Mention profile", "Keyword"]
                    : ["Без призыва", "Упомянуть профиль", "Кодовое слово"])[index]
                }
              </Button>
            ))}
          </div>
          {action === "mention" && (
            <Input
              value={handle}
              aria-label={lang === "en" ? "Profile handle" : "Имя профиля"}
              placeholder="@profile"
              maxLength={64}
              onChange={(e) => setHandle(e.target.value.replace(/[^\p{L}\p{N}_.-]/gu, ""))}
            />
          )}
          {action === "keyword" && !covered && (
            <p role="status" className="text-xs text-muted-foreground">
              {lang === "en"
                ? "Keyword delivery isn't verified for this Reel. Choose a mention or no CTA."
                : "Доставка по слову для этого ролика не подтверждена. Выбери упоминание или «Без призыва»."}
            </p>
          )}
        </fieldset>
      )}
      {(guided ? action === "keyword" : !scenario) && (
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={fieldId("word")} className="text-xs text-muted-foreground">
              {w.codeWordLabel}
            </label>
            <Input
              id={fieldId("word")}
              value={word}
              maxLength={CODE_WORD_MAX + 4}
              placeholder={w.codeWordPlaceholder}
              disabled={locked || filling}
              onChange={(e) => setWord(e.target.value)}
              onBlur={() => {
                if (guided) return;
                const next = optionalCodeWord(word);
                setWord(next);
                // Слово в готовом призыве описания меняем вместе с полем.
                const nextCaption = retargetCaption(
                  caption,
                  { word: draft.codeWord, reward: "" },
                  { word: next, reward: "" },
                );
                if (nextCaption !== caption) setCaption(nextCaption);
                void save({
                  codeWord: next,
                  ...(nextCaption !== caption ? { caption: nextCaption } : {}),
                });
              }}
              className="mt-1 uppercase placeholder:normal-case"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor={fieldId("reward")} className="text-xs text-muted-foreground">
              {w.rewardLabel}
            </label>
            <Input
              id={fieldId("reward")}
              value={reward}
              maxLength={CODE_WORD_REWARD_MAX}
              placeholder={w.rewardPlaceholder}
              disabled={locked || filling || !optionalCodeWord(word)}
              onChange={(e) => setReward(e.target.value)}
              onBlur={() => {
                if (guided) return;
                const nextCaption = retargetCaption(
                  caption,
                  { word: "", reward: draft.reward },
                  { word: "", reward: reward.trim() },
                );
                if (nextCaption !== caption) setCaption(nextCaption);
                void save({ reward, ...(nextCaption !== caption ? { caption: nextCaption } : {}) });
              }}
              className="mt-1"
            />
          </div>
        </div>
      )}
      {(!scenario || guided) && (!guided || covered) && optionalCodeWord(word) && (
        <p
          className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground"
          data-testid="workshop-bot-hint"
        >
          <Bot className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{covered ? w.botCovers : t.keywordBots.workshopHint}</span>
        </p>
      )}

      <div className="min-w-0">
        <label htmlFor={fieldId("caption")} className="text-xs text-muted-foreground">
          {w.captionLabel}
        </label>
        <Textarea
          id={fieldId("caption")}
          value={body}
          maxLength={SCENARIO_CAPTION_MAX}
          rows={scenario ? 5 : 2}
          placeholder={scenario
            ? focused ? (lang === "en" ? "Write a caption with OKI, or add your own" : "Попроси OKI написать описание или впиши своё") : undefined
              : guided
                ? lang === "en"
                  ? "Add a caption"
                  : "Добавь описание"
                : autoCaption
          }
          disabled={locked || filling || writing}
          onChange={(e) => {
            latestEdit.current += 1;
            setCaption(e.target.value);
          }}
          onBlur={() => void save(scenario ? { hookText: joinBlocks(blocks), caption } : { caption })}
          className="mt-1 min-h-0 text-sm"
        />
        {filling && (
          <p
            className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"
            data-testid="workshop-filling"
          >
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> {w.filling}
          </p>
        )}
        {ending && <p className="break-words text-sm">{ending}</p>}
        {caption.length > SCENARIO_CAPTION_MAX && (
          <p role="alert">{lang === "en" ? "Shorten the caption" : "Сократи описание"}</p>
        )}
        {!guided && !scenario && !caption.trim() && !locked && !filling && (
          <p className="mt-1 text-[11px] text-muted-foreground">{w.captionAuto}</p>
        )}
      </div>

      {err && (
        <p role="alert" className="text-xs text-destructive">
          {err}
        </p>
      )}

      {draft.status === "building" ? (
        <p className="text-xs text-muted-foreground">{w.buildingNote}</p>
      ) : (
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button
            variant="hero"
            size="lg"
            className="min-w-0 flex-1 sm:flex-none"
            disabled={
              !onBuild ||
              invalidAction ||
              busy ||
              removing ||
              writing ||
              (scenario ? !review.success : !hook.trim())
            }
            onClick={() => onBuild?.()}
            data-testid="workshop-build"
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <Hammer />}{" "}
            {guided ? (lang === "en" ? "Render video" : "Собрать ролик") : f.confirmOne}
          </Button>
          {(() => {
            const reason = note ?? waitReason ?? (scenario && !review.success
              ? (lang === "en" ? "Complete the three story blocks and caption before building." : "Заполни три части сценария и описание перед сборкой.")
              : !hook.trim() ? f.needHook : "");
            if (!reason) return null;
            return (
              <p
                className={cn("w-full min-w-0 text-xs", note ? "text-destructive" : "text-muted-foreground")}
                role={note ? "alert" : "status"}
                data-testid="workshop-build-reason"
              >
                {reason}
              </p>
            );
          })()}
          <Button
            variant="ghost"
            size="lg"
            className="shrink-0 text-muted-foreground"
            disabled={removing || busy}
            aria-label={w.removeAria(draft.name)}
            onClick={async () => {
              setRemoving(true);
              try {
                const res = await remove({ data: { id: draft.id } });
                if (res.ok) onRemoved();
                else setErr(res.error ?? w.saveError);
              } catch {
                setErr(w.saveError);
              } finally {
                setRemoving(false);
              }
            }}
          >
            {removing ? <LoaderCircle className="animate-spin" /> : <Trash2 />} {w.remove}
          </Button>
        </div>
      )}
    </article>
  );
}
