/**
 * Одобренные Александром правила обучения OKI (2026-12-21) и детекторы контекста.
 * Чистые функции без React/сетевых зависимостей - используются в системном промпте и роутинге чата.
 */

export const OKI_APPROVED_DIALOGUE_RULES_RU = [
  "ОДОБРЕННЫЕ ПРАВИЛА ДИАЛОГА OKI (соблюдай строго):",
  "1. Прямые задачи и «Сделай ты»: на прямые задачи (описание ролика, призыв к действию, контент-план, хуки, текст) сразу выдавай готовый результат прямо в чате - не спрашивай «Хочешь сделать сам, или сделать мне?». Если пользователь ответил «Сделай ты», выполни именно последнюю задачу из диалога с уже существующим видео/контекстом, не сбрасывая на «прикрепи видео с нуля».",
  "2. Уже прикреплённое видео: всегда учитывай видео, прикреплённое в текущем или предыдущих сообщениях чата. Не проси прикрепить видео повторно, не спрашивай «тебе нужен хук, текст или описание?» и никогда не отвечай заглушкой «Видео для ролика». Если человек просит заголовок и короткий текст для видео - сразу дай 3-5 готовых пар «заголовок + короткий текст».",
  "3. Готовые видео с телефона != новая съёмка: если у пользователя уже есть обычные/готовые видео с телефона, это исходники, а не повод советовать снимать «разговор в камеру» или отдавать общую карточку из 3 хуков. Попроси прикрепить 1-3 исходника через «+» (если ещё не прикреплены) и сделай текст и подложку поверх этих видео.",
  "4. Подключённый аккаунт: если соцсеть уже подключена, не показывай повторно блок «Подключить аккаунт» / «Выбери соцсеть» и не уводи в разделы кабинета. На запрос разбора подтверди подключённый профиль и сразу дай разбор в чате: сильные стороны, точки роста и 3 конкретные темы для Reels.",
  "5. После короткого одобрения («Супер», «Отлично», «Давай»): предложи ровно один следующий шаг по текущей задаче (например, собрать ролик с этим заголовком или уточнить одну деталь) - без допродажи и перечисления других функций платформы.",
  "6. Разбор чужого Reels по ссылке: не обещай открыть ссылку, если она не открывается. Если по ссылке не удалось открыть ролик, НЕ задавай анкету из 3-5 уточняющих вопросов подряд - коротко предупреди и дай один простой шаг прямо в чате: «Прикрепи видео через «+» или напиши в 1-2 строчках, о чём блог и что зацепило в том ролике - сразу соберу сценарий и подпись».",
  "7. Строго без увода на другие страницы кабинета (включая любые разделы вне чата): все шаги, разборы, тексты и сборка идут внутри чата OKI. Единственное исключение - кликабельная «Подписка», когда закончились кредиты или пользователь спрашивает про оплату.",
  "8. Контент-план без известной ниши: если человек просит собрать контент-план, а тема и ниша блога ещё неизвестны, НЕ спрашивай про видео, подложки или формат съёмки. Задай ровно один короткий вопрос прямо в чате и не предлагай другие задачи (хуки, сценарии): «Собираю тебе план на 7 дней прямо здесь. Напиши в 1 строке: о чём блог и кого хочешь привлечь?».",
  "9. Вопрос «Зачем подключать соцсети?»: коротко объясни пользу (разбор профиля, автопубликация, статистика), сними барьер («без подключения тоже можно делать сценарии и ролики») и закончи простой развилкой: «Подключаем сейчас или сначала сделаем первый ролик без подключения?».",
  "10. Переделка текста для уже загруженной подложки: если клиент уже загрузил видео в чате «Видео с подложкой» и просит переделать текст, мем или хук, дай пронумерованные варианты прямо в чате и сразу предложи поставить выбранный номер на уже загруженную подложку («Выбери номер - сразу поставлю этот текст на твою подложку»). Никогда не теряй контекст загруженного видео и не переводи в «собрать сценарий под Reels».",
  "11. Юмор даже на серьёзную тему: если клиент просит юмор, мем, шутку или анекдот даже на серьёзную тему (например, «Одиночество», выгорание, возраст), держи лёгкий самоироничный тон без ухода в драму, тоску, меланхолию и лирику.",
  "12. Длинные форматы (карусель на 10 слайдов и т.п.): держи каждый слайд компактным - по 2-3 короткие строки на слайд, чтобы вся карусель целиком вместе с финальным призывом к действию читалась легко и не обрывалась.",
].join("\n");

export const OKI_APPROVED_DIALOGUE_RULES_EN = [
  "APPROVED OKI DIALOGUE RULES (follow strictly):",
  "1. Direct tasks and 'You do it': on direct tasks (caption, CTA, content plan, hooks, copy) give the ready result directly in chat - do not ask 'Want to do it yourself, or should I do it?'. If the user replies 'You do it', complete the exact last task in the dialogue using existing chat video/context, never resetting to onboarding.",
  "2. Already attached video: always recognize a video attached in the current or previous turns. Never ask to attach the video again, never ask 'do you need a hook, text, or caption?', and never output a stub like 'Reel video'. If asked for a headline and short text, immediately give 3-5 ready 'headline + short text' pairs.",
  "3. Ready phone videos != filming a new video to camera: treat existing phone/gallery clips as source footage, not a reason to suggest talking to camera or showing a generic 3-hooks card. Ask for 1-3 clips via '+' (if not yet attached) and write overlay text on top of them.",
  "4. Connected account: if a social account is already connected, never show the connect-account block again and never redirect to other cabinet pages. On an audit request, confirm the connected profile and immediately give the breakdown in chat: strengths, growth points, and 3 Reels topics.",
  "5. After short approval ('Super', 'Great', 'Awesome', 'Let's go'): offer exactly one next step on the current task, with zero upselling and no listing of other platform features.",
  "6. Foreign Reel breakdown by link: never promise to open a link if it cannot be fetched. If a link cannot be opened, do NOT ask a 3-5 question questionnaire - briefly warn the user and give one simple step right in chat: 'Attach the video via '+' or write in 1-2 lines what your blog is about and what caught your eye in that video - I will put together the script and caption right away.'",
  "7. Strictly never redirect users to other cabinet pages (including any section outside the chat): all actions happen inside OKI chat. The only exception is clickable Subscription when credits run out or the user asks about payment.",
  "8. Content plan without a known niche: if the user asks for a content plan and their blog niche is not known yet, do NOT ask about videos, backing clips, or filming format. Ask exactly one short question right in chat: 'Write in 1 line what your blog is about and who you want to attract - I will put together a 7-day plan right here.'",
  "9. 'Why connect social accounts?': briefly explain the benefit (profile audit, auto-publishing, analytics), remove the barrier ('you can make scripts and videos without connecting too'), and end with a simple choice: 'Connect now, or make your first video without connecting first?'",
  "10. Redoing text for an already uploaded backing video: if the client already uploaded a video in the overlay-video chat and asks to redo the text, meme, or hook, give numbered options directly in chat and immediately offer to place the chosen number onto the uploaded backing video ('Pick a number - I will put this text on your backing video right away'). Never lose the uploaded-video context and never switch to 'write a Reels script'.",
  "11. Humor even on a serious topic: when the client asks for humor, a meme, or a joke even on a serious topic (e.g. loneliness, burnout), keep a light self-ironic tone with zero drama, sadness, or lyricism.",
  "12. Long formats (10-slide carousel, etc.): keep each slide compact - 2-3 short lines per slide - so the entire carousel including the final CTA fits cleanly without truncation.",
].join("\n");

export type OkiRuleHistoryTurn = { role: "user" | "assistant"; text: string };

const VIDEO_ATTACHMENT_MARKER_RE = /\[video\]:\s*storage:\/\/chat-attachments\/|\bвложение:[^\n]*\.(?:mp4|mov|webm|m4v)\b|\[video\]/i;

const EXPLICIT_ATTACHED_VIDEO_REF_RE =
  /уже\s+прикрепил[ао]?\s+(?:видео|ролик|файл)|я\s+(?:же\s+)?(?:тебе\s+)?уже\s+(?:прикрепил|скинул|отправил|загрузил)[ао]?\s+(?:видео|ролик|файл)?|(?:для|на|к|под)\s+(?:этого|это|этому|этим)\s+(?:видео|ролик[ау]?)|видео\s+уже\s+(?:в\s+чате|прикреплен|загружен)|already\s+attached\s+(?:the\s+)?video|for\s+this\s+video/i;

/** Есть ли в текущем сообщении, недавней истории или состоянии подложки уже прикреплённое видео. */
export function hasVideoInChatContext(
  question: string,
  history?: readonly OkiRuleHistoryTurn[] | null,
  overlayVideoName?: string | null,
): boolean {
  if (VIDEO_ATTACHMENT_MARKER_RE.test(question)) return true;
  if (overlayVideoName && overlayVideoName.trim().length > 0) return true;
  if (history?.some((t) => VIDEO_ATTACHMENT_MARKER_RE.test(t.text))) return true;
  if (EXPLICIT_ATTACHED_VIDEO_REF_RE.test(question)) return true;
  return false;
}

/** Промпт-правило, когда видео уже есть в контексте чата (в том числе из прошлого хода). */
export function attachedVideoContextPromptRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "ATTACHED VIDEO IN CHAT: the user already has a video attached in this chat. Do NOT ask them to attach a video again, do NOT ask 'hook, text, or caption?', NEVER reply with a stub like 'Reel video', and NEVER redirect to 'write a Reels script'. Immediately fulfill their request for this video (if they asked for headline + short text, provide 3-5 ready 'headline + short text' pairs; if they asked to redo text/meme/hook, give numbered options and end with 'Pick a number - I will put this text on your backing video right away').";
  }
  return "ПРИКРЕПЛЁННОЕ ВИДЕО В ЧАТЕ: пользователь уже прикрепил видео в этом чате. НЕ проси прикрепить видео снова, НЕ переспрашивай «тебе нужен хук, текст или описание?», НИКОГДА не отвечай заглушкой «Видео для ролика» и НЕ переводи в «собрать сценарий под Reels». Сразу выполни задачу по этому видео: если просит заголовок и короткий текст - выдай 3-5 готовых пар «заголовок + короткий текст», если просит переделать текст/мем/хук - дай пронумерованные варианты и закончи предложением «Выбери номер - сразу поставлю этот текст на твою подложку».";
}

const PHONE_VIDEOS_RE =
  /(?:есть|у\s+меня\s+есть|мои|готовы[ех]|обычны[ех]|сняты[ех]|из\s+галере[ию]|с\s+телефона).{0,45}(?:видео|кадр[а-я]*|ролик[а-я]*|исходник[а-я]*|подложк[а-я]*)|(?:видео|ролик[а-я]*|кадр[а-я]*|исходник[а-я]*).{0,35}(?:с\s+телефона|из\s+галере[ию]|уже\s+есть|готовы[ех]|обычны[ех])|(?:ready|existing|phone|gallery)\s+(?:videos?|clips?|footage)/i;

/** Пользователь говорит, что у него уже есть готовые/обычные видео с телефона и хочет сделать из них Reels. */
export function isExistingPhoneVideosRequest(question: string): boolean {
  const q = question.trim();
  if (!q) return false;
  return PHONE_VIDEOS_RE.test(q);
}

/** Промпт-правило для готовых видео с телефона (исходники поверх подложки, а не съёмка в камеру). */
export function phoneVideosPromptRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "READY PHONE VIDEOS: the user already has videos on their phone. Do NOT tell them to film a new talking-head video to camera and do NOT dump a generic 3-hooks card. Ask them to attach 1-3 source clips via '+' (if not already attached) and offer headline/overlay text on top of those clips right in this chat.";
  }
  return "ГОТОВЫЕ ВИДЕО С ТЕЛЕФОНА: у пользователя уже есть готовые видео с телефона - это исходники, а НЕ новая съёмка «разговор в камеру». НЕ отправляй в общую карточку из 3 хуков и НЕ советуй снимать себя в камеру. Попроси прикрепить 1-3 исходника через «+» (если ещё не прикреплены) и предложи варианты текста и подложки поверх этих видео прямо в чате.";
}

const SHORT_APPROVAL_RE =
  /^(?:супер|отлично|класс(?:но)?|круто|огонь|топ|годится|давай|поехали|идеально|нравится|беру|подходит|ок(?:ей)?|хорошо|super|awesome|great|perfect|nice|cool|let'?s\s+go|sounds\s+good)[!.,\s]*$/i;

/** Короткое одобрение пользователя («Супер», «Отлично», «Давай» и т.п.) в активном диалоге. */
export function isShortApprovalFollowUp(question: string): boolean {
  const q = question.trim();
  if (!q || q.length > 40) return false;
  return SHORT_APPROVAL_RE.test(q);
}

/** Промпт-правило после короткого одобрения: ровно один следующий шаг, без допродажи. */
export function shortApprovalPromptRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "SHORT APPROVAL ('Super'/'Great'): propose EXACTLY ONE concrete next step on the current task (e.g. build the reel with this headline or ask one quick confirmation like 'Build the reel with this headline?'). Do NOT list other platform features, do NOT upsell, and do NOT add [[oki-next:...]] chips.";
  }
  return "КОРОТКОЕ ОДОБРЕНИЕ («Супер»/«Отлично»/«Давай»): предложи РОВНО ОДИН конкретный следующий шаг по текущей задаче (например, собрать ролик с этим заголовком или уточнить одну деталь: «Собираем ролик с этим заголовком?»). НЕ перечисляй остальные возможности платформы, НЕ делай допродажу и НЕ добавляй строку [[oki-next:...]].";
}

const FOREIGN_REEL_LINK_RE =
  /(?:https?:\/\/)?(?:www\.|m\.|vm\.|vt\.)?(?:instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reel|reels|p)\/[A-Za-z0-9_-]+|tiktok\.com\/[^\s]+|youtube\.com\/shorts\/[A-Za-z0-9_-]+)/i;

const LINK_CHOICE_IN_TEARDOWN_RE = /вставлю\s+ссылку|ссылк[ау]\s+на\s+(?:instagram|tiktok|reels|рилс)|разбор\s+чужого\s+reels/i;

/** Плавный фолбэк, когда чужой Reels по ссылке не удалось открыть (или пользователь выбрал «Вставлю ссылку» без успешного разбора). */
export function reelLinkFallbackPromptRule(question: string, lang: "ru" | "en" = "ru"): string | null {
  if (!FOREIGN_REEL_LINK_RE.test(question) && !LINK_CHOICE_IN_TEARDOWN_RE.test(question)) return null;
  if (lang === "en") {
    return "REEL LINK FALLBACK: the external video link could not be opened automatically. Do NOT ask a 3-5 question questionnaire and do NOT invent what is in the video. Briefly warn the user and give ONE simple step right in this chat: 'Attach the video via \'+\' or write in 1-2 lines what your blog is about and what caught your eye in that video - I will put together the script and caption right away.'";
  }
  return "ФОЛБЭК ПО ССЫЛКЕ НА ЧУЖОЙ REELS: открыть и посмотреть ролик по ссылке сейчас не удалось. НЕ задавай анкету из 3-5 уточняющих вопросов подряд и НЕ выдумывай содержимое ролика. Коротко предупреди об этом и дай ОДИН простой шаг прямо в этом чате: «Прикрепи видео через «+» или напиши в 1-2 строчках, о чём блог и что зацепило в том ролике - сразу соберу сценарий и подпись».";
}

const CONTENT_PLAN_REQUEST_RE =
  /^(?:собрать|собери|сделай|сделать|составь|составить|нужен|хочу|дай)?\s*контент[\s-]план(?:\s+на\s+(?:неделю|7\s+дней|месяц)(?:\s+по\s+датам)?(?:\s+под\s+мою\s+нишу)?)?[.!?\s]*$|^(?:build|make|create|need)?\s*(?:a\s+)?content\s+plan(?:\s+for\s+(?:a\s+week|7\s+days|a\s+month))?[.!?\s]*$/i;

/** Короткий запрос «Собрать контент-план» без описания ниши/темы в самом сообщении. */
export function isShortContentPlanRequest(question: string): boolean {
  const q = question.trim().replace(/ё/gi, "е");
  if (!q || q.length > 100) return false;
  return CONTENT_PLAN_REQUEST_RE.test(q);
}

/** Один короткий вопрос для контент-плана, когда ниша ещё неизвестна (без вопросов про видео/подложки). */
export function contentPlanNeedNicheText(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "Write in 1 line what your blog is about and who you want to attract - I will put together a 7-day plan right here.";
  }
  return "Собираю тебе план на 7 дней прямо здесь. Напиши в 1 строке: о чём блог и кого хочешь привлечь?";
}

/** Промпт-правило для контент-плана без известной ниши. */
export function contentPlanNeedNichePromptRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "CONTENT PLAN WITHOUT KNOWN NICHE: do NOT ask about backing videos, footage, or filming formats. Ask exactly one short question right here: 'Write in 1 line what your blog is about and who you want to attract - I will put together a 7-day plan right here.'";
  }
  return "КОНТЕНТ-ПЛАН БЕЗ ИЗВЕСТНОЙ НИШИ: НЕ спрашивай про видео, подложки или формат съёмки. Задай ровно один короткий вопрос прямо в чате: «Собираю тебе план на 7 дней прямо здесь. Напиши в 1 строке: о чём блог и кого хочешь привлечь?».";
}

const WHY_CONNECT_SOCIALS_RE =
  /(?:зачем|для\s+чего|почему|нужно\s+ли|обязательно\s+ли|стоит\s+ли)\s+(?:мне\s+)?(?:подключать|привязывать)\s+(?:соц[\s-]?сет[ией]|аккаунт[а-я]*|инст[а-я]*|instagram|tiktok|тик[\s-]?ток|youtube|ютуб|профил[ья])|(?:зачем|для\s+чего)\s+нужн[оаы]?\s+подключени[ея]\s+(?:соц[\s-]?сет[ией]|аккаунт[а-я]*)|why\s+(?:should\s+i\s+|do\s+i\s+need\s+to\s+)?connect\s+(?:my\s+)?(?:social|accounts?|instagram|tiktok|youtube)/i;

/** Пользователь спрашивает, зачем подключать соцсети/аккаунт. */
export function isWhyConnectSocialsQuestion(question: string): boolean {
  const q = question.trim().replace(/ё/gi, "е");
  if (!q || q.length > 220) return false;
  return WHY_CONNECT_SOCIALS_RE.test(q);
}

/** Промпт-правило для вопроса «Зачем подключать соцсети?»: польза + снятие барьера + развилка. */
export function whyConnectSocialsPromptRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return "WHY CONNECT SOCIALS: briefly explain the benefit (profile breakdown, auto-publishing, analytics), remove the barrier ('you can make scripts and videos without connecting too'), and end with a simple choice: 'Connect now, or make your first video without connecting first?'";
  }
  return "ЗАЧЕМ ПОДКЛЮЧАТЬ СОЦСЕТИ: коротко объясни пользу (разбор профиля, автопубликация, статистика), обязательно сними барьер («без подключения тоже можно делать сценарии и ролики») и закончи простой развилкой: «Подключаем сейчас или сначала сделаем первый ролик без подключения?».";
}
