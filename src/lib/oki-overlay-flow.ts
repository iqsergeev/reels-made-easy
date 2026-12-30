/**
 * Устойчивая машина состояний (state machine) для сценария «Видео с текстовой подложкой» прямо в чате OKI.
 * Чистый модуль без React и сети.
 *
 * Инварианты:
 * 1. Видео, запрос, варианты хуков, выбранный основной заголовок, короткий доп. текст и этап хранятся в структуре сессии.
 * 2. Если видео уже прикреплено - OKI больше НЕ просит загрузить видео повторно.
 * 3. Выбор варианта («2», «второй», «беру второй вариант», цитата) фиксирует selectedHeadline и НЕ сбрасывается.
 * 4. Повторное сообщение или повторное/дублирующее вложение после выбора текста НЕ сбрасывает этап к старту.
 * 5. Команда «Сделай» / «Сделай ты» / «Сделай видео» / «Да» запускает реальную сборку именно с выбранным заголовком,
 *    коротким доп. текстом (если есть) и исходным видео.
 * 6. Основной заголовок и короткий доп. текст всегда хранятся и обрабатываются раздельно.
 */
import { hasNoContentCreationDirective } from "./oki-act";
import { needsDirectOkiAnswer } from "./oki-approved-rules";
import { shouldRouteVideosToOkiAnalysis } from "./oki-video-analysis";
import {
  adaptLibraryHooksFallback,
  sanitizeOverlayExtraText,
  sanitizeOverlayHeadline,
} from "./oki-overlay-hooks";

export type OkiOverlayStage =
  | "awaiting_video"
  | "hooks_offered"
  | "awaiting_extra_text"
  | "awaiting_confirmation"
  | "rendering"
  | "done";

export type OkiOverlayRenderStatus = "idle" | "building" | "queued" | "ready" | "error";

export type OkiOverlayVideo = {
  id?: string | null;
  name: string;
  url: string | null;
  storagePath?: string | null;
};

export type OkiOverlaySessionState = {
  turnId: string;
  video: OkiOverlayVideo | null;
  originalRequest: string;
  hookOptions: string[];
  selectedHeadline: string | null;
  extraText: string | null;
  extraTextDecided: boolean;
  stage: OkiOverlayStage;
  renderStatus: OkiOverlayRenderStatus;
  resultVideoUrl: string | null;
};

export type OverlayStepAction =
  | "ask_video"
  | "present_hooks"
  | "refresh_hooks"
  | "ask_extra_text"
  | "ask_confirmation"
  | "start_render"
  | "already_rendering"
  | "already_done"
  | "stopped"
  | "cancel";

export type OverlayStepResult = {
  nextState: OkiOverlaySessionState | null;
  action: OverlayStepAction;
  replyText: string;
  feedback?: string;
};

/** Распознаёт запрос на создание видео с текстовой подложкой (с видео или без него). */
export function isOverlayVideoRequest(rawText: string, hasVideo = false): boolean {
  const text = (rawText ?? "").replace(/\s+/g, " ").trim();
  if (!text) return hasVideo;
  if (hasNoContentCreationDirective(text)) return false;
  if (shouldRouteVideosToOkiAnalysis(text, hasVideo ? 1 : 0)) return false;
  if (
    /(?:подложк|текст\p{L}*\s+поверх\s+видео|наложи\p{L}*\s+текст|добав\p{L}*\s+(?:на\s+видео|заголов\p{L}*\s+на\s+видео|текст\s+на\s+видео)|видео\s+с\s+(?:подложк|текст|заголовк|хук)|ролик\s+с\s+(?:подложк|хук|заголовк)|сделай\s+(?:мне\s+)?(?:вовлекающ\p{L}*\s+)?подложк|overlay\s+video|text\s+overlay)/iu.test(
      text,
    )
  ) {
    return true;
  }
  return hasVideo;
}

/** Извлекает явно заданный пользователем текст («добавь на видео вот этот текст: …», «заголовок: …», «короткий текст: …»). */
export function extractExplicitOverlayText(
  rawText: string,
): { headline?: string; extraText?: string } | null {
  const text = (rawText ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return null;

  const bothHeadline = /(?:основной\s+заголовок|заголовок|хук)\s*[:\-]\s*([^\n]+)/iu.exec(text);
  const bothExtra = /(?:короткий\s+(?:дополнительный\s+)?текст|доп(?:\.|олнительный)?\s*текст|доп\.?\s*надпись|подпись\s+ниже|вторая\s+строка)\s*[:\-]\s*([^\n]+)/iu.exec(text);
  if (bothHeadline || bothExtra) {
    const out: { headline?: string; extraText?: string } = {};
    if (bothHeadline?.[1]) {
      const h = sanitizeOverlayHeadline(bothHeadline[1]);
      if (h) out.headline = h;
    }
    if (bothExtra?.[1]) {
      const e = sanitizeOverlayExtraText(bothExtra[1]);
      if (e) out.extraText = e;
    }
    if (out.headline || out.extraText) return out;
  }

  const direct =
    /(?:добав\p{L}*\s+на\s+видео(?:\s+вот\s+этот)?\s+текст|напиш\p{L}*\s+на\s+видео|постав\p{L}*\s+(?:такой\s+)?заголовок|сделай\s+с\s+текстом|текст\s+на\s+видео)\s*[:\-]?\s*[«"“]?(.+?)[»"”]?$/iu.exec(
      text,
    );
  if (direct?.[1]) {
    const h = sanitizeOverlayHeadline(direct[1]);
    if (h.length >= 3) return { headline: h };
  }

  return null;
}

/** Создаёт новую сессию сборки видео с подложкой. */
export function createOverlaySession(opts: {
  turnId: string;
  video: OkiOverlayVideo | null;
  request: string;
  hookOptions?: readonly string[];
  lang?: "ru" | "en";
}): OkiOverlaySessionState {
  const lang = opts.lang ?? "ru";
  const explicit = extractExplicitOverlayText(opts.request);
  const hooks =
    opts.hookOptions && opts.hookOptions.length > 0
      ? [...opts.hookOptions]
      : adaptLibraryHooksFallback(opts.request, lang);

  if (!opts.video) {
    return {
      turnId: opts.turnId,
      video: null,
      originalRequest: opts.request,
      hookOptions: hooks,
      selectedHeadline: explicit?.headline ?? null,
      extraText: explicit?.extraText ?? null,
      extraTextDecided: Boolean(explicit?.extraText),
      stage: "awaiting_video",
      renderStatus: "idle",
      resultVideoUrl: null,
    };
  }

  if (explicit?.headline) {
    const hasExtra = Boolean(explicit.extraText);
    return {
      turnId: opts.turnId,
      video: opts.video,
      originalRequest: opts.request,
      hookOptions: hooks,
      selectedHeadline: explicit.headline,
      extraText: explicit.extraText ?? null,
      extraTextDecided: hasExtra,
      stage: hasExtra ? "awaiting_confirmation" : "awaiting_extra_text",
      renderStatus: "idle",
      resultVideoUrl: null,
    };
  }

  return {
    turnId: opts.turnId,
    video: opts.video,
    originalRequest: opts.request,
    hookOptions: hooks,
    selectedHeadline: null,
    extraText: null,
    extraTextDecided: false,
    stage: "hooks_offered",
    renderStatus: "idle",
    resultVideoUrl: null,
  };
}

/**
 * Привязывает видео к сессии.
 * ЖЁСТКИЙ ИНВАРИАНТ: если видео уже прикреплено и пользователь уже выбрал текст или находится в сборке,
 * повторное/дублирующее вложение НЕ сбрасывает stage, selectedHeadline и extraText!
 */
export function attachVideoToOverlaySession(
  state: OkiOverlaySessionState,
  video: OkiOverlayVideo,
): { nextState: OkiOverlaySessionState; wasDuplicateOrProtected: boolean } {
  if (state.video) {
    const sameFile =
      (video.url && state.video.url && video.url === state.video.url) ||
      video.name === state.video.name;
    const pastSelection =
      state.selectedHeadline !== null ||
      state.stage === "awaiting_extra_text" ||
      state.stage === "awaiting_confirmation" ||
      state.stage === "rendering" ||
      state.stage === "done";
    if (sameFile || pastSelection) {
      return { nextState: state, wasDuplicateOrProtected: true };
    }
  }

  if (state.selectedHeadline) {
    return {
      nextState: {
        ...state,
        video,
        stage: state.extraTextDecided ? "awaiting_confirmation" : "awaiting_extra_text",
      },
      wasDuplicateOrProtected: false,
    };
  }

  return {
    nextState: {
      ...state,
      video,
      stage: "hooks_offered",
    },
    wasDuplicateOrProtected: false,
  };
}

function isBuildConfirmCommand(text: string): boolean {
  const t = text.toLowerCase().replace(/[!.,?]+/g, "").replace(/\s+/g, " ").trim();
  return /^(?:да|ок|окей|ага|угу|сделай|сделай ты|сделай видео|сделай ролик|собирай|собери|собери видео|собери ролик|запускай|запусти|запусти сборку|подтверждаю|поехали|готово|делай|делай видео|давай собирай|давай сделаем|yes|ok|build|make it|do it|go)$/iu.test(
    t,
  );
}

function isSkipExtraTextCommand(text: string): boolean {
  const t = text.toLowerCase().replace(/[!.,?]+/g, "").replace(/\s+/g, " ").trim();
  return /^(?:нет|не надо|не нужно|пропусти|пропустить|без доп(?:\.|олнительного)?\s*текста|без подписи|только заголовок|оставь только заголовок|хватит заголовка|дальше|skip|no|none|no extra text)$/iu.test(
    t,
  );
}

function isStopNoMoreOffersCommand(text: string): boolean {
  return /(?:ничего\s+больше\s+не\s+предлагай|больше\s+ничего\s+не\s+надо|остановись\s+на\s+этом|nothing\s+else)/iu.test(
    text,
  );
}

function isCancelOverlayCommand(text: string): boolean {
  return /^(?:отмена|отмени\s+подложку|отмени\s+сборку|забудь\s+про\s+видео|не\s+надо\s+видео|cancel)$/iu.test(
    text.trim(),
  );
}

function isRefineHooksCommand(text: string): boolean {
  return /(?:сделай\s+смешн|посмешн|смешнее|сделай\s+короч|покороч|короче|другие\s+вариант|ещ[её]\s+вариант|другой\s+заголовок|перепиши\s+вариант|не\s+зашл|мимо|более\s+дерзк|провокацион|funnier|shorter|other\s+options|more\s+options)/iu.test(
    text,
  );
}

/** Пытается распознать выбор варианта (1 / 2 / 3 или цитата заголовка). Возвращает индекс 0..2 или null. */
export function parseHookOptionChoice(text: string, hookOptions: readonly string[]): number | null {
  const clean = text.replace(/\s+/g, " ").trim();
  const lower = clean.toLowerCase();

  const numMatch =
    /^(?:беру|выбираю|давай|оставляем|возьмём|возьмем|вариант|номер|№|#)?\s*([1-3])(?:\s*(?:вариант|й|ый|ой|ий))?[.!?\s]*$/iu.exec(
      lower,
    );
  if (numMatch?.[1]) {
    const idx = Number(numMatch[1]) - 1;
    if (idx >= 0 && idx < hookOptions.length) return idx;
  }

  if (/(?:^|\s)(?:перв(?:ый|ого|ому|ым|ый\s+вариант)|1-?[йы])(?:\s|$|[.!?,])/iu.test(lower)) {
    return hookOptions.length >= 1 ? 0 : null;
  }
  if (/(?:^|\s)(?:втор(?:ой|ого|ому|ым|ой\s+вариант)|2-?[йы])(?:\s|$|[.!?,])/iu.test(lower)) {
    return hookOptions.length >= 2 ? 1 : null;
  }
  if (/(?:^|\s)(?:трет(?:ий|ьего|ьему|ьим|ий\s+вариант)|3-?[йы])(?:\s|$|[.!?,])/iu.test(lower)) {
    return hookOptions.length >= 3 ? 2 : null;
  }

  const norm = sanitizeOverlayHeadline(clean).toLowerCase().replace(/ё/g, "е");
  if (norm.length >= 8) {
    const idx = hookOptions.findIndex((h) => {
      const hn = sanitizeOverlayHeadline(h).toLowerCase().replace(/ё/g, "е");
      return hn === norm || (norm.length >= 14 && hn.includes(norm));
    });
    if (idx !== -1) return idx;
  }

  return null;
}

/** Определяет, должен ли ход пользователя перехватываться активной сессией подложки (без ухода в посторонний LLM-сценарий). */
export function shouldInterceptOverlayTurn(
  state: OkiOverlaySessionState | null,
  rawText: string,
  hasNewVideo: boolean,
): boolean {
  if (!state || state.stage === "done") return false;
  const text = (rawText ?? "").replace(/\s+/g, " ").trim();
  if (!text && hasNewVideo) return true;
  if (!text) return false;
  if (isCancelOverlayCommand(text)) return true;
  // Оживление фото, выбор модели и оформление видео - содержательный ответ OKI, а не карточка хуков.
  if (needsDirectOkiAnswer(text)) return false;
  if (
    /(?:напиши\s+\d+\s+публикац|напиши\s+пост\s+в\s+телеграм|разбери\s+аккаунт\s+@|подключи\s+аккаунт)/iu.test(
      text,
    ) &&
    !/(?:видео|подложк|заголов|ролик)/iu.test(text)
  ) {
    return false;
  }
  return true;
}

export function formatHooksOfferReply(hooks: readonly string[], lang: "ru" | "en" = "ru"): string {
  const numbered = hooks.map((h, i) => (i + 1) + ". " + h).join("\n");
  if (lang === "en") {
    return [
      "Video is attached. Here are 3 hook options from our library:",
      numbered,
      "Pick 1, 2 or 3, send your own headline, or say 'funnier' / 'shorter' / 'other options'.",
    ].join("\n\n");
  }
  return [
    "Видео на месте. Подобрал 3 варианта заголовка из библиотеки успешных хуков:",
    numbered,
    "Напиши 1, 2 или 3, пришли свой заголовок или скажи «смешнее», «короче», «другие варианты».",
  ].join("\n\n");
}

function formatSummaryBlock(headline: string, extraText: string | null, lang: "ru" | "en"): string {
  if (lang === "en") {
    return extraText
      ? "Main headline: " + headline + "\nShort extra text: " + extraText
      : "Main headline: " + headline + "\nShort extra text: none";
  }
  return extraText
    ? "Основной заголовок: " + headline + "\nКороткий дополнительный текст: " + extraText
    : "Основной заголовок: " + headline + "\nКороткий дополнительный текст: без доп. текста";
}

/**
 * Основной редьюсер шага пользователя в активной сессии «Видео с подложкой».
 * Всегда двигает текущую задачу вперёд, не сбрасывает выбранный заголовок и не переспрашивает видео.
 */
export function reduceOverlayUserMessage(
  state: OkiOverlaySessionState,
  rawText: string,
  lang: "ru" | "en" = "ru",
): OverlayStepResult {
  const text = (rawText ?? "").replace(/\s+/g, " ").trim();
  const ru = lang !== "en";

  if (isCancelOverlayCommand(text)) {
    return {
      nextState: null,
      action: "cancel",
      replyText: ru
        ? "Окей, остановил сборку подложки. Если захочешь вернуться - просто напиши."
        : "Okay, cancelled the overlay build. Just say the word if you want to resume.",
    };
  }

  if (isStopNoMoreOffersCommand(text)) {
    return {
      nextState: state,
      action: "stopped",
      replyText: ru
        ? "Принял, больше ничего не предлагаю - оставляем текущий результат как есть."
        : "Got it, no extra suggestions - keeping your current setup as is.",
    };
  }

  if (state.stage === "rendering") {
    return {
      nextState: state,
      action: "already_rendering",
      replyText: ru
        ? "Ролик уже собирается с твоим текстом (" + (state.selectedHeadline ?? "") + "). Дождись готовности прямо здесь."
        : "Your video is already rendering with your text (" + (state.selectedHeadline ?? "") + "). I'll show it right here when ready.",
    };
  }
  if (state.stage === "done") {
    return {
      nextState: state,
      action: "already_done",
      replyText: ru
        ? "Готовый ролик уже выше в чате. Если нужен новый вариант с другим текстом - напиши."
        : "Your finished video is right above in the chat. Tell me if you want another version.",
    };
  }

  if (state.stage === "awaiting_video" || !state.video) {
    const explicit = extractExplicitOverlayText(text);
    const updated: OkiOverlaySessionState = {
      ...state,
      ...(explicit?.headline ? { selectedHeadline: explicit.headline } : {}),
      ...(explicit?.extraText ? { extraText: explicit.extraText, extraTextDecided: true } : {}),
    };
    return {
      nextState: updated,
      action: "ask_video",
      replyText: ru
        ? updated.selectedHeadline
          ? "Заголовок зафиксировал: «" + updated.selectedHeadline + "». Прикрепи видео через «+» внизу - сразу соберу ролик прямо здесь."
          : "Прикрепи видео через «+» внизу - сразу подберу варианты заголовков из библиотеки и соберу ролик прямо здесь."
        : "Attach your video using '+' below - I'll prepare the hooks and build the Reel right here.",
    };
  }

  const explicit = extractExplicitOverlayText(text);
  if (explicit?.headline || explicit?.extraText) {
    const nextHeadline = explicit.headline ?? state.selectedHeadline;
    const nextExtra = explicit.extraText !== undefined ? explicit.extraText : state.extraText;
    const extraDecided = explicit.extraText !== undefined ? true : state.extraTextDecided;
    if (nextHeadline && extraDecided) {
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: nextHeadline,
        extraText: nextExtra ?? null,
        extraTextDecided: true,
        stage: "awaiting_confirmation",
      };
      return {
        nextState,
        action: "ask_confirmation",
        replyText: ru
          ? "Зафиксировал оба текста:\n\n" + formatSummaryBlock(nextHeadline, nextExtra ?? null, "ru") + "\n\nНапиши «Сделай» или нажми «Собрать» - запущу сборку ролика."
          : "Locked both texts:\n\n" + formatSummaryBlock(nextHeadline, nextExtra ?? null, "en") + '\n\nReply "Build" or tap Build to render.',
      };
    }
    if (nextHeadline) {
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: nextHeadline,
        extraText: nextExtra ?? null,
        extraTextDecided: false,
        stage: "awaiting_extra_text",
      };
      return {
        nextState,
        action: "ask_extra_text",
        replyText: ru
          ? "Принял основной заголовок: «" + nextHeadline + "».\n\nНужен короткий дополнительный текст (2-4 слова) под ним? Пришли его сейчас, напиши «без доп. текста» или сразу «Сделай»."
          : 'Headline locked: "' + nextHeadline + '".\n\nWant a short 2-4 word extra text underneath? Send it now, say "skip", or say "Build".',
      };
    }
  }

  if (state.stage === "hooks_offered") {
    if (isRefineHooksCommand(text)) {
      return {
        nextState: state,
        action: "refresh_hooks",
        feedback: text,
        replyText: ru ? "Обновляю варианты заголовков…" : "Refreshing headline options…",
      };
    }
    const pickedIdx = parseHookOptionChoice(text, state.hookOptions);
    if (pickedIdx !== null) {
      const chosen = state.hookOptions[pickedIdx]!;
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: chosen,
        stage: "awaiting_extra_text",
      };
      return {
        nextState,
        action: "ask_extra_text",
        replyText: ru
          ? "Отлично, беру вариант " + (pickedIdx + 1) + ": «" + chosen + "».\n\nДобавим короткий дополнительный текст (2-4 слова) ниже или собираем только с заголовком? Пришли короткий текст, напиши «пропусти» или сразу «Сделай»."
          : "Great, using option " + (pickedIdx + 1) + ': "' + chosen + '".\n\nWant to add a short extra line (2-4 words) below, or skip it? Send the short text, say "skip", or say "Build".',
      };
    }
    if (isBuildConfirmCommand(text)) {
      const chosen = state.selectedHeadline ?? state.hookOptions[0] ?? "";
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: chosen,
        extraTextDecided: true,
        stage: "rendering",
        renderStatus: "building",
      };
      return {
        nextState,
        action: "start_render",
        replyText: ru
          ? "Запускаю сборку ролика с заголовком «" + chosen + "». Как только видео будет готово - покажу его прямо здесь."
          : 'Starting the render with "' + chosen + "\". I'll show the finished video right here.",
      };
    }
    const customHeadline = sanitizeOverlayHeadline(text);
    const nextState: OkiOverlaySessionState = {
      ...state,
      selectedHeadline: customHeadline,
      stage: "awaiting_extra_text",
    };
    return {
      nextState,
      action: "ask_extra_text",
      replyText: ru
        ? "Зафиксировал твой заголовок: «" + customHeadline + "».\n\nНужен короткий дополнительный текст (2-4 слова) под ним? Пришли его сейчас, напиши «пропусти» или сразу «Сделай»."
        : 'Locked your headline: "' + customHeadline + '".\n\nWant a short extra text underneath? Send it now, say "skip", or say "Build".',
    };
  }

  if (state.stage === "awaiting_extra_text") {
    const headline = state.selectedHeadline ?? state.hookOptions[0] ?? "";
    if (isBuildConfirmCommand(text)) {
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: headline,
        extraTextDecided: true,
        stage: "rendering",
        renderStatus: "building",
      };
      return {
        nextState,
        action: "start_render",
        replyText: ru
          ? "Запускаю сборку ролика:\n\n" + formatSummaryBlock(headline, state.extraText, "ru") + "\n\nКак только будет готово - покажу ролик прямо здесь."
          : "Starting the render:\n\n" + formatSummaryBlock(headline, state.extraText, "en") + "\n\nI'll show the video right here when ready.",
      };
    }
    if (isSkipExtraTextCommand(text)) {
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: headline,
        extraText: null,
        extraTextDecided: true,
        stage: "awaiting_confirmation",
      };
      return {
        nextState,
        action: "ask_confirmation",
        replyText: ru
          ? "Понял, без дополнительного текста.\n\n" + formatSummaryBlock(headline, null, "ru") + "\n\nНапиши «Сделай» или нажми «Собрать» - соберу ролик."
          : "Got it, headline only.\n\n" + formatSummaryBlock(headline, null, "en") + '\n\nReply "Build" or tap Build.',
      };
    }
    if (isRefineHooksCommand(text)) {
      return {
        nextState: { ...state, stage: "hooks_offered" },
        action: "refresh_hooks",
        feedback: text,
        replyText: ru ? "Обновляю варианты заголовков…" : "Refreshing headline options…",
      };
    }
    const repick = parseHookOptionChoice(text, state.hookOptions);
    if (repick !== null) {
      const chosen = state.hookOptions[repick]!;
      const nextState: OkiOverlaySessionState = {
        ...state,
        selectedHeadline: chosen,
        stage: "awaiting_extra_text",
      };
      return {
        nextState,
        action: "ask_extra_text",
        replyText: ru
          ? "Поменял на вариант " + (repick + 1) + ": «" + chosen + "».\n\nДобавим короткий дополнительный текст или сразу напиши «Сделай»?"
          : "Switched to option " + (repick + 1) + ': "' + chosen + '".\n\nAdd a short extra line or reply "Build"?',
      };
    }
    const extra = sanitizeOverlayExtraText(text);
    const nextState: OkiOverlaySessionState = {
      ...state,
      selectedHeadline: headline,
      extraText: extra || null,
      extraTextDecided: true,
      stage: "awaiting_confirmation",
    };
    return {
      nextState,
      action: "ask_confirmation",
      replyText: ru
        ? "Добавил короткий текст.\n\n" + formatSummaryBlock(headline, extra || null, "ru") + "\n\nНапиши «Сделай» или нажми «Собрать» - запущу сборку ролика."
        : "Added short extra text.\n\n" + formatSummaryBlock(headline, extra || null, "en") + '\n\nReply "Build" or tap Build to render.',
    };
  }

  const headline = state.selectedHeadline ?? state.hookOptions[0] ?? "";
  if (isBuildConfirmCommand(text)) {
    const nextState: OkiOverlaySessionState = {
      ...state,
      selectedHeadline: headline,
      stage: "rendering",
      renderStatus: "building",
    };
    return {
      nextState,
      action: "start_render",
      replyText: ru
        ? "Запускаю сборку ролика:\n\n" + formatSummaryBlock(headline, state.extraText, "ru") + "\n\nКак только будет готово - покажу видео прямо здесь."
        : "Starting the render:\n\n" + formatSummaryBlock(headline, state.extraText, "en") + "\n\nI'll show the video right here when ready.",
    };
  }

  if (isRefineHooksCommand(text)) {
    return {
      nextState: { ...state, stage: "hooks_offered" },
      action: "refresh_hooks",
      feedback: text,
      replyText: ru ? "Обновляю варианты заголовков…" : "Refreshing headline options…",
    };
  }

  if (isSkipExtraTextCommand(text)) {
    const nextState: OkiOverlaySessionState = {
      ...state,
      extraText: null,
      extraTextDecided: true,
      stage: "awaiting_confirmation",
    };
    return {
      nextState,
      action: "ask_confirmation",
      replyText: ru
        ? "Убрал дополнительный текст.\n\n" + formatSummaryBlock(headline, null, "ru") + "\n\nНапиши «Сделай» или нажми «Собрать»."
        : "Removed extra text.\n\n" + formatSummaryBlock(headline, null, "en") + '\n\nReply "Build" or tap Build.',
    };
  }

  return {
    nextState: state,
    action: "ask_confirmation",
    replyText: ru
      ? "Все настройки на месте, видео сохранено:\n\n" + formatSummaryBlock(headline, state.extraText, "ru") + "\n\nНапиши «Сделай» или нажми «Собрать» - и я соберу ролик."
      : "Everything is saved, your video is ready:\n\n" + formatSummaryBlock(headline, state.extraText, "en") + '\n\nReply "Build" or tap Build to render.',
  };
}

/** Сериализация активной сессии подложки для серверного промпта OKI (дополнительная страховка контекста). */
export function formatOverlayStateForPrompt(
  state: Partial<OkiOverlaySessionState> | null | undefined,
  lang: "ru" | "en" = "ru",
): string | null {
  if (!state || !state.stage || state.stage === "done") return null;
  if (lang === "en") {
    return [
      "ACTIVE OVERLAY VIDEO TASK IN CHAT (DO NOT RESET OR SWITCH TO POSTS/SCRIPTS):",
      "- Stage: " + state.stage,
      "- Video attached: " + (state.video ? state.video.name : "no"),
      state.selectedHeadline ? "- Selected main headline: " + state.selectedHeadline : "",
      state.extraText ? "- Short extra text: " + state.extraText : "",
      "NEVER ask for the video again if it is already attached. NEVER send the user to another cabinet page.",
      "If the user asks to redo text, a meme, or a hook, give numbered options and offer: 'Pick a number - I will put this text on your backing video right away'. NEVER switch to 'write a Reels script'.",
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    "АКТИВНАЯ ЗАДАЧА «ВИДЕО С ТЕКСТОВОЙ ПОДЛОЖКОЙ» В ЧАТЕ (НЕ СБРАСЫВАЙ И НЕ ПЕРЕКЛЮЧАЙ НА ПОСТЫ/СЦЕНАРИИ):",
    "- Этап: " + state.stage,
    "- Видео прикреплено: " + (state.video ? state.video.name : "нет"),
    state.selectedHeadline ? "- Выбранный основной заголовок: " + state.selectedHeadline : "",
    state.extraText ? "- Короткий дополнительный текст: " + state.extraText : "",
    "НИКОГДА не проси загрузить видео повторно, если оно уже прикреплено. НЕ сбрасывай выбранный заголовок и НЕ отправляй в другие разделы кабинета.",
    "Если пользователь просит переделать текст, мем или хук - дай пронумерованные варианты и сразу предложи: «Выбери номер - сразу поставлю этот текст на твою подложку». НЕ переводи в «собрать сценарий под Reels».",
  ]
    .filter(Boolean)
    .join("\n");
}
