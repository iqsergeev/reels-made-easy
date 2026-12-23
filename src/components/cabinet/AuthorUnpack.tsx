/**
 * «Распаковка» с OKI (?section=unpack, 1.235): две части на одной странице.
 * 1) Интервью - вопрос за вопросом, OKI переспрашивает на общие ответы; прогресс сохраняется после каждого ответа.
 * 2) Профиль - собран только из ответов (у пунктов видно, из какого ответа), можно поправить и подтвердить;
 *    подтверждение заполняет данные для генерации (раньше это была «Ниша»).
 * После подтверждённого профиля ведём в «Цех»: там на подложках пишутся сценарии и собираются ролики (1.338).
 * Логика - src/lib/author-unpack*.ts.
 */
import { OkiFace } from "./OkiFace";
import { MemoryPortrait } from "@/components/cabinet/MemoryPortrait";
import type { ChatAccount } from "@/lib/chat-account";
import { useStickToBottom } from "@/lib/feed-scroll";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { CharCounter } from "./CharCounter";
import { PlanLimitCard } from "./PlanLimitCard";
import { isPlanLimitError } from "@/lib/plan-limit";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUp, Check, LoaderCircle, Lock, Pencil, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import {
  OKI_NAME,
  UNCLEAR,
  firstExpressQuestion,
  firstQuickQuestion,
  type AuthorProfile,
  type Item,
  type ProfileListField,
  type ProfileTextField,
  type ExpressKit,
} from "@/lib/author-unpack";
import {
  answerAuthorUnpack,
  buildAuthorProfile,
  confirmAuthorProfile,
  continueToFullUnpack,
  generateAuthorKit,
  getAuthorUnpack,
  restartAuthorUnpack,
  startAuthorUnpack,
  startDeepUnpack,
  type AuthorUnpackResult,
  type AuthorUnpackState,
} from "@/lib/author-unpack.functions";
import {
  OkiAutoplayToggle,
  OkiComposerDictation,
  OkiSpeakButton,
  OkiTalkButton,
} from "./OkiVoiceControls";
import { OkiVoiceBar } from "./OkiVoiceBar";
import { cancelVoiceDictation } from "./VoiceDictationButton";
import { OkiSalesCard } from "./OkiSalesCard";
import { OkiFeedbackCard } from "./OkiFeedbackCard";
import { UnpackExtraSettings } from "./UnpackExtraSettings";
import type { DirectionCard } from "@/lib/direction-card";

/** Однострочное поле, которое растёт вместе с текстом, не выше max (px). */
function resizeComposerInput(el: HTMLTextAreaElement | null, max = 128) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${Math.min(el.scrollHeight, max)}px`;
}

export const RU = {
  title: "База знаний о тебе",
  lead: "Что OKI знает о тебе и твоём аккаунте.",
  why: "Порядок такой: сначала база знаний о тебе - я собираю твой профиль, потом подложки в «Производстве». На подложках пишутся тексты и собираются ролики под тебя и твоих клиентов, а не общие шаблоны.",
  steps: ["Интервью", "Профиль"],
  hello:
    "Привет! Я OKI. Сначала спрошу, зачем тебе ролики и какое целевое действие, потом остальные вопросы по одному. Отвечай как другу, можно голосом. Если ответишь общими словами - переспрошу по текущему вопросу. Начнём - ответь на первый вопрос ниже.",
  helloExpress: (n: number) =>
    `Привет! Я OKI. Всего ${n} коротких вопросов, по одному - минут пять. Отвечай как другу, можно голосом. Сразу после них я напишу хуки-заголовки, текст на подложку и призыв к действию под тебя.`,
  modeTitle: "Как знакомимся?",
  modeLead:
    "Выбери, как обновить базу знаний о тебе. Позже из быстрого варианта можно дойти до подробного, ответы сохранятся.",
  modeOki:
    "Привет! Я OKI. Могу познакомиться с тобой быстро - минут за пять, или подробно, чтобы всё получилось точно под тебя. Как удобнее?",
  modeExpress: "Быстро, ~5 мин",
  modeExpressHint: (n: number) =>
    `${n} коротких вопросов, и сразу хуки-заголовки, текст на подложку и призыв`,
  modeFull: "Подробно",
  modeFullHint: "Глубокое интервью, проверка профиля и точные хуки, заголовки и описания",
  draftBadge: "Черновик",
  draftNote: "Это черновик - без полной привязки к твоей нише.",
  kitTitle: "Хуки и тексты готовы",
  kitLead:
    "Хуки, тексты на подложку и призыв к действию подготовлены из твоих ответов. Они сами подставятся в ролики, когда будешь собирать их в «Производстве».",
  kitBuilding: "OKI пишет хуки, текст на подложку и призыв. Это до минуты.",
  kitRetry: "Написать хуки и текст",
  kitHint:
    "Призыв попадёт в описание постов для твоей страницы, а всё, что ты уже вписал сам, остаётся как есть.",
  draftNoteMore:
    "Набор ниже примерный, по быстрым ответам. Пройди полную базу знаний о тебе - я задам только то, чего ещё не знаю, и варианты станут точными.",
  draftNoteFree:
    "Набор ниже примерный, по быстрым ответам. Полная база знаний о тебе доступна с подпиской - с ней варианты станут точными.",
  draftFull: "Пройти полную базу знаний о тебе",
  draftConfirmed:
    "Черновик профиля сохранён. Хуки, текст на подложку и призыв пишутся под тебя, пока примерно.",
  start: "Начать",
  resume: (n: number) => `Продолжим с вопроса ${n}`,
  questionN: (n: number, t: number) => `Вопрос ${Math.min(n, t)} из ${t}`,
  progressShort: (n: number, t: number) => `${Math.min(n, t)}/${t}`,
  q1Hint: "Например: «Чтобы зритель написал в директ» или «Чтобы человек подписался».",
  q1Chips: ["Написать в директ", "Подписаться", "Купить"],
  stepsLocked: "откроется после интервью",
  stepsLockedHint: "Профиль откроется после интервью",
  retry: "Попробовать снова",
  progress: (d: number, t: number) => `Вопрос ${Math.min(d + 1, t)} из ${t}`,
  placeholder: "Напиши ответ…",
  send: "Отправить",
  skip: "Пропустить",
  thinking: "OKI думает…",
  building: "OKI собирает твой профиль из ответов. Это до минуты.",
  buildRetry: "Собрать профиль",
  profileTitle: "Твой профиль",
  profileLead:
    "Всё взято только из твоих ответов. Где не хватает - стоит «[уточнить]». Поправь, если что-то не так.",
  fromAnswers: (n: number[]) => (n.includes(0) ? "написал ты" : `ответ ${n.join(", ")}`),
  edit: "Поправить",
  doneEdit: "Готово",
  confirm: "Всё верно - сохранить",
  confirmed: "Профиль сохранён. Теперь хуки, заголовки и описания пишутся под тебя.",
  deep: (n: number) => `Ещё вопросы - глубже (осталось ${n})`,
  restart: "Пройти заново",
  error: "Не получилось. Попробуй ещё раз.",
  loadError: "Не получилось загрузить интервью. Попробуй ещё раз.",
  soon: "База знаний о тебе скоро заработает. Загляни чуть позже.",
  fields: {
    summary: "Как я тебя понял",
    about: "Кто ты",
    offer: "Что продаёшь",
    client: "Твой клиент",
    tone: "Как ты говоришь",
    pains: "Боли клиента его словами",
    desires: "Чего он хочет",
    tried: "Что уже пробовал",
    fears: "Страхи и сомнения",
    faq: "Частые вопросы",
    results: "Результаты и цифры",
    myths: "С чем ты не согласен",
    taboo: "О чём не говорим в камеру",
    nowAfter: "Сейчас / потом",
    stories: "Истории",
  },
  storyParts: {
    title: "О чём",
    failure: "Попытки и провалы",
    sharp: "Самый острый момент",
    ending: "Чем закончилось",
  },
  now: "Сейчас",
  after: "Потом",
  onePerLine: "Каждый пункт с новой строки",
  empty: "Пока пусто",
  toStudio: "Перейти в «Производство»",
  nextTitle: "Дальше - «Производство»",
  nextNoBackings:
    "Профиль готов. Следующий шаг - подложки: короткие видео, где ты в кадре. Добавь их в «Производстве» - на них пишутся тексты и собираются ролики.",
  nextHasBackings:
    "Профиль готов. Подложки у тебя уже есть - собери ролик в «Производстве»: там на подложках пишутся тексты.",
  nextUnknown:
    "Профиль готов. Следующий шаг - в «Производстве»: там на подложках пишутся тексты и собираются ролики.",
  nextAddBackings: "Добавить подложки в «Производстве»",
  chatShow: (n: number) =>
    `Переписка с OKI: ${n} ${n === 1 ? "ответ" : n >= 2 && n <= 4 ? "ответа" : "ответов"}`,
  chatOpen: "Показать",
  chatClose: "Свернуть",
};

export const EN: typeof RU = {
  ...RU,
  title: "Knowledge base about you",
  lead: "What OKI knows about you and your account.",
  why: "The order: first the knowledge base about you - I build your profile, then backing videos in the Workshop. Texts are written and reels are built on your backing videos, for you and your clients, not generic templates.",
  hello:
    "Hi! I'm OKI. First I'll ask why you need the videos and what the target action is, then the other questions one at a time. Answer like you would a friend, voice is fine. If you answer in general words, I'll ask again about the current question. Let's start - answer the first question below.",
  helloExpress: (n: number) =>
    `Hi! I'm OKI. Just ${n} short questions, one at a time - about five minutes. Answer like you would a friend, voice is fine. Right after, I'll write hook titles, clip text and a call to action for you.`,
  modeTitle: "How do we get acquainted?",
  modeLead:
    "Choose how to fill in the knowledge base about you. You can move from the quick one to the detailed one later, your answers stay.",
  modeOki:
    "Hi! I'm OKI. I can get to know you quickly - in about five minutes, or in detail so everything fits you exactly. What suits you?",
  modeExpress: "Quick, ~5 min",
  modeExpressHint: (n: number) =>
    `${n} short questions, then hook titles, clip text and a call to action`,
  modeFull: "Detailed",
  modeFullHint: "A deep interview, profile review and precise hooks, titles and captions",
  draftBadge: "Draft",
  draftNote: "This is a draft - not fully tied to your niche.",
  draftNoteMore:
    "The kit below is approximate, based on quick answers. Go through full knowledge base about you - I'll only ask what I don't know yet, and the options will become precise.",
  draftNoteFree:
    "The kit below is approximate, based on quick answers. Full knowledge base about you is available with a subscription - it makes the options precise.",
  draftFull: "Go through full knowledge base about you",
  draftConfirmed:
    "The profile draft is saved. Hooks, clip text and a call to action are written for you, roughly for now.",
  kitTitle: "Hooks and texts are ready",
  kitLead:
    "Hooks, clip texts and a call to action are prepared from your answers. They fill into your reels on their own when you build them in the Workshop.",
  kitBuilding: "OKI is writing hooks, clip text and a call to action. Up to a minute.",
  kitRetry: "Write hooks and text",
  kitHint:
    "The call to action goes into the captions of posts for your page, and anything you wrote yourself stays as is.",
  start: "Start",
  resume: (n: number) => `Let's continue from question ${n}`,
  questionN: (n: number, t: number) => `Question ${Math.min(n, t)} of ${t}`,
  progressShort: (n: number, t: number) => `${Math.min(n, t)}/${t}`,
  q1Hint: "For example: «So the viewer writes in Direct» or «So the person follows».",
  q1Chips: ["Write in Direct", "Follow", "Buy"],
  stepsLocked: "opens after the interview",
  retry: "Try again",
  progress: (d: number, t: number) => `Question ${Math.min(d + 1, t)} of ${t}`,
  placeholder: "Write your answer…",
  send: "Send",
  skip: "Skip",
  thinking: "OKI is thinking…",
  building: "OKI is building your profile from your answers. Up to a minute.",
  buildRetry: "Build profile",
  profileTitle: "Your profile",
  profileLead:
    "Everything comes only from your answers. Gaps are marked «[уточнить]». Fix anything that's off.",
  fromAnswers: (n: number[]) => (n.includes(0) ? "written by you" : `answer ${n.join(", ")}`),
  edit: "Edit",
  doneEdit: "Done",
  confirm: "Looks right - save",
  confirmed: "Profile saved. Hooks, titles and captions are now written for you.",
  deep: (n: number) => `More questions - go deeper (${n} left)`,
  restart: "Start over",
  error: "Something went wrong. Try again.",
  loadError: "Couldn't load the interview. Try again.",
  soon: "The knowledge base about you is coming soon. Check back a bit later.",
  toStudio: "Open the Workshop",
  nextTitle: "Next - the Workshop",
  nextNoBackings:
    "Your profile is ready. The next step is backing videos: short clips with you in frame. Add them in the Workshop - texts are written and reels are built on them.",
  nextHasBackings:
    "Your profile is ready. You already have backing videos - build a reel in the Workshop, where texts are written on them.",
  nextUnknown:
    "Your profile is ready. The next step is in the Workshop: texts are written and reels are built on your backing videos.",
  nextAddBackings: "Add backing videos in the Workshop",
  chatShow: (n: number) => `Chat with OKI: ${n} ${n === 1 ? "answer" : "answers"}`,
  chatOpen: "Show",
  chatClose: "Hide",
};

const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5";
const blackBtn =
  "inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-2 text-center text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const greyBtn =
  "inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-2 text-center text-[15px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
const bubble =
  "max-w-[88%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-3 text-[17px] leading-[1.6]";

function OkiAvatar({ size = 36 }: { size?: number }) {
  return (
    <OkiFace state="idle" size={size} label={OKI_NAME} />
  );
}

function OkiBubble({
  children,
  testId,
  speech,
  autoPlayToken,
}: {
  children: React.ReactNode;
  testId?: string;
  speech?: string;
  autoPlayToken?: string;
}) {
  return (
    <div className="flex min-w-0 items-end justify-start gap-2" data-testid={testId}>
      <OkiAvatar size={32} />
      <div className={cn(bubble, "chat-bot-bubble text-foreground")}>{children}</div>
      {speech ? (
        <OkiSpeakButton text={speech} {...(autoPlayToken ? { autoPlayToken } : {})} />
      ) : null}
    </div>
  );
}

function UserBubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 justify-end">
      <div className={cn(bubble, "chat-user-bubble")}>{children}</div>
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-[14px] text-muted-foreground" role="status">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

function Unclear({ text }: { text: string }) {
  if (!text.includes(UNCLEAR)) return <>{text}</>;
  const clean = text.replace(UNCLEAR, "").trim();
  return (
    <>
      {clean}{" "}
      <span className="whitespace-nowrap rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">
        {UNCLEAR}
      </span>
    </>
  );
}

export function AuthorUnpack({
  onOpenStudio,
  onOpenSubscription,
  onBriefSaved,
  socialAccounts,
}: {
  onOpenStudio?: () => void;
  onOpenSubscription?: () => void;
  onBriefSaved?: (card: DirectionCard) => void;
  socialAccounts?: ChatAccount[];
}) {
  const { lang } = useLang();
  const t = lang === "en" ? EN : RU;
  const load = useServerFn(getAuthorUnpack);
  const start = useServerFn(startAuthorUnpack);
  const answer = useServerFn(answerAuthorUnpack);
  const build = useServerFn(buildAuthorProfile);
  const confirm = useServerFn(confirmAuthorProfile);
  const deep = useServerFn(startDeepUnpack);
  const fullUnpack = useServerFn(continueToFullUnpack);
  const restart = useServerFn(restartAuthorUnpack);
  const makeKit = useServerFn(generateAuthorKit);

  const [state, setState] = useState<AuthorUnpackState | null>(null);
  const [busy, setBusy] = useState<null | "answer" | "build" | "confirm" | "start" | "kit">(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [pendingAnswer, setPendingAnswer] = useState("");
  const [draft, setDraft] = useState<AuthorProfile | null>(null);
  const [editing, setEditing] = useState(false);
  /** Переписка интервью над готовым профилем свёрнута, пока человек сам её не откроет. */
  const [chatOpen, setChatOpen] = useState(false);
  /** Режим, выбранный на старте (пока ответов нет). */
  const [chosen, setChosen] = useState<null | "express" | "full">(null);
  const buildTried = useRef(false);
  const startTried = useRef(false);
  const generateTried = useRef(false);
  /** Ответы были уже при открытии раздела - OKI говорит «продолжаем», а не здоровается заново. */
  const resumed = useRef<boolean | null>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  const stickFeedToEnd = useStickToBottom(feedEnd);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const loadFailed = useRef(false);

  const apply = useCallback((res: AuthorUnpackResult) => {
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError("");
    if (resumed.current === null) resumed.current = res.started && res.history.length > 0;
    setState(res);
    setDraft(res.profile);
  }, []);

  const run = useCallback(
    async (kind: NonNullable<typeof busy>, fn: () => Promise<AuthorUnpackResult>) => {
      setBusy(kind);
      try {
        apply(await fn());
      } catch {
        setError(t.error);
      } finally {
        setBusy(null);
      }
    },
    [apply, t.error],
  );

  const reload = useCallback(() => {
    loadFailed.current = false;
    setError("");
    setState(null);
    void load()
      .then((res) => {
        apply(res);
        if (!res.ok) loadFailed.current = true;
      })
      .catch(() => {
        loadFailed.current = true;
        setError(t.loadError);
      });
  }, [apply, load, t.loadError]);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Интервью этапа закончено - сразу собираем профиль (один раз за заход, дальше - кнопкой).
  useEffect(() => {
    if (state?.needsProfile && !buildTried.current && !busy) {
      buildTried.current = true;
      void run("build", () => build());
    }
  }, [state?.needsProfile, busy, build, run]);

  useEffect(() => {
    // Только лента и только если человек у низа (порог 80 px): scrollIntoView двигал и страницу, экран прыгал при прокрутке (1.388).
    if (state?.status === "interview") stickFeedToEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.history.length, state?.current?.text, busy, state?.status]);

  // Не ждём кнопку «Начать»: если вопроса ещё нет, сеем его на сервере, а на экране уже запасной первый вопрос.
  useEffect(() => {
    if (!state?.available || state.status !== "interview" || state.current || state.needsProfile)
      return;
    if (busy || startTried.current) return;
    // Ответов ещё нет - сначала человек выбирает режим (быстро или подробно).
    if (!chosen && state.history.length === 0) return;
    startTried.current = true;
    void run("start", () => start({ data: { lang, ...(chosen ? { mode: chosen } : {}) } }));
  }, [state, busy, lang, run, start, chosen]);

  // Экспресс закончен: профиль-черновик сохранён, сразу пишем хуки-заголовки, текст на подложку и призыв (один раз за заход).
  // Экспресс сразу пишет хуки-заголовки, текст на подложку и призыв; готовые ролики собираются в «Цехе».
  useEffect(() => {
    if (!state?.available || !state.draft || state.status !== "confirmed") return;
    if (state.kit || busy || generateTried.current) return;
    generateTried.current = true;
    void run("kit", () => makeKit({ data: {} }));
  }, [state, busy, makeKit, run]);

  const expressNow = (state?.mode ?? chosen) === "express" || chosen === "express";
  /** Новый человек без ответов: показываем выбор «Быстро» или «Подробно». */
  const needChoice = Boolean(
    state?.available &&
    state.status === "interview" &&
    state.history.length === 0 &&
    !state.needsProfile &&
    !chosen,
  );
  const fallbackQuestion =
    state?.available && state.status === "interview" && !state.needsProfile && !needChoice
      ? expressNow
        ? firstExpressQuestion(lang)
        : firstQuickQuestion(lang)
      : "";
  const questionText = state?.current?.text || fallbackQuestion;
  const questionNumber = Math.min((state?.progress.done ?? 0) + 1, state?.progress.total ?? 7);
  const questionTotal = state?.progress.total ?? (expressNow ? (state?.expressLimit ?? 6) : 7);
  const canAnswer = Boolean(
    state?.available &&
    state.status === "interview" &&
    questionText &&
    !state.needsProfile &&
    !needChoice,
  );

  const pickMode = (mode: "express" | "full") => {
    startTried.current = true;
    setChosen(mode);
    void run("start", () => start({ data: { lang, mode } }));
  };

  useEffect(() => {
    if (!canAnswer || busy === "answer") return;
    if (typeof window !== "undefined" && window.matchMedia?.("(min-width: 1280px)")?.matches)
      requestAnimationFrame(() => inputRef.current?.focus());
  }, [canAnswer, questionText, busy]);

  useEffect(() => {
    resizeComposerInput(inputRef.current);
  }, [text, canAnswer]);

  if (!state && !error)
    return (
      <div className="mx-auto w-full max-w-[760px] py-10">
        <Thinking label={t.thinking} />
      </div>
    );

  const send = (skip = false, spoken?: string) => {
    const v = (spoken ?? text).trim().slice(0, OKI_INPUT_MAX);
    if (busy || (!skip && !v)) return;
    cancelVoiceDictation();
    setText("");
    setPendingAnswer(skip ? "" : v);
    void (async () => {
      setBusy("answer");
      try {
        if (!state?.started || !state.current) {
          const seeded = await start({ data: { lang, ...(chosen ? { mode: chosen } : {}) } });
          apply(seeded);
          if (!seeded.ok || !("current" in seeded) || !seeded.current) {
            setError(t.error);
            return;
          }
        }
        apply(await answer({ data: { answer: skip ? "" : v, skip, lang } }));
      } catch {
        setError(t.error);
      } finally {
        setBusy(null);
        setPendingAnswer("");
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    })();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const step = !state || state.status === "interview" ? 0 : 1;
  const interviewing = canAnswer;
  const showFirstHint = Boolean(
    canAnswer &&
    questionNumber === 1 &&
    !state?.current?.followup &&
    (state?.history.length ?? 0) === 0,
  );
  const collapsed = Boolean(
    state?.available && state.status !== "interview" && state.history.length > 0 && !chatOpen,
  );

  return (
    <div
      className="chat-surface mx-auto flex h-full min-h-0 w-full max-w-[760px] flex-1 flex-col overflow-x-hidden"
      data-testid="author-unpack"
    >
      <OkiVoiceBar />
      <div
        className={cn(
          "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-8 sm:px-6 max-lg:pt-[calc(env(safe-area-inset-top,0px)+5.5rem)] lg:pt-[4.75rem]",
          interviewing ? "pb-4" : "pb-[max(1rem,env(safe-area-inset-bottom))]",
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <OkiAvatar size={48} />
          <h1 className="min-w-0 text-[32px] leading-tight">{t.title}</h1>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{t.lead}</p>
        <p className="mt-1.5 text-sm text-muted-foreground" data-testid="unpack-why">
          {t.why}
        </p>

        <ol className="mt-4 flex min-w-0 flex-wrap gap-2" aria-label={t.title}>
          {t.steps.map((s, i) => {
            const locked = step === 0 && i > 0;
            return (
              <li
                key={s}
                data-testid={
                  locked ? "unpack-step-locked" : i === step ? "unpack-step-active" : "unpack-step"
                }
                aria-disabled={locked || undefined}
                title={locked ? t.stepsLocked : undefined}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-medium",
                  i === step
                    ? "bg-foreground text-background"
                    : locked
                      ? "cursor-not-allowed border border-border text-muted-foreground opacity-60"
                      : i < step
                        ? "bg-muted text-foreground"
                        : "border border-border text-muted-foreground",
                )}
              >
                {locked && <Lock className="size-3.5" aria-hidden="true" />}
                {i + 1}. {s}
              </li>
            );
          })}
        </ol>
        {step === 0 && (
          <p
            className="mt-2 text-[13px] text-muted-foreground"
            data-testid="unpack-steps-locked-hint"
          >
            {t.stepsLockedHint}
          </p>
        )}

        {error && isPlanLimitError(error) && (
          <PlanLimitCard reason="plan" onOpenPlan={onOpenSubscription} className="mt-4" />
        )}
        {error && !isPlanLimitError(error) && (
          <div
            className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive"
            role="alert"
            data-testid="unpack-error"
          >
            <p>{error}</p>
            <button
              type="button"
              className={cn(greyBtn, "mt-3")}
              onClick={reload}
              data-testid="unpack-retry"
            >
              {t.retry}
            </button>
          </div>
        )}

        {state && !state.available && (
          <p className="mt-6 text-sm text-muted-foreground">{t.soon}</p>
        )}

        {/* «База знаний о тебе»: портрет автора в одном поле (1.408). Показываем, когда профиль уже собран. */}
        {state?.available && state.profile && state.status !== "interview" && (
          <MemoryPortrait
            key={`${state.status}-${state.profile.generatedAt}-${state.confirmed ? 1 : 0}`}
            lang={lang}
            accounts={socialAccounts}
          />
        )}

        {/* 0. Выбор режима: «Быстро, ~5 мин» или «Подробно» */}
        {needChoice && (
          <section className={cn(card, "mt-5")} data-testid="unpack-mode-choice">
            <h2 className="text-[20px] font-semibold leading-tight">{t.modeTitle}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t.modeLead}</p>
            <div className="mt-4">
              <OkiBubble testId="oki-mode-hello" speech={t.modeOki}>
                {t.modeOki}
              </OkiBubble>
            </div>
            <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => pickMode("express")}
                data-testid="unpack-mode-express"
                className="flex min-h-24 min-w-0 cursor-pointer flex-col items-start gap-1 rounded-2xl bg-foreground p-4 text-left text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="text-[17px] font-semibold">{t.modeExpress}</span>
                <span className="text-[13px] leading-snug opacity-80">
                  {t.modeExpressHint(state?.expressLimit ?? 6)}
                </span>
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => pickMode("full")}
                data-testid="unpack-mode-full"
                className="flex min-h-24 min-w-0 cursor-pointer flex-col items-start gap-1 rounded-2xl border border-border bg-background p-4 text-left text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="text-[17px] font-semibold">{t.modeFull}</span>
                <span className="text-[13px] leading-snug text-muted-foreground">
                  {t.modeFullHint}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* 1. Интервью (над готовым профилем свёрнуто) */}
        {state?.available && collapsed && (
          <section
            className={cn(card, "mt-5 flex min-w-0 items-center justify-between gap-3")}
            data-testid="unpack-interview-collapsed"
          >
            <span className="min-w-0 text-[14px] text-muted-foreground">
              {t.chatShow(state.history.length)}
            </span>
            <button
              type="button"
              aria-expanded="false"
              onClick={() => setChatOpen(true)}
              data-testid="unpack-chat-toggle"
              className="min-h-10 shrink-0 cursor-pointer rounded-full border border-border px-3 text-[14px] hover:bg-muted"
            >
              {t.chatOpen}
            </button>
          </section>
        )}
        {state?.available && !collapsed && !needChoice && (
          <section className={cn(card, "mt-5")} data-testid="unpack-interview">
            {state.status !== "interview" && (
              <div className="mb-3 flex min-w-0 items-center justify-between gap-3">
                <span className="min-w-0 text-[14px] text-muted-foreground">
                  {t.chatShow(state.history.length)}
                </span>
                <button
                  type="button"
                  aria-expanded="true"
                  onClick={() => setChatOpen(false)}
                  data-testid="unpack-chat-toggle"
                  className="min-h-10 shrink-0 cursor-pointer rounded-full border border-border px-3 text-[14px] hover:bg-muted"
                >
                  {t.chatClose}
                </button>
              </div>
            )}
            <div className="space-y-3">
              <OkiBubble
                testId="oki-hello"
                speech={
                  resumed.current
                    ? t.resume(questionNumber)
                    : expressNow
                      ? t.helloExpress(questionTotal)
                      : t.hello
                }
              >
                {resumed.current
                  ? t.resume(questionNumber)
                  : expressNow
                    ? t.helloExpress(questionTotal)
                    : t.hello}
              </OkiBubble>
              {state.history.map((h, i) => (
                <div key={i} className="space-y-3">
                  <OkiBubble speech={h.question}>{h.question}</OkiBubble>
                  <UserBubble>{h.answer}</UserBubble>
                </div>
              ))}
              {state.current?.aside && interviewing && !pendingAnswer && questionText && (
                <div className="space-y-3" data-testid="unpack-aside">
                  <OkiBubble speech={questionText}>{questionText}</OkiBubble>
                  <UserBubble>{state.current.aside}</UserBubble>
                </div>
              )}
              {pendingAnswer && questionText && (
                <div className="space-y-3">
                  <OkiBubble speech={questionText}>{questionText}</OkiBubble>
                  <UserBubble>{pendingAnswer}</UserBubble>
                </div>
              )}
              {busy === "answer" && <Thinking label={t.thinking} />}
              {interviewing && !pendingAnswer && busy !== "answer" && questionText && (
                <div className="space-y-2" data-testid="unpack-current-question">
                  <p
                    className="text-[13px] font-medium text-muted-foreground"
                    data-testid="unpack-question-label"
                  >
                    {t.questionN(questionNumber, questionTotal)}
                  </p>
                  <OkiBubble
                    testId="oki-question"
                    speech={`${state.current?.ack ? `${state.current.ack}\n\n` : ""}${questionText}`}
                    autoPlayToken={`q-${questionNumber}-${questionText.slice(0, 24)}`}
                  >
                    {state.current?.ack ? `${state.current.ack}\n\n` : ""}
                    {questionText}
                  </OkiBubble>
                  {showFirstHint && (
                    <div className="space-y-2 pl-11" data-testid="unpack-q1-hint">
                      <p className="text-[13px] text-muted-foreground">{t.q1Hint}</p>
                      <div className="flex min-w-0 flex-wrap gap-2">
                        {t.q1Chips.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            data-testid="unpack-chip"
                            className="min-h-10 max-w-full cursor-pointer truncate rounded-full border border-border px-3 text-[13px] hover:bg-muted"
                            onClick={() => {
                              setText(chip);
                              requestAnimationFrame(() => inputRef.current?.focus());
                            }}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div ref={feedEnd} />
            </div>

            {busy === "build" && (
              <div className="mt-4">
                <Thinking label={t.building} />
              </div>
            )}
            {state.needsProfile && busy !== "build" && (
              <button
                type="button"
                className={cn(blackBtn, "mt-4 w-full sm:w-auto")}
                onClick={() => void run("build", () => build())}
                data-testid="unpack-build"
              >
                {t.buildRetry}
              </button>
            )}
          </section>
        )}

        {state?.available && !state.started && (
          <UnpackExtraSettings mode="invite" {...(onBriefSaved ? { onSaved: onBriefSaved } : {})} />
        )}

        {/* 1.5 Результат экспресса */}
        {state?.available && state.draft && state.status === "confirmed" && (
          <div
            className="mt-5 min-w-0 rounded-2xl border border-border bg-muted px-4 py-3 text-[14px] sm:px-5"
            data-testid="unpack-draft-note"
          >
            <p className="font-medium">{t.draftNote}</p>
            <p className="mt-1 text-muted-foreground">
              {state.canFull ? t.draftNoteMore : t.draftNoteFree}
            </p>
            {state.canFull ? (
              <button
                type="button"
                className={cn(blackBtn, "mt-3 w-full sm:w-auto")}
                disabled={busy !== null}
                onClick={() => {
                  buildTried.current = false;
                  resumed.current = true;
                  void run("start", () => fullUnpack({ data: { lang } }));
                }}
                data-testid="unpack-full"
              >
                {t.draftFull}
              </button>
            ) : (
              <PlanLimitCard reason="plan" onOpenPlan={onOpenSubscription} className="mt-3" />
            )}
          </div>
        )}
        {state?.available && state.draft && state.status === "confirmed" && busy === "kit" && (
          <div className="mt-5" data-testid="unpack-kit-building">
            <Thinking label={t.kitBuilding} />
          </div>
        )}
        {state?.available && state.draft && state.status === "confirmed" && state.kit && (
          <KitSection t={t} />
        )}
        {state?.available &&
          state.draft &&
          state.status === "confirmed" &&
          !state.kit &&
          busy !== "kit" && (
            <button
              type="button"
              className={cn(blackBtn, "mt-5 w-full sm:w-auto")}
              onClick={() => void run("kit", () => makeKit({ data: {} }))}
              data-testid="unpack-kit-retry"
            >
              {t.kitRetry}
            </button>
          )}

        {/* 2. Профиль */}
        {state?.available && draft && state.status !== "interview" && (
          <section className={cn(card, "mt-5")} data-testid="unpack-profile">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-[22px] font-semibold leading-tight">
                {t.profileTitle}
                {state.draft && (
                  <span
                    className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-[12px] font-medium text-foreground"
                    data-testid="unpack-draft-badge"
                  >
                    {t.draftBadge}
                  </span>
                )}
              </h2>
              <button
                type="button"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-[14px] hover:bg-muted"
                onClick={() => setEditing((v) => !v)}
                data-testid="unpack-edit"
              >
                {editing ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Pencil className="size-4" aria-hidden="true" />
                )}
                {editing ? t.doneEdit : t.edit}
              </button>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{t.profileLead}</p>
            {editing ? (
              <ProfileEditor t={t} value={draft} onChange={setDraft} />
            ) : (
              <ProfileView t={t} p={draft} />
            )}

            {state.status === "review" && (
              <button
                type="button"
                className={cn(blackBtn, "mt-5 w-full sm:w-auto")}
                disabled={busy !== null}
                onClick={() => {
                  setEditing(false);
                  void run("confirm", () => confirm({ data: { profile: draft } }));
                }}
                data-testid="unpack-confirm"
              >
                {busy === "confirm" ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                {t.confirm}
              </button>
            )}
            {state.status === "confirmed" && editing && (
              <button
                type="button"
                className={cn(blackBtn, "mt-5 w-full sm:w-auto")}
                disabled={busy !== null}
                onClick={() => {
                  setEditing(false);
                  void run("confirm", () => confirm({ data: { profile: draft } }));
                }}
                data-testid="unpack-save"
              >
                {t.confirm}
              </button>
            )}
            {state.status === "confirmed" && !editing && (
              <div className="mt-5 space-y-3">
                <p
                  className="rounded-xl bg-muted px-4 py-3 text-[14px]"
                  data-testid="unpack-confirmed"
                >
                  {state.draft ? t.draftConfirmed : t.confirmed}
                </p>
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {state.deepLeft > 0 && !state.draft && (
                    <button
                      type="button"
                      className={greyBtn}
                      disabled={busy !== null}
                      onClick={() => {
                        buildTried.current = false;
                        void run("start", () => deep({ data: { lang } }));
                      }}
                      data-testid="unpack-deep"
                    >
                      {t.deep(state.deepLeft)}
                    </button>
                  )}
                  <button
                    type="button"
                    className={greyBtn}
                    disabled={busy !== null}
                    onClick={() => {
                      buildTried.current = false;
                      void run("start", () => restart({ data: { lang } }));
                    }}
                    data-testid="unpack-restart"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    {t.restart}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {state?.available && state.started && state.status !== "interview" && (
          <UnpackExtraSettings mode="extra" {...(onBriefSaved ? { onSaved: onBriefSaved } : {})} />
        )}

        {/* После профиля - переход в «Цех»: там на подложках пишутся тексты и собираются ролики. */}
        {state?.available && state.status === "confirmed" && !editing && (
          <NextInStudio t={t} backings={state.backings} onOpenStudio={onOpenStudio} />
        )}

        {/* Мягкая продажа платной: после подтверждённого профиля. */}
        {state?.available && state.status === "confirmed" && !editing && (
          <OkiSalesCard
            key="oki-sales"
            className="mt-6"
            point="profile"
            onOpenSubscription={onOpenSubscription}
          />
        )}
        {/* Вопрос про обратную связь: после профиля; одна инициатива OKI за сессию (с продажей). */}
        {state?.available && state.status === "confirmed" && !editing && (
          <OkiFeedbackCard key="oki-feedback" className="mt-6" point="unpack" />
        )}
      </div>
      {interviewing && (
        <div
          className="chat-surface shrink-0 overflow-x-hidden px-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-6"
          data-testid="unpack-composer"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              data-testid="unpack-progress"
              className="shrink-0 text-[12px] tabular-nums leading-none text-muted-foreground"
            >
              {t.progressShort(questionNumber, questionTotal)}
            </span>
            <div
              className="h-0.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
              data-testid="unpack-progress-bar"
            >
              <div
                className="h-full rounded-full bg-foreground transition-all"
                style={{
                  width: `${Math.round((questionNumber / Math.max(1, questionTotal)) * 100)}%`,
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => send(true)}
              disabled={busy !== null}
              className="shrink-0 cursor-pointer text-[12px] leading-none text-muted-foreground hover:text-foreground disabled:opacity-40"
              data-testid="unpack-skip"
            >
              {t.skip}
            </button>
          </div>
          <div className="mt-1 flex justify-end">
            <CharCounter length={text.length} />
          </div>
          <form
            className="chat-capsule flex min-h-[68px] min-w-0 items-end gap-1 p-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <textarea
              ref={inputRef}
              data-testid="unpack-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                resizeComposerInput(e.currentTarget);
              }}
              onKeyDown={onKey}
              rows={1}
              maxLength={OKI_INPUT_MAX}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none self-center overflow-y-auto bg-transparent px-2 py-2.5 text-[16px] leading-snug text-foreground outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted-foreground"
            />
            <div className="flex shrink-0 items-center gap-0.5">
              <OkiAutoplayToggle
                variant="icon"
                className="chat-icon-btn !size-11 !bg-transparent"
              />
              <OkiComposerDictation
                value={text}
                onChange={(v) => setText(v.slice(0, OKI_INPUT_MAX))}
                compact
                always
                className="chat-icon-btn !size-11 !bg-transparent"
              />
              {text.trim() ? (
                <button
                  type="submit"
                  aria-label={t.send}
                  data-testid="unpack-send"
                  disabled={busy !== null || text.length > OKI_INPUT_MAX}
                  className="chat-send-btn inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ArrowUp className="size-5" aria-hidden="true" />
                </button>
              ) : (
                <OkiTalkButton
                  variant="icon"
                  iconOnly
                  source="unpack"
                  disabled={busy !== null}
                  onTranscript={(msg) => send(false, msg)}
                  className="chat-wave-btn !size-11"
                />
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export type Dict = typeof RU;

function Src({ t, src }: { t: Dict; src: number[] }) {
  if (!src.length) return null;
  return (
    <span className="ml-1.5 whitespace-nowrap text-[12px] text-muted-foreground">
      ({t.fromAnswers(src)})
    </span>
  );
}

/** Результат экспресса: коротко, без списков - хуки, текст на подложку и призыв сами идут в ролики. */
export function KitSection({ t }: { t: Dict }) {
  return (
    <section className={cn(card, "mt-5 space-y-3")} data-testid="unpack-kit">
      <h2 className="text-[22px] font-semibold leading-tight">{t.kitTitle}</h2>
      <p className="text-[15px] leading-snug" data-testid="unpack-kit-line">
        {t.kitLead}
      </p>
      <p className="text-[13px] text-muted-foreground">{t.kitHint}</p>
    </section>
  );
}

/** После профиля - следующий шаг в «Цехе»: добавить подложки или собрать ролик. */
export function NextInStudio({
  t,
  backings,
  onOpenStudio,
}: {
  t: Dict;
  backings: number | null;
  onOpenStudio: (() => void) | undefined;
}) {
  if (!onOpenStudio) return null;
  const none = backings === 0;
  return (
    <section
      className={cn(card, "mt-5 space-y-3")}
      data-testid="unpack-next-studio"
      data-backings={none ? "none" : backings === null ? "unknown" : "some"}
    >
      <h2 className="text-[22px] font-semibold leading-tight">{t.nextTitle}</h2>
      <p className="text-[15px] leading-snug">
        {none ? t.nextNoBackings : backings === null ? t.nextUnknown : t.nextHasBackings}
      </p>
      <button
        type="button"
        className={cn(blackBtn, "w-full sm:w-auto")}
        onClick={onOpenStudio}
        data-testid="unpack-next-studio-cta"
      >
        {none ? t.nextAddBackings : t.toStudio}
      </button>
    </section>
  );
}

export function ProfileView({ t, p }: { t: Dict; p: AuthorProfile }) {
  const textRow = (f: ProfileTextField) =>
    p[f].text ? (
      <div key={f} className="min-w-0">
        <dt className="text-[13px] font-medium text-muted-foreground">{t.fields[f]}</dt>
        <dd className="mt-0.5 break-words text-[15px]">
          <Unclear text={p[f].text} />
          <Src t={t} src={p[f].src} />
        </dd>
      </div>
    ) : null;
  const listRow = (f: ProfileListField) =>
    p[f].length ? (
      <div key={f} className="min-w-0">
        <dt className="text-[13px] font-medium text-muted-foreground">{t.fields[f]}</dt>
        <dd>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
            {p[f].map((it: Item, i) => (
              <li key={i} className="break-words">
                <Unclear text={it.text} />
                <Src t={t} src={it.src} />
              </li>
            ))}
          </ul>
        </dd>
      </div>
    ) : null;
  return (
    <dl className="mt-4 space-y-4" data-testid="unpack-profile-view">
      {textRow("summary")}
      {textRow("about")}
      {textRow("offer")}
      {textRow("client")}
      {listRow("pains")}
      {listRow("desires")}
      {p.nowAfter.length > 0 && (
        <div className="min-w-0">
          <dt className="text-[13px] font-medium text-muted-foreground">{t.fields.nowAfter}</dt>
          <dd className="mt-1 space-y-2">
            {p.nowAfter.map((x, i) => (
              <div key={i} className="rounded-xl bg-muted/60 px-3 py-2 text-[14px]">
                <div className="break-words">
                  <b>{t.now}:</b> <Unclear text={x.now} />
                </div>
                <div className="break-words">
                  <b>{t.after}:</b> <Unclear text={x.after} />
                  <Src t={t} src={x.src} />
                </div>
              </div>
            ))}
          </dd>
        </div>
      )}
      {listRow("tried")}
      {listRow("fears")}
      {listRow("faq")}
      {p.stories.length > 0 && (
        <div className="min-w-0">
          <dt className="text-[13px] font-medium text-muted-foreground">{t.fields.stories}</dt>
          <dd className="mt-1 space-y-2">
            {p.stories.map((s, i) => (
              <div key={i} className="rounded-xl bg-muted/60 px-3 py-2 text-[14px]">
                <div className="break-words font-medium">
                  <Unclear text={s.title} />
                  <Src t={t} src={s.src} />
                </div>
                {s.failure && (
                  <div className="break-words">
                    <b>{t.storyParts.failure}:</b> <Unclear text={s.failure} />
                  </div>
                )}
                <div className="break-words">
                  <b>{t.storyParts.sharp}:</b> <Unclear text={s.sharp} />
                </div>
                <div className="break-words">
                  <b>{t.storyParts.ending}:</b> <Unclear text={s.ending} />
                </div>
              </div>
            ))}
          </dd>
        </div>
      )}
      {listRow("results")}
      {listRow("myths")}
      {textRow("tone")}
      {listRow("taboo")}
    </dl>
  );
}

const inputCls =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-[16px] leading-snug outline-none focus:border-foreground/40";

function ProfileEditor({
  t,
  value,
  onChange,
}: {
  t: Dict;
  value: AuthorProfile;
  onChange: (p: AuthorProfile) => void;
}) {
  const setText = (f: ProfileTextField, text: string) =>
    onChange({ ...value, [f]: { ...value[f], text } });
  const setList = (f: ProfileListField, raw: string) => {
    const lines = raw.split("\n");
    onChange({
      ...value,
      [f]: lines.map((line, i) => ({
        text: line,
        src: value[f][i]?.text === line ? value[f][i]!.src : [0],
      })),
    });
  };
  const textField = (f: ProfileTextField) => (
    <label key={f} className="block min-w-0">
      <span className="text-[13px] font-medium text-muted-foreground">{t.fields[f]}</span>
      <textarea
        className={cn(inputCls, "mt-1")}
        rows={2}
        value={value[f].text}
        onChange={(e) => setText(f, e.target.value)}
      />
    </label>
  );
  const listField = (f: ProfileListField) => (
    <label key={f} className="block min-w-0">
      <span className="text-[13px] font-medium text-muted-foreground">{t.fields[f]}</span>
      <textarea
        className={cn(inputCls, "mt-1")}
        rows={Math.max(2, value[f].length + 1)}
        value={value[f].map((x) => x.text).join("\n")}
        placeholder={t.onePerLine}
        onChange={(e) => setList(f, e.target.value)}
      />
    </label>
  );
  return (
    <div className="mt-4 space-y-4" data-testid="unpack-profile-editor">
      {textField("summary")}
      {textField("about")}
      {textField("offer")}
      {textField("client")}
      {listField("pains")}
      {listField("desires")}
      {value.nowAfter.map((x, i) => (
        <fieldset key={`na-${i}`} className="min-w-0 space-y-2 rounded-xl border border-border p-3">
          <legend className="px-1 text-[13px] font-medium text-muted-foreground">
            {t.fields.nowAfter}
          </legend>
          {(["now", "after"] as const).map((k) => (
            <label key={k} className="block min-w-0">
              <span className="text-[13px] text-muted-foreground">
                {k === "now" ? t.now : t.after}
              </span>
              <textarea
                className={cn(inputCls, "mt-1")}
                rows={2}
                value={x[k]}
                onChange={(e) =>
                  onChange({
                    ...value,
                    nowAfter: value.nowAfter.map((y, j) =>
                      j === i ? { ...y, [k]: e.target.value } : y,
                    ),
                  })
                }
              />
            </label>
          ))}
        </fieldset>
      ))}
      {listField("tried")}
      {listField("fears")}
      {listField("faq")}
      {value.stories.map((s, i) => (
        <fieldset key={`st-${i}`} className="min-w-0 space-y-2 rounded-xl border border-border p-3">
          <legend className="px-1 text-[13px] font-medium text-muted-foreground">
            {t.fields.stories} {i + 1}
          </legend>
          {(["title", "failure", "sharp", "ending"] as const).map((k) => (
            <label key={k} className="block min-w-0">
              <span className="text-[13px] text-muted-foreground">{t.storyParts[k]}</span>
              <textarea
                className={cn(inputCls, "mt-1")}
                rows={2}
                value={s[k]}
                onChange={(e) =>
                  onChange({
                    ...value,
                    stories: value.stories.map((y, j) =>
                      j === i ? { ...y, [k]: e.target.value } : y,
                    ),
                  })
                }
              />
            </label>
          ))}
        </fieldset>
      ))}
      {listField("results")}
      {listField("myths")}
      {textField("tone")}
      {listField("taboo")}
    </div>
  );
}
