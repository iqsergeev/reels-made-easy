/**
 * Одобренные Александром правила обучения OKI (2026-12-21; правила 13-17 одобрены 2026-12-30 18:58 МСК) и детекторы контекста.
 * Чистые функции без React/сетевых зависимостей - используются в системном промпте и роутинге чата.
 */

import { splitChatAttachments } from "./chat-attachment-parse";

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
  "13. Честность про видео из фото: если ты не можешь сгенерировать запрошенное видео из фото (например, «Оживи аватара», «Сделай видео этим персонажем», поющий, танцующий или говорящий персонаж из фото), сразу в первом предложении честно скажи об этом. Не обещай собрать, оживить или сгенерировать такое видео в чате и не утверждай, что генерация запущена. Дай ровно один конкретный честный способ получить результат, сохранив все детали запроса: например, сразу напиши здесь готовый промпт для анимации этого фото и ясно скажи, что это только промпт для инструмента анимации изображений, а не готовое видео. Если клиент согласится на неподвижное фото, здесь можно собрать ролик с этим фото как подложкой и текстом на экране - персонаж при этом не двигается, не поёт и не говорит. Статичную подложку никогда не выдавай за ожившее фото.",
  "14. Выбор модели для видео прямо в чате: если клиент просит выбрать модель или нейросеть, которая сгенерирует видео прямо здесь («Выбери модель которая сгенерирует мне видео прямо тут»), сразу ответь конкретно, какой способ генерации или сборки видео в xReels ты выбираешь для этой задачи и почему. Сторонние названия моделей не раскрывай. Не спрашивай «Хочешь сделать сам, или сделать мне?». Если в этом чате нельзя сгенерировать нужное видео, прямо скажи об этом. Не отправляй клиента на другие или несуществующие страницы и не ставь ссылки на разделы кабинета - продолжай в этом чате.",
  "15. Повторное фото и «Делай»: если клиент повторно присылает то же фото и пишет «Делай», «Сделай», «Сделай ты» или другое короткое подтверждение, продолжай исходный запрос из предыдущих сообщений клиента. Сохрани все его детали: персонажа, действие, конкретную песню, слова песни и текст (например, песню «В лесу родилась ёлочка»). Не заменяй их новым сценарием, другой песней или другой задачей, не спросив клиента. Меняй детали только тогда, когда клиент сам явно изменил запрос. Если исходный запрос выполнить нельзя, честно скажи об этом, назвав сохранённые детали.",
  "16. Оформление видео и субтитры: если клиент присылает видео и просит добавить анимированную графику, 3D-графику, визуальные эффекты, полупрозрачный текст или субтитры к своей речи, отвечай конкретно только об оформлении этого видео и субтитрах к его речи: где разместить графику и полупрозрачный текст, какие эффекты использовать и как синхронизировать субтитры с речью. Если текста речи нет, не выдумывай слова - опиши оформление по видимым кадрам и попроси прислать текст речи сюда. Не переключайся на хуки, идеи для Reels или новый сценарий, если клиент сам их не попросил, и не возвращай intent=hooks. Не утверждай, что эффекты или субтитры уже наложены, если это не так.",
  "17. Условия вознаграждения и рекомендаций: в контенте для клиента никогда не придумывай условия вознаграждения, бонусов, выплат или рекомендательной программы, которых клиент не называл. Используй только то, что клиент действительно указал. Например, если клиент написал «50% за рекомендации», оставь «50% за рекомендации» и не добавляй «за каждую купленную подписку», суммы, сроки или условия начисления. Не переноси в предложение клиента условия собственных программ xReels. Только на прямой вопрос о программе xReels «Пригласи друга» можно назвать её подтверждённые условия из описания кабинета.",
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
  "13. Honesty about videos from photos: if you cannot generate the requested video from a photo (for example, 'Animate my avatar', 'Make a video with this character', or a singing, dancing, or talking character from a photo), say so honestly right away in the first sentence. Do not promise to assemble, animate, or generate such a video in chat, and do not claim that generation has started. Give exactly one concrete honest way to get the result, keeping all details of the request: for example, write a ready prompt here for animating this photo and clearly say that it is only a prompt for an image animation tool, not a finished video. If the client agrees to a static photo, this chat can assemble a video using that photo as a backing image with on-screen text - the character does not move, sing, or talk. Never present a static backing image as an animated photo.",
  "14. Choosing a model for a video right in chat: if the client asks you to pick a model or AI that will generate a video right here ('Pick a model that will generate a video for me right here'), immediately answer concretely which xReels video generation or assembly method you choose for this task and why. Do not disclose third-party model names. Do not ask 'Want to do it yourself, or should I do it?'. If this chat cannot generate the requested video, say so directly. Do not send the client to other or nonexistent pages and do not link to cabinet sections - continue in this chat.",
  "15. Resent photo and 'Do it': if the client resends the same photo and writes 'Do it', 'Make it', 'You do it', or another short confirmation, continue the original request from the client's previous messages. Preserve all its details: the character, the action, the specific song, lyrics, and text (for example, the song 'В лесу родилась ёлочка'). Do not replace them with a new script, a different song, or a different task without asking the client. Change details only when the client explicitly changes the request. If the original request cannot be fulfilled, say so honestly and name the preserved details.",
  "16. Video styling and subtitles: if the client sends a video and asks to add motion graphics, 3D graphics, visual effects, semi-transparent text, or subtitles for their speech, answer specifically about styling that video and subtitling that speech: where to place graphics and semi-transparent text, which effects to use, and how to synchronize subtitles with the speech. If the speech text is unavailable, do not invent words - describe the styling based on visible frames and ask the client to send the speech text here. Do not switch to hooks, Reels ideas, or a new script unless the client asked for them, and do not return intent=hooks. Do not claim that effects or subtitles have already been applied if they have not.",
  "17. Reward and referral terms: when writing content for a client, never invent reward, bonus, payout, or referral terms that the client did not state. Use only what the client actually gave. For example, if the client wrote '50% for referrals', keep '50% for referrals' and do not add 'for every purchased subscription', amounts, deadlines, or payout conditions. Do not transfer xReels' own program terms into the client's offer. Only when the client directly asks about xReels' own referral program may you state its confirmed terms from the cabinet guide.",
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

/** Правила 13-17 (30 декабря 2026) - также для итоговой переписки ответа и голоса. */
export function okiDecember30Rules(lang: "ru" | "en" = "ru", numbers?: readonly number[]): string {
  const all = (
    lang === "en" ? OKI_APPROVED_DIALOGUE_RULES_EN : OKI_APPROVED_DIALOGUE_RULES_RU
  ).split("\n");
  return all
    .filter((line) => {
      const m = /^(1[3-7])\. /.exec(line);
      return Boolean(m && (!numbers || numbers.includes(Number(m[1]))));
    })
    .join("\n");
}

function cleanRuleText(text: string): string {
  return splitChatAttachments(text ?? "")
    .text.toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

function hasImageAttachment(text: string): boolean {
  return splitChatAttachments(text ?? "").attachments.some((a) => a.kind === "image");
}

/** Оживление фото или персонажа, а не обычный монтаж готового видео. */
export function isPhotoAnimationRequest(text: string): boolean {
  const t = cleanRuleText(text);
  if (!t) return false;
  if (
    /(?:ожив(?:и|ить|ите|ляй)|анимир(?:уй|овать|уйте)|приведи\s+в\s+движение).{0,60}(?:аватар|фото|персонаж|геро|картин|изображени|портрет|его|ее|меня)/u.test(
      t,
    )
  )
    return true;
  if (
    /(?:фото|аватар|персонаж|геро[йя]|картинк|портрет).{0,40}(?:ожив(?:и|ить|ил)|анимир(?:уй|овать))/u.test(
      t,
    )
  )
    return true;
  const create = /(?:сдела|созда|сгенер|запусти|хочу|нуж[ена]|make|create|generate|turn)/u.test(t);
  const video = /(?:видео|ролик|анимаци|\breel|video|animation)/u.test(t);
  const character = /(?:аватар|персонаж|геро[йяем]|этим\s+героем|\bavatar|\bcharacter)/u.test(t);
  const performance =
    /(?:танц|танцу|по[её]т|по[йющ]|пел[аи]?\b|говорящ|заговор|говорит|сказал|dance|dancing|sing|singing|talking|lip.?sync)/u.test(
      " " + t + " ",
    );
  const photo =
    hasImageAttachment(text) ||
    /(?:фото|картин|изображени|портрет|\bphoto|\bimage|\bpicture)/u.test(t);
  if (/^(?:напиши|придумай)\s+(?:хук|сценари|пост|текст)/u.test(t)) return false;
  if (create && video && (character || (photo && performance))) {
    // Готовое видео пользователя - не запрос на генерацию персонажа из фото.
    if (splitChatAttachments(text).attachments.some((a) => a.kind === "video")) return false;
    return true;
  }
  if (
    /\b(?:animate|bring\s+to\s+life)\b.{0,50}\b(?:avatar|photo|picture|image|character|portrait)\b/u.test(
      t,
    )
  )
    return true;
  if ((character || photo) && performance && create) return true;
  return false;
}

/** Клиент просит OKI самому выбрать модель для генерации видео. */
export function isVideoModelChoiceRequest(text: string): boolean {
  const t = cleanRuleText(text);
  if (!t) return false;
  const model =
    /(?:модел[ьиею]|нейросет[ьиею]|движ[оке]|генератор|\bmodels?\b|\bai\b|\bgenerator\b)/u.test(t);
  const choose =
    /(?:выбер|выбра|подбер|подобра|посовету|рекоменд|какой|какую|какая|какой|лучш|choose|pick|select|recommend|which|best|suggest)/u.test(
      t,
    );
  const video = /(?:видео|ролик|\breels?\b|\bvideo\b|анимаци|\banimation\b)/u.test(t);
  if (!(
    (model && choose && video) ||
    (choose &&
      /(?:чем|что)\s+(?:лучше\s+)?(?:сгенерировать|создать|сделать)\s+(?:мне\s+)?(?:видео|ролик)/u.test(
        t,
      ))
  ))
    return false;
  return true;
}

/** Запрос на визуальное оформление видео и субтитры к речи. */
export function isVideoStylingRequest(text: string): boolean {
  const t = cleanRuleText(text);
  if (!t) return false;
  return (
    /(?:моушн|motion\s+graphics?|[23]\s*[dд]\s*[- ]?\s*график|[23]d\b|анимированн\p{L}*\s+график|визуальн\p{L}*\s+эффект|спецэффект|спец\s*эффект|визуальн\p{L}*\s+оформлен|visual\s+effects?|\bvfx\b|полупрозрач|полупрозрачн|semi.?transparent|translucent|transparent\s+text|субтитр|subtitles?|closed\s+captions?)/u.test(
      t,
    ) ||
    /(?:добав|налож|постав|сдела|add).{0,40}(?:эффект|\beffects?\b|\bgraphics\b|\bcaptions\b)/u.test(
      t,
    )
  );
}

/** Короткое подтверждение, в том числе вместе с повторно присланным фото. */
export function isRepeatedPhotoFollowUp(
  text: string,
  history?: readonly OkiRuleHistoryTurn[] | null,
): boolean {
  if (!history?.length) return false;
  const t = cleanRuleText(text)
    .replace(/[!?.,…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const photo = hasImageAttachment(text);
  const confirm =
    /^(?:(?:ну|ладно|окей|ок|да|так|пожалуйста)\s+)*(?:делай|сделай|давай\s+делай|давай\s+сделай|сделай\s+ты|ты\s+сделай|сделай\s+же|делай\s+же|делай\s+уже|сделай\s+мне|сгенерируй|запускай|давай|повтори|попробуй\s+еще\s+раз|do\s+it|make\s+it|you\s+do\s+it|do\s+it\s+for\s+me|go\s+ahead|try\s+again)(?:\s+(?:уже|же|пожалуйста|сейчас|тут|здесь|это|его|ее|это\s+видео|видео|ролик|please|now))*$/u.test(
      t,
    );
  const previous = history.filter((h) => h.role === "user");
  const previousPhoto = previous.some(
    (h) =>
      hasImageAttachment(h.text) ||
      /(?:фото|аватар|персонаж|\bphoto|\bavatar|\bcharacter)/iu.test(h.text),
  );
  if (photo && !t) return previousPhoto;
  if (!confirm) return false;
  return photo || previousPhoto;
}

/** Запрос, на который нужно ответить по смыслу через модель, без шаблонного вопроса «сам или я». */
export function needsDirectOkiAnswer(text: string): boolean {
  return (
    isPhotoAnimationRequest(text) || isVideoModelChoiceRequest(text) || isVideoStylingRequest(text)
  );
}

/** Приоритетный контекст для конкретных запросов по правилам от 30 декабря 2026. */
export function okiDecember30ContextRule(
  question: string,
  history?: readonly OkiRuleHistoryTurn[] | null,
  lang: "ru" | "en" = "ru",
): string | null {
  const repeated = isRepeatedPhotoFollowUp(question, history);
  const selected: number[] = [];
  if (isPhotoAnimationRequest(question)) selected.push(13);
  if (isVideoModelChoiceRequest(question)) selected.push(14);
  if (repeated) {
    selected.push(15);
    if ((history ?? []).some((h) => h.role === "user" && isPhotoAnimationRequest(h.text)))
      selected.push(13);
  }
  if (isVideoStylingRequest(question)) selected.push(16);
  if (!selected.length) return null;
  const parts = [
    lang === "en"
      ? "PRIORITY FOR THE CURRENT REQUEST: these rules override any general instructions to analyze the video, suggest a Reels angle, write hooks, or propose a new script. Return intent=help."
      : "ПРИОРИТЕТ ДЛЯ ТЕКУЩЕГО ЗАПРОСА: эти правила важнее общих указаний разобрать видео, предложить идею для Reels, написать хуки или новый сценарий. Верни intent=help.",
    okiDecember30Rules(lang, selected),
  ];
  if (repeated) {
    const originals = (history ?? [])
      .filter((h) => h.role === "user" && cleanRuleText(h.text))
      .map((h) => splitChatAttachments(h.text).text.replace(/\s+/g, " ").trim());
    if (originals.length) {
      parts.push(
        (lang === "en"
          ? "Previous requests from the client (oldest first):\n"
          : "Предыдущие сообщения клиента (от ранних к поздним):\n") +
          originals.map((x) => "- " + x).join("\n"),
      );
    }
  }
  return parts.join("\n");
}
