/** История обновлений кабинета: новые записи добавляй в начало массива. */
import type { Lang } from "@/lib/i18n";

export type ChangelogEntry = {
  /** Номер вида 1.21 - его же показываем в «Аккаунте». */
  version: string;
  /** Гражданская дата выпуска YYYY-MM-DD. */
  date: string;
  /** 1-3 коротких пункта для пользователя, без служебных деталей. */
  bullets: { ru: string[]; en: string[] };
};

/**
 * Пользовательские релизы, новые сверху. Версия в кабинете - у первой записи.
 * Служебное (миграции, тесты, рефакторинг) и вещи только для владельца сюда не пишем.
 * Правки публичной страницы «Презентация» (/presentation) сюда не пишем: это отдельная сущность, не история кабинета.
 */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.746",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В «Моём контенте» фото и видео открываются быстрее: в просмотре показывается лёгкое превью, а оригинал скачивается по кнопке «Скачать»",
        "Превью карточек сохраняются в браузере, поэтому при повторном открытии раздела они появляются сразу",
        "На телефоне баланс и кнопка «Выбрать подписку» теперь стоят отдельной строкой и не перекрывают плашку «Чат в Telegram»",
      ],
      en: [
        "Photos and videos in My content open faster: the viewer shows a lightweight preview, and the original is saved with Download",
        "Card previews are cached in the browser, so they appear right away when you open the section again",
        "On mobile, the balance and Choose a subscription button now have their own row and no longer overlap the Telegram chat badge",
      ],
    },
  },
  {
    version: "1.745",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Вверху кабинета рядом с балансом появилась кнопка «Выбрать подписку», а внизу меню - пункт «Подписка и кредиты» с двумя подписками и пакетами кредитов",
        "Перед запуском генерации видна её стоимость в кредитах, а если кредитов не хватает, можно пополнить баланс или выбрать подписку, не теряя проект",
        "Баланс кредитов обновляется сразу после списания, без перезагрузки страницы",
      ],
      en: [
        "The top of the cabinet now shows a Choose a subscription button next to your balance, and the bottom of the menu has Subscription and credits with both subscriptions and credit packs",
        "Each generation shows its credit cost before launch, and if credits run short you can top up or choose a subscription without losing your project",
        "The credit balance updates right after a charge, without reloading the page",
      ],
    },
  },
  {
    version: "1.744",
    date: "2027-01-02",
    bullets: {
      ru: [
        "При создании аватара фото с телефона выравниваются без искажения черт лица, а записанный голос сразу открывается в плеере со статусом подготовки",
        "На старте в чате OKI для бесплатного доступа появился понятный блок с возможностями xReels и тремя уровнями: «Бесплатно», «Базовый» и «Полный доступ»",
        "Генерация роликов с подложкой стала быстрее и надёжнее для крупных видео с телефона",
      ],
      en: [
        "Avatar creation now normalizes phone photo orientation to keep facial proportions accurate, and recorded voice opens in the player right away with a preparation indicator",
        "Free-access users now see a clear overview of xReels and the Free, Basic, and Full access levels right on the OKI start screen",
        "Backing video generation is faster and more reliable for large phone videos",
      ],
    },
  },
  {
    version: "1.743",
    date: "2027-01-02",
    bullets: {
      ru: [
        "OKI разбирает открытый Instagram по нику, показывает подложки, медиаплан и ролики для самостоятельной публикации прямо в чате",
        "Нажми на подложку в «Моём контенте», чтобы посмотреть её; новые подложки сохраняются без нарезки",
        "Баланс можно пополнить рядом с его отображением и в чате OKI; в разделе «В тренде» появилась кнопка «Показать результаты»",
      ],
      en: [
        "OKI analyzes a public Instagram profile by username and shows backgrounds, the content plan and videos for manual publishing right in chat",
        "Click a background in My content to watch it; new backgrounds are saved without splitting",
        "Top up your balance wherever it is shown and in the OKI chat; Trending now has a button that takes you to the results",
      ],
    },
  },
  {
    version: "1.742",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В карточке готового монтажа в чате OKI можно сделать обложку 3:4: выбрать кадр, поправить заголовок и скачать её",
        "Динамические врезки приближают кадр плавно и возвращают его к обычному масштабу на склейке",
        "Если в исходном видео уже есть текст, приближение не применяется, чтобы текст не обрезался",
      ],
      en: [
        "The finished montage card in the OKI chat can make a 3:4 cover: pick a frame, edit the title and download it",
        "Dynamic inserts zoom the frame smoothly and return to the normal scale at the cut",
        "If the source video already contains text, the zoom is not applied so the text is not cropped",
      ],
    },
  },
  {
    version: "1.741",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Монтаж из твоих видео сохраняет все фразы целиком и завершает ролик без обрыва",
        "Если в исходном видео уже есть текст, новые субтитры отключаются, но их можно включить вручную",
        "Удаляются только настоящие повторы и тихие паузы, а звук и видео заканчиваются одновременно",
      ],
      en: [
        "Montage from your videos keeps every phrase in full and finishes the video without cutting it off",
        "If the source video already contains text, new subtitles are turned off, and you can turn them on manually",
        "Only actual repeated takes and silent pauses are removed, and audio and video end together",
      ],
    },
  },
  {
    version: "1.740",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В чате OKI под ответами больше не показывается строка о списании кредитов",
        "Кредиты списываются как раньше, а баланс можно посмотреть в разделе «Подписка»",
      ],
      en: [
        "OKI chat no longer shows a credit charge line under replies",
        "Credits are charged as before, and you can check your balance in the subscription section",
      ],
    },
  },
  {
    version: "1.739",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В новом чате OKI появилась карточка «Монтаж из твоих видео»: загрузи до 10 клипов, и система соберёт Reels 1080×1920",
        "Автовыбор лучших дублей, вырезание пауз, 6 стилей субтитров в безопасной зоне, музыка и монтаж даже без речи",
        "Стоимость видна сразу до запуска, а готовый ролик можно поправить без повторной загрузки клипов",
      ],
      en: [
        "Added «Montage from your videos» in OKI new chat: upload up to 10 clips to build a 1080×1920 Reel",
        "Automatic best-take selection, pause trimming, 6 safe-zone subtitle styles, music, and music-cut mode when clips have no speech",
        "Upfront credit pricing before launch and quick post-render edits without re-uploading clips",
      ],
    },
  },
  {
    version: "1.738",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Во время разбора аккаунта OKI показывает этапы и время ожидания, а при ошибке даёт повторить разбор",
        "После готового разбора OKI предлагает сценарий ролика или контент-план вместо повторного разбора",
        "Текст разбора аккаунта стал чище: служебные пометки больше не показываются",
      ],
      en: [
        "During an account analysis, OKI shows the steps and elapsed time, and lets you retry if something goes wrong",
        "After an analysis, OKI suggests a Reel script or a content plan instead of analyzing the account again",
        "Account analysis text is cleaner and no longer shows internal labels",
      ],
    },
  },
  {
    version: "1.737",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Под ответом консилиума OKI теперь видна вся сумма списанных кредитов",
        "Стоимость ответа консилиума включает работу OKI: обычный ответ больше не оплачивается сверх неё",
        "Во всех ответах OKI используется только короткий дефис",
      ],
      en: [
        "The line under an OKI consilium answer now shows the total credits charged",
        "The consilium price includes OKI's work: a standard reply is no longer charged on top of it",
        "All OKI answers now use only the short dash",
      ],
    },
  },
  {
    version: "1.736",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Карточки «Видео с нейросетями» и «Картинка с нейросетями» сразу открывают редактор генерации в чате OKI",
        "В редакторе можно написать описание, выбрать модель и формат, добавить фото и увидеть стоимость до запуска",
        "Готовые видео и картинки появляются прямо в чате, оттуда же их можно скачать",
      ],
      en: [
        "The AI video and AI image cards now open the generation editor right away in the OKI chat",
        "In the editor you can write a description, choose a model and format, add photos, and see the cost before starting",
        "Finished videos and images appear right in the chat, where you can download them",
      ],
    },
  },
  {
    version: "1.735",
    date: "2027-01-02",
    bullets: {
      ru: [
        "Карусели по умолчанию теперь 3:4 (1080×1440), форматы 4:5 и 1:1 можно выбрать как раньше",
        "Текст, хуки и субтитры в Reels держатся в безопасной зоне: 250 px сверху, 420 px снизу и 140 px справа свободны",
        "Обложки роликов делаются 3:4, заголовок ставится по центру, чтобы сетка профиля его не обрезала",
      ],
      en: [
        "Carousels now default to 3:4 (1080×1440); 4:5 and 1:1 are still available",
        "Reels text, hooks and subtitles stay inside the safe zone: 250 px free at the top, 420 px at the bottom and 140 px on the right",
        "Reel covers are made in 3:4 with the title centered so the profile grid does not crop it",
      ],
    },
  },
  {
    version: "1.734",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В «Видео с аватаром» можно выбрать своего аватара из «Моих аватаров» или из подключённого модуля аватаров",
        "В шаге «Голос и подача» появились свои голоса: клонированный голос, голос из «Моих аватаров» и голоса из подключённого модуля озвучки",
      ],
      en: [
        "Avatar video now lets you pick your own avatar from My avatars or from your connected avatar module",
        "The Voice and delivery step now shows your own voices: a cloned voice, the voice from My avatars, and voices from your connected voice module",
      ],
    },
  },
  {
    version: "1.733",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В форме «Видео с аватаром» поле темы стало удобнее: теперь высота как у соседней кнопки, а текст не прижимается к рамке",
      ],
      en: [
        "The topic field in the avatar video form is now as tall as the button next to it, with more space between the text and the border",
      ],
    },
  },
  {
    version: "1.732",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В «Возможностях xReels» на стартовом экране появились карточки «Видео с нейросетями», «Видео с аватаром» и «Картинка с нейросетями»",
        "Каждая новая карточка запускает создание прямо в чате с OKI",
      ],
      en: [
        "The xReels features on the start screen now include AI video, avatar video, and AI image cards",
        "Each new card lets you start creating right in the OKI chat",
      ],
    },
  },
  {
    version: "1.731",
    date: "2027-01-02",
    bullets: {
      ru: [
        "В «Моём контенте» на вкладке «Шаблоны» оставили только шаблоны по нишам, где ты можешь выбрать подходящий ролик и собрать свой",
      ],
      en: [
        "The Templates tab in My Content now shows only templates by niche, where you can pick a video and create your own",
      ],
    },
  },
  {
    version: "1.730",
    date: "2027-01-01",
    bullets: {
      ru: [
        "Появились умные автоответы OKI на комментарии под твоими роликами и постами в Instagram - вкладка «Автоответы на комментарии» в разделе «Кодовые слова»",
        "Можно настроить стиль ответа, вопрос в конце для продолжения диалога, слова-исключения, дневной лимит и проверить пример ответа до включения",
        "Боты на кодовые слова срабатывают первыми, спам и старые комментарии пропускаются, а все ответы видны в журнале",
      ],
      en: [
        "Added smart OKI auto-replies to comments under your own Instagram reels and posts - open the Comment auto-replies tab inside Code words",
        "Configure reply tone, follow-up questions, ignore words, daily limit and preview a sample reply before turning it on",
        "Code-word automations always take priority, spam and older comments are skipped, and every reply appears in the log",
      ],
    },
  },
  {
    version: "1.729",
    date: "2026-12-31",
    bullets: {
      ru: ["В статьях и ответах на вопросы уточнили, что в бесплатной версии можно собрать до 5 роликов с подложкой"],
      en: ["Guides and FAQ now clarify that the free version lets you build up to 5 reels from your own clips"],
    },
  },
  {
    version: "1.728",
    date: "2026-12-31",
    bullets: {
      ru: [
        "На сайте появились страницы «О сервисе» и «Для ИИ-агентов» с описанием xReels, подписок и MCP-сервера",
        "В статьях видны автор и дата обновления, метка «Короткий ответ» и содержание с переходом к разделам",
        "В подвале сайта добавлены ссылки на «О сервисе» и «Для ИИ-агентов»",
      ],
      en: [
        "The site now has About and For AI agents pages describing xReels, subscriptions and the MCP server",
        "Guides now show the author and update date, a Short answer label and a table of contents",
        "The site footer now links to About and For AI agents",
      ],
    },
  },
  {
    version: "1.727",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Раздел «В тренде» теперь каждый день собирает свежие ролики по всем 14 нишам",
        "Лента открывается сразу на твоей нише, а кнопкой «Все ниши» можно посмотреть остальные",
        "Если в твоей нише мало роликов за 7 дней, лента сама показывает период 30 или 90 дней",
      ],
      en: [
        "The Trending section now collects fresh videos every day across all 14 niches",
        "The feed opens on your niche right away, and the All niches button shows the rest",
        "If your niche has few videos from the last 7 days, the feed widens the period to 30 or 90 days",
      ],
    },
  },
  {
    version: "1.726",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Через MCP можно загрузить готовое видео до 300 МБ по публичной https-ссылке: upload_media с fileUrl",
        "Файл по ссылке сохраняется без сжатия, а в ответе приходят его данные: размер, длительность, разрешение, fps, битрейт и кодеки",
      ],
      en: [
        "Through MCP you can upload a finished video up to 300 MB from a public https link: upload_media with fileUrl",
        "A file from a link is kept without compression, and the response includes its details: size, duration, resolution, fps, bitrate and codecs",
      ],
    },
  },
  {
    version: "1.725",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Готовый ролик MP4 теперь можно загрузить до 300 МБ: в «Моём контенте», в медиаплане и через MCP",
        "Большой файл загружается напрямую в хранилище, с прогрессом и докачкой, а оригинал сохраняется без сжатия и без уменьшения разрешения",
        "До отправки видно размер файла и лимит, а через MCP можно проверить данные видео: длительность, разрешение, fps, битрейт и кодеки",
      ],
      en: [
        "A finished MP4 video can now be uploaded up to 300 MB: in My content, in the media plan and through MCP",
        "A large file uploads straight to storage, with progress and resume, and the original is kept without compression or downscaling",
        "Before sending you see the file size and the limit, and through MCP you can check the video details: duration, resolution, fps, bitrate and codecs",
      ],
    },
  },
  {
    version: "1.724",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Через MCP можно создать свой голос по разрешённому аудиореференсу и сохранить его под именем с постоянным voiceId",
        "Свой голос появляется в list_voices с пометкой своего голоса и образцом для прослушивания",
        "Стоимость создания голоса и озвучки видна до списания, один voiceId подходит для реплик в кадре и за кадром",
      ],
      en: [
        "MCP can create your own voice from a permitted audio reference and save it under a name with a permanent voiceId",
        "Your own voice appears in list_voices marked as your own, with a sample to listen to",
        "The cost of creating a voice and of voiceover is shown before credits are charged, and one voiceId works for on-camera and off-camera lines",
      ],
    },
  },
  {
    version: "1.723",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Озвучка по сохранённому voice ID через MCP снова возвращает готовый MP3",
        "list_voices показывает стабильный каталог голосов: voiceId, название, пол и характер голоса",
        "Можно передать voiceId или название голоса, стоимость и баланс видны до запуска",
      ],
      en: [
        "Voiceover by a saved voice ID through MCP returns a finished MP3 again",
        "list_voices shows a stable voice catalog: voiceId, name, gender and voice style",
        "You can pass a voiceId or a voice name, and the cost and balance are shown before launch",
      ],
    },
  },
  {
    version: "1.722",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Ссылка на готовую озвучку из MCP-подключения теперь открывается на xreels.one и скачивает аудиофайл MP3",
      ],
      en: [
        "The link to a finished voiceover from the MCP connection now opens on xreels.one and downloads the MP3 audio file",
      ],
    },
  },
  {
    version: "1.721",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Озвучка по сохранённому голосу через MCP-подключение теперь сохраняет готовый аудиофайл и возвращает ссылку на него",
      ],
      en: [
        "Voiceover with a saved voice through the MCP connection now saves the finished audio file and returns a link to it",
      ],
    },
  },
  {
    version: "1.720",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Озвучка встроенным голосом xReels через MCP-подключение теперь работает и через подключённый модуль голосов",
      ],
      en: [
        "Voiceover with a built-in xReels voice through the MCP connection now also works through your connected voice module",
      ],
    },
  },
  {
    version: "1.719",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Расчёт стоимости озвучки через MCP-подключение стал надёжнее: цена встроенного голоса xReels показывается до запуска в любом случае",
      ],
      en: [
        "Voiceover cost estimates through the MCP connection are more reliable: the price for a built-in xReels voice is always shown before launch",
      ],
    },
  },
  {
    version: "1.718",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Стоимость озвучки по сохранённому голосу через MCP-подключение теперь можно узнать до запуска даже без активной подписки",
      ],
      en: [
        "You can now see the cost of a voiceover with a saved voice through the MCP connection before launch even without an active subscription",
      ],
    },
  },
  {
    version: "1.717",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Через MCP-подключение теперь можно озвучить текст сохранённым голосом по voice ID и получить ссылку на готовый аудиофайл",
        "Стоимость озвучки в кредитах и баланс можно посмотреть до запуска, а русский текст перед озвучкой автоматически получает ударения",
      ],
      en: [
        "Through the MCP connection you can now voice text with a saved voice by voice ID and get a link to the finished audio file",
        "You can see the voiceover cost in credits and your balance before launch, and Russian text gets stresses placed automatically before voicing",
      ],
    },
  },
  {
    version: "1.716",
    date: "2026-12-31",
    bullets: {
      ru: [
        "Кнопка «Добавить» в «Медиаплане» открывает окно, где можно выбрать готовый ролик или карусель из «Моего контента» и сразу запланировать выход",
        "В этом же окне можно загрузить свой ролик или готовую карусель, не уходя из «Медиаплана»",
      ],
      en: [
        "The Add button in the media plan opens a window where you can choose a ready video or carousel from My content and schedule it right away",
        "In the same window you can upload your own video or a ready carousel without leaving the media plan",
      ],
    },
  },
  {
    version: "1.715",
    date: "2026-12-30",
    bullets: {
      ru: [
        "Медиаплан теперь обновляет статус уже вышедших публикаций, даже если в очереди много запланированных роликов",
      ],
      en: [
        "The media plan now updates the status of publications that already went out, even when many reels are queued",
      ],
    },
  },
  {
    version: "1.714",
    date: "2026-12-30",
    bullets: {
      ru: [
        "Кнопка «Добавить слайды» в окне загрузки готовой карусели теперь хорошо читается при светлой теме",
      ],
      en: [
        "The Add slides button in the ready carousel upload window is now easy to read in the light theme",
      ],
    },
  },
  {
    version: "1.713",
    date: "2026-12-30",
    bullets: {
      ru: [
        "В «Моём контенте» можно загрузить готовую карусель из 2-20 слайдов JPG или PNG: порядок, пропорции и качество сохраняются, кредиты не списываются",
        "Готовую карусель можно импортировать и через MCP командой import_carousel, а затем поставить в медиаплан командой schedule_carousel",
      ],
      en: [
        "In My content you can upload a ready carousel of 2-20 JPG or PNG slides: order, aspect ratio and quality stay the same, no credits are charged",
        "A ready carousel can also be imported via MCP with import_carousel and then scheduled with schedule_carousel",
      ],
    },
  },
  {
    version: "1.712",
    date: "2026-12-30",
    bullets: {
      ru: [
        "OKI сразу честно говорит, что можно сделать с твоим видео или фото, и сохраняет детали запроса при повторной отправке",
        "На просьбу оформить видео OKI отвечает про эффекты и субтитры, а в текстах использует только те условия вознаграждения, которые указал ты",
      ],
      en: [
        "OKI tells you right away what can be done with your video or photo and keeps the details of your request when you send it again",
        "When you ask to style a video, OKI focuses on effects and subtitles, and uses only the reward terms you provided",
      ],
    },
  },
  {
    version: "1.711",
    date: "2026-12-30",
    bullets: {
      ru: [
        "Если аккаунт соцсети отключился, в кабинете появляется предупреждение с кнопкой «Переподключить»",
      ],
      en: [
        "If a social account gets disconnected, the cabinet shows a warning with a Reconnect button",
      ],
    },
  },
  {
    version: "1.710",
    date: "2026-12-29",
    bullets: {
      ru: [
        "Ролики, собранные по видео-шаблону, подписаны в «Моём контенте» как «Видео по шаблону»",
        "Текст озвучки из описания объекта точнее держится фактов из описания",
      ],
      en: [
        "Reels made from a video template are labeled Template video in My content",
        "Voiceover text built from a property description sticks more closely to the facts in it",
      ],
    },
  },
  {
    version: "1.709",
    date: "2026-12-29",
    bullets: {
      ru: [
        "Сборка роликов по видео-шаблонам стала надёжнее: готовое видео сохраняется в «Мой контент» и после долгой сборки",
      ],
      en: [
        "Video template renders are more reliable: the finished video is saved to My content even after a long render",
      ],
    },
  },
  {
    version: "1.708",
    date: "2026-12-29",
    bullets: {
      ru: [
        "Разбор кадров в разделе «В тренде» теперь загружает ролики Instagram и учитывает речь в ролике",
        "В упаковке аккаунта убрана двойная нумерация этапов воронки и шагов",
      ],
      en: [
        "Frame breakdown in Trending now loads Instagram videos and takes the video's speech into account",
        "Duplicate numbering was removed from funnel stages and steps in account packaging",
      ],
    },
  },
  {
    version: "1.707",
    date: "2026-12-29",
    bullets: {
      ru: [
        "У каждого видео-шаблона теперь свой образец со звуком, а короткие тизеры помечены отдельно",
        "В разделе «Недвижимость» появились новые шаблоны для брокеров: личный блог, дома, участки, коммерция и район",
        "Кнопка «Сделать ремикс» собирает ролик из описания объекта, фото и планировки",
      ],
      en: [
        "Every video template now has its own sample with sound, and short teasers are marked separately",
        "Real estate now has new templates for brokers: personal blog, houses, land, commercial property and the neighborhood",
        "The Make a remix button builds a reel from the property description, photos and floor plan",
      ],
    },
  },
  {
    version: "1.706",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В разборе аккаунта появилась упаковка: имя и шапка профиля, актуальное, аудитория, предложение, воронка, рубрики, план на 14 дней и проверки гипотез",
        "Отчёт разбора показывает все блоки, объясняет число роликов, отмечает ненадёжные метрики и отделяет факты от гипотез",
        "Разбор привязан к актуальному аккаунту, устойчивее к сбоям, а весь отчёт можно скачать одним файлом",
      ],
      en: [
        "Account analysis now includes packaging: profile name and bio, highlights, audience, offer, funnel, content pillars, a 14-day plan and hypothesis tests",
        "The analysis report shows every block, explains the video count, flags unreliable metrics and separates facts from hypotheses",
        "Analysis is tied to the current account, handles temporary failures better, and the full report can be downloaded as one file",
      ],
    },
  },
  {
    version: "1.705",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В чате OKI появился режим «Сюжетный ролик»: несколько сцен, озвучка, субтитры по словам и музыка",
        "Кадры можно взять из своих видео и фото или из свободной библиотеки, а сценарий и голос настроить до сборки",
        "Стоимость видна по этапам, готовый ролик сохраняется в «Мой контент» без публикации",
      ],
      en: [
        "OKI chat has a new story video option: several scenes, voiceover, word-level subtitles and music",
        "Use your own videos and photos or frames from a free library, and adjust the script and voice before rendering",
        "The cost is shown per stage, and the finished video is saved to My content without publishing",
      ],
    },
  },
  {
    version: "1.704",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В разделе «В тренде» лента показывает только ролики, опубликованные за выбранный период, и сортирует их строго по выбранному показателю",
        "В «Разборе ролика» можно разобрать кадры, хук первых секунд и темп монтажа",
        "Шаблоны «Повтори тренд» больше не содержат цифр без источника, а отсутствие данных отмечается явно",
      ],
      en: [
        "In Trending, the feed shows only videos published within the selected period and sorts them strictly by the chosen metric",
        "In the video breakdown you can analyze frames, the opening hook and the editing pace",
        "Repeat a trend templates no longer include unsourced numbers, and missing data is marked explicitly",
      ],
    },
  },
  {
    version: "1.703",
    date: "2026-12-29",
    bullets: {
      ru: [
        "Появилась возможность создать свой аватар: загрузи фото и запиши голос",
        "xReels сделает фото-паспорт и короткое видео с твоим голосом и сохранит их в «Мои аватары»",
        "Стоимость в кредитах видна до запуска и списывается только после подтверждения",
      ],
      en: [
        "You can now create your own avatar: upload photos and record your voice",
        "xReels makes a photo passport and a short video with your voice and saves them to My avatars",
        "The credit cost is shown before launch and charged only after you confirm",
      ],
    },
  },
  {
    version: "1.702",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В «Статистике» малые доли в воронке показываются точно, например 0,02%, и видно, от скольких просмотров они посчитаны. Добавлены сохранения, репосты, удержание, режимы выхода, время публикации и эффективность кодовых слов",
        "Автоматизации кодовых слов показывают актуальное имя аккаунта, в настройках можно проверить слово без отправки, а в журнале видны источник и причина ошибки",
        "Минимальные цены в окне баланса кредитов теперь берутся из общего прайса",
      ],
      en: [
        "In Statistics, small funnel shares are shown precisely, such as 0.02%, along with the number of views they are based on. Saves, shares, retention, publishing modes, publishing time and code word performance were added",
        "Code word automations show the current account name, settings let you test a word without sending anything, and the log shows the source and the reason for a failure",
        "Minimum prices in the credit balance window now come from the shared pricing table",
      ],
    },
  },
  {
    version: "1.701",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В MCP generate_media можно передать фото, видео и голос как референсы, в том числе из «Моих аватаров»",
        "Если модель не принимает такой референс, ошибка приходит до списания кредитов",
        "MCP import_reel загружает готовый MP4 в медиаплан на выбранный аккаунт без дублей",
      ],
      en: [
        "MCP generate_media accepts photo, video and voice references, including from My Avatars",
        "If a model does not accept a reference, the error comes before credits are charged",
        "MCP import_reel adds a finished MP4 to the media plan on a chosen account without duplicates",
      ],
    },
  },
  {
    version: "1.700",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В «Видео с подложкой» хуки, текст и описание теперь пишутся отдельно для каждого исходника по тому, что видно в кадре",
        "Можно выбрать короткий заголовок или длинный текст, проверить читаемость и сохранить ролик в черновики",
        "Подложки принимают фото JPG, PNG и HEIC вместе с видео, а галерея подложек в «Мой контент» загружается надёжнее",
      ],
      en: [
        "In backing videos, hooks, on-screen text and captions are now written separately for each source from what is visible in the frame",
        "Pick a short headline or a long text, check readability and save the reel to drafts",
        "Backings accept JPG, PNG and HEIC photos alongside videos, and the backings gallery in My content loads more reliably",
      ],
    },
  },
  {
    version: "1.699",
    date: "2026-12-29",
    bullets: {
      ru: [
        "Медиаплан показывает все запланированные и вышедшие ролики, даже если после них появилось много новых",
        "В MCP get_calendar появились фильтры по аккаунту и статусу, общее число записей и постраничная выдача",
        "MCP list_library листает все готовые ролики и показывает аккаунт, задание и ссылку на пост",
      ],
      en: [
        "The media plan shows every scheduled and published video, even after many new ones are added",
        "MCP get_calendar now has account and status filters, a total count and pagination",
        "MCP list_library pages through all ready videos and shows the account, task and post link",
      ],
    },
  },
  {
    version: "1.698",
    date: "2026-12-29",
    bullets: {
      ru: [
        "В «Моём контенте» появилась вкладка «Мои аватары» с паспортами персонажей: фото, видео, описание и характеристики",
        "Кнопка «Использовать как референс» подставляет паспорт аватара в форму генерации изображения или видео",
        "Паспорта аватаров можно изменять и удалять, а агент видит их через MCP",
      ],
      en: [
        "My content now has a My avatars tab with character passports: photos, video, description and traits",
        "The Use as reference button fills the image or video generation form with the avatar passport",
        "Avatar passports can be edited and deleted, and your agent can see them via MCP",
      ],
    },
  },
  {
    version: "1.697",
    date: "2026-12-29",
    bullets: {
      ru: [
        "На сайте появилась ссылка «Цены» в шапке и подвале: она ведёт к подпискам и стоимости генераций",
        "Из ответа на вопрос о стоимости генерации и со страницы видео с нейросетями можно сразу перейти к ценам",
        "С главной страницы убрана устаревшая фраза о том, что оплата не открыта",
      ],
      en: [
        "The site header and footer now have a Pricing link to subscriptions and generation costs",
        "The answer about generation costs and the AI video page now link straight to pricing",
        "The outdated note that payments are not open was removed from the home page",
      ],
    },
  },
  {
    version: "1.696",
    date: "2026-12-29",
    bullets: {
      ru: [
        "На вкладке «Шаблоны» панель генерации больше не перекрывает кнопки карточек",
        "Панель генерации открывается, когда ты выбираешь шаблон для генерации, и её можно скрыть",
      ],
      en: [
        "On the Templates tab, the generation panel no longer covers card buttons",
        "The generation panel opens when you pick a template for generation, and you can hide it",
      ],
    },
  },
  {
    version: "1.695",
    date: "2026-12-28",
    bullets: {
      ru: [
        "На странице прайса в кредитах заголовок «Прайс моделей в кредитах» больше не закреплен сверху и прокручивается вместе со страницей",
        "На телефоне таблица стоимости моделей помещается по ширине экрана, и стоимость в кредитах видна полностью",
      ],
      en: [
        "On the credit pricing page, the «Model pricing in credits» heading is no longer pinned to the top and scrolls with the page",
        "On phones, the model pricing table fits the screen width and the credit cost is fully visible",
      ],
    },
  },
  {
    version: "1.694",
    date: "2026-12-28",
    bullets: {
      ru: [
        "На странице прайса в кредитах появился блок «Подписки xReels: Бесплатно, 1 690 ₽ и 4 990 ₽»",
        "Для бесплатной версии, «Базового» и «Полного доступа» расписано, что входит в каждый уровень и какие лимиты действуют",
      ],
      en: [
        "The credit pricing page now has a block with xReels subscriptions: Free, 1 690 ₽ and 4 990 ₽",
        "The Free version, Basic and Full access now list what each level includes and which limits apply",
      ],
    },
  },
  {
    version: "1.693",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Моём контенте -> Шаблоны» появилась витрина готовых видео-шаблонов по нишам: Недвижимость, Бизнес и маркетинг, Бьюти и красота, Контент",
        "На каждой карточке теперь есть живое видео-превью, формат сборки («Аватар + голос», «Сцены по фото» или «Гибрид: аватар + сцены») и подсказка, что именно нужно загрузить",
        "В шаблонах для недвижимости добавлена опция превращения квартиры без отделки в готовый интерьер по фото и планировке",
      ],
      en: [
        "My Content -> Templates now features a niche showcase of ready video templates: Real estate, Business & marketing, Beauty & care, and Content",
        "Every template card includes a live video preview, assembly format badge (Avatar + voice, Scenes from photos, or Hybrid), and a clear list of required uploads",
        "Real estate templates now include an option to transform an unfinished apartment photo and floor plan into a finished designed interior",
      ],
    },
  },
  {
    version: "1.692",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Меню выбора нейросети в «Чате» на телефоне больше не выходит за правый край экрана и помещается целиком",
      ],
      en: [
        "The neural network picker in Chat on phones no longer goes past the right edge of the screen and fits fully",
      ],
    },
  },
  {
    version: "1.691",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В режиме «Консилиум» и при выборе отдельной флагманской нейросети чат больше не показывает черновик OKI: пока идёт работа, виден статус «Консилиум собирает ответ...», затем сразу итоговый ответ",
        "Короткие запросы вроде «что делаем?» теперь тоже проходят через выбранный режим, а OKI и Консилиум учитывают твою нишу и профиль и сразу предлагают 2-3 конкретные темы с хуками",
        "«Консилиум» входит в платную подписку за 1 690 ₽ и включён по умолчанию у подписчиков",
      ],
      en: [
        "In Consilium mode and with a single flagship neural network selected, the chat no longer shows the OKI draft: while the answer is being prepared you see a status, then the final answer right away",
        "Short requests like «what shall we do?» now go through the selected mode too, and OKI and Consilium use your niche and profile to suggest 2-3 specific topics with hooks",
        "Consilium is included in the paid 1,690 ₽ subscription and is on by default for subscribers",
      ],
    },
  },
  {
    version: "1.690",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Моём контенте -> Шаблоны» появился конструктор видеошаблонов из любого референсного ролика: загрузи пример, и xReels снимет композицию, свет, склейки и стиль титров 1-в-1",
        "Создавай личные шаблоны в разделе «Мои шаблоны» и собирай ролики в двух форматах - «По фото» или «По видео»",
        "Готовые ролики по шаблонам теперь автоматически сохраняются в твою библиотеку «Мой контент»",
      ],
      en: [
        "Added a reference video template builder in My Content -> Templates: upload any reference clip to capture its framing, lighting, cut timing and captions 1-to-1",
        "Create personal templates in My Templates and generate reels in two modes - From photo or From video",
        "Finished template renders are now saved automatically into your My Content library",
      ],
    },
  },
  {
    version: "1.689",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Меню выбора нейросети в «Чате» больше не уходит за край экрана: оно открывается туда, где больше места, и прокручивается до последнего пункта",
      ],
      en: [
        "The neural network picker in Chat no longer goes past the screen edge: it opens toward the side with more room and scrolls down to the last option",
      ],
    },
  },
  {
    version: "1.688",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Моём контенте -> Шаблоны» добавили 5 новых видео-шаблонов в 1 клик: «Прогулка 3D - динамичный», «Когда…», «За рулём», «Переписка на экране» и «Комментарий как старт»",
        "Сборка роликов по шаблонам теперь поддерживает смену планов, переходы со вспышкой, звуковые акценты, вырезание пауз и мягкий фоновый бит",
      ],
      en: [
        "Added 5 new 1-click video templates in My Content -> Templates: Walk & Talk 3D Dynamic, When..., In-car situational, On-screen chat dialogue, and Comment reply opener",
        "Template rendering now supports multi-scene camera zoom, flash transitions, sound accents, silence trimming, and a subtle background beat",
      ],
    },
  },
  {
    version: "1.687",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Русская озвучка теперь звучит правильнее: перед озвучкой xReels сам расставляет ударения в словах, включая название xReels и OKI",
        "Субтитры, тексты и сообщения в чате остаются чистыми - знаки ударений в них не появляются",
      ],
      en: [
        "Russian voiceovers now sound more natural: xReels places word stresses automatically before voicing, including the names xReels and OKI",
        "Subtitles, texts and chat messages stay clean - stress marks never appear in them",
      ],
    },
  },
  {
    version: "1.685",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Русская озвучка теперь звучит правильнее: перед озвучкой xReels сам расставляет ударения в словах, включая название xReels и OKI",
        "Субтитры, тексты и сообщения в чате остаются чистыми - знаки ударений в них не появляются",
      ],
      en: [
        "Russian voiceovers now sound more natural: xReels places word stresses automatically before voicing, including the names xReels and OKI",
        "Subtitles, texts and chat messages stay clean - stress marks never appear in them",
      ],
    },
  },
  {
    version: "1.684",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Ленте трендов» убрали строку быстрого выбора ниши под списком «Ниша» - ниша выбирается в самом списке",
        "Ниша сетевого бизнеса в списке теперь называется «Сетевой бизнес (МЛМ)»",
      ],
      en: [
        "Removed the quick niche pick row under the Niche list in the trend feed - pick a niche in the list itself",
        "The network business niche in the list is now called MLM & Network Business",
      ],
    },
  },
  {
    version: "1.683",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Ленте трендов» фильтры стали понятнее: у каждого своя подпись - «Площадка», «Ниша», «Язык», «Период» и «Сортировка»",
        "Недвижимость и MLM и сетевой бизнес теперь в быстром выборе ниши, добавлены период «90 дней» и сортировка «По вовлечённости»",
        "Активные фильтры видны отдельными метками, их можно снять по одной или сбросить все, а если роликов не нашлось, есть кнопка «Сбросить фильтры»",
      ],
      en: [
        "Trend feed filters are clearer: each one has its own label - Platform, Niche, Language, Period and Sort",
        "Real Estate and MLM & Network Business are now quick niche picks, plus a 90 days period and sorting by engagement",
        "Active filters show as separate tags you can remove one by one or reset all, and an empty result offers a Reset filters button",
      ],
    },
  },
  {
    version: "1.682",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В генерации картинок появилась новая модель Muse Image 2.0: изображения до 2K, можно приложить до 10 референсов, чтобы сохранить узнаваемые лица, товары и стиль",
      ],
      en: [
        "Image generation has a new model, Muse Image 2.0: images up to 2K, and you can attach up to 10 references to keep faces, products and style recognizable",
      ],
    },
  },
  {
    version: "1.681",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В «Ленте трендов» появились 14 ниш и фильтры по языку (Все / Русский / Английский), периоду и сортировке, а в «Ещё фильтры» - размер автора, длительность и минимальный взлёт",
        "Нажми на карточку ролика, чтобы открыть разбор: обложка, подпись, взлёт, просмотры, вовлечённость, язык и ниша, ссылка на оригинал и кнопка «Разобрать и повторить в OKI»",
        "Во вкладке «Отслеживаемые аккаунты» больше не нужно выбирать нишу: просто вставь ник или ссылку и добавь аккаунт",
      ],
      en: [
        "The Trend feed now has 14 niches and filters for language (All / Russian / English), period and sorting, plus author size, duration and minimum outlier under More filters",
        "Tap a video card to open its breakdown: cover, caption, outlier, views, engagement, language and niche, a link to the original and the Break down and repeat in OKI button",
        "The Tracked accounts tab no longer asks for a niche: just paste a handle or link and add the account",
      ],
    },
  },
  {
    version: "1.680",
    date: "2026-12-28",
    bullets: {
      ru: [
        "В разделе «В тренде» первой открывается «Лента трендов» с общими залётными роликами в вертикальных карточках как у рилсов",
        "Добавили фильтр по нишам: выбирай нишу и смотри тренды именно в ней, плюс фильтр по платформе и сортировку",
        "Личные отслеживаемые аккаунты теперь в отдельной вкладке, а готовые форматы - во вкладке «Повтори тренд»",
      ],
      en: [
        "The Trending section now opens on the Trend feed with shared breakout videos in vertical reel-style cards",
        "Added a niche filter: pick a niche to see trends in it, plus platform filter and sorting",
        "Your tracked accounts now live in a separate tab, and ready-made formats are in the Repeat a trend tab",
      ],
    },
  },
  {
    version: "1.679",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Открыли раздел «В тренде» с готовыми форматами «Повтори тренд» - выбери шаблон, и OKI сразу адаптирует его под твою нишу",
        "Добавили вкладку «Отслеживаемые аккаунты» для Instagram и TikTok: следи за авторами и разбирай залётные ролики по Outlier и скорости набора прямо в OKI",
      ],
      en: [
        "Launched the Trending section with ready-to-use Repeat a trend formats - pick a template and adapt it for your niche in OKI",
        "Added Tracked accounts for Instagram and TikTok to follow creators and break down breakout videos by Outlier and velocity in OKI",
      ],
    },
  },
  {
    version: "1.678",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Обновили условия партнёрской программы: 15% с первой оплаты подписки друга и с каждого её продления",
        "В разделе «Пригласи друга» условия теперь описывают начисления с продлений, а партнёры с индивидуальной ставкой видят свою ставку",
      ],
      en: [
        "Updated the partner program terms: 15% of your friend's first subscription payment and of every renewal",
        "The Invite a friend section now describes rewards for renewals, and partners with an individual rate see their own rate",
      ],
    },
  },
  {
    version: "1.677",
    date: "2026-12-28",
    bullets: {
      ru: [
        "Добавили отдельную страницу с актуальным прайсом генераций в кредитах на текущий день",
        "Ссылку на актуальный прайс теперь можно открыть прямо из раздела «Поддержка» в меню профиля",
        "Цены обновляются ежедневно и всегда совпадают с фактическим списанием кредитов в кабинете",
      ],
      en: [
        "Added a dedicated page with up-to-date daily generation prices in credits",
        "You can now open the current price list directly from the Support menu in your profile",
        "Prices refresh daily and always match actual credit charges in your dashboard",
      ],
    },
  },
  {
    version: "1.676",
    date: "2026-12-27",
    bullets: {
      ru: [
        "Оплата подписки и пакетов кредитов теперь надёжно привязывается к аккаунту регистрации, даже если в форме оплаты указать другую почту",
        "Устранили сбой автоматической активации подписки после оплаты, когда платёжный чек приходит без поля срока окончания, и гарантировали начисление 20% за приглашённых друзей",
      ],
      en: [
        "Subscription and credit pack payments now stay bound to your registered account even if a different email is entered at checkout",
        "Fixed automatic subscription activation when a payment receipt omits subscription expiration details, ensuring instant access and 20% rewards for inviting friends",
      ],
    },
  },
  {
    version: "1.675",
    date: "2026-12-27",
    bullets: {
      ru: [
        "При ручной и отложенной публикации ролик теперь уходит строго в выбранные аккаунты без сброса галочек и без подстановки других аккаунтов",
        "Добавили серверную сверку получателей перед отправкой и блок «Куда уйдёт публикация» с точными @username и ID аккаунтов",
        "В MCP get_calendar теперь видны точные получатели: аккаунт, платформа, режим, статус, ссылка на пост и ID задания",
      ],
      en: [
        "Manual and scheduled publishing now sends strictly to explicitly selected accounts with no checkbox reset or fallback to other accounts",
        "Added server-side target verification before sending and a Publish targets preview with exact @username and account IDs",
        "MCP get_calendar now returns exact recipients: account, platform, mode, status, post URL and task ID",
      ],
    },
  },
  {
    version: "1.674",
    date: "2026-12-27",
    bullets: {
      ru: [
        "Для длинных роликов Happy One (от 25 сек) увеличен порог ожидания до 60 минут с гарантированным закрытием по таймауту и возвратом кредитов",
        "В «Истории генераций» при таймауте и возврате теперь сразу видна причина и сумма возвращённых кредитов",
        "Добавлена защита от повторного запуска того же промпта, пока предыдущая генерация ещё в работе",
      ],
      en: [
        "Long Happy One videos (25+ sec) now wait up to 60 minutes with guaranteed timeout close and credit refund",
        "Generation history now clearly shows timeout and the exact refunded credit amount",
        "Added duplicate protection so the same prompt cannot be started twice while still in progress",
      ],
    },
  },
  {
    version: "1.673",
    date: "2026-12-27",
    bullets: {
      ru: [
        "У запланированного загруженного MP4 в «Медиаплане» появилась кнопка «Убрать из плана»",
        "Отложенная публикация отменяется, а сам файл остаётся в «Моём контенте»",
        "Через MCP ролик можно снять с плана инструментами unschedule_reel и cancel_reel",
      ],
      en: [
        "A scheduled uploaded MP4 in the Media plan now has a Remove from plan button",
        "The scheduled publication is cancelled and the file stays in My content",
        "Via MCP a video can be removed from the plan with unschedule_reel and cancel_reel",
      ],
    },
  },
  {
    version: "1.672",
    date: "2026-12-27",
    bullets: {
      ru: [
        "Фото, включая 4К, теперь открываются в сетке «Моего контента» и медиаплане через облегчённые превью с кешированием, а полный оригинал грузится при просмотре и скачивании",
        "Убрали лишнюю полную предзагрузку видео в примерах подложек и добавили ленивую загрузку превью",
        "Ускорили открытие кабинета: сократили лишние запросы к базе данных и добавили индекс для истории сборок",
      ],
      en: [
        "Photos, including 4K, now load via cached lightweight previews in My Content and Mediaplan grids while keeping full originals on open and download",
        "Removed eager full video preloading in backing examples and enabled lazy preview loading",
        "Sped up cabinet loading by cutting redundant database queries and adding a history index for reel collections",
      ],
    },
  },
  {
    version: "1.671",
    date: "2026-12-27",
    bullets: {
      ru: [
        "Ролики на разных аккаунтах теперь можно планировать на одно и то же время",
        "На одном аккаунте одно время по-прежнему занимает только один ролик",
      ],
      en: [
        "Videos for different accounts can now be scheduled at the same time",
        "On one account, one time is still used by only one video",
      ],
    },
  },
  {
    version: "1.670",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Видео теперь сохраняются и публикуются без скрытых служебных метаданных исходного файла",
        "Очистка срабатывает автоматически при сохранении AI-видео, загрузке готового MP4 и перед публикацией ролика",
        "Картинка и звук ролика, включая оригинальный звук, остаются без изменений",
      ],
      en: [
        "Videos are now saved and published without hidden technical metadata from the source file",
        "Cleanup runs automatically when an AI video is saved, a ready MP4 is uploaded and before a reel is published",
        "The picture and sound of the reel, including the original sound, stay unchanged",
      ],
    },
  },
  {
    version: "1.669",
    date: "2026-12-26",
    bullets: {
      ru: [
        "AI-ролики из «Моего контента» снова видны в медиаплане через MCP get_calendar: с id, датой, статусом, режимом, звуком и описанием",
        "В карточке AI-ролика в медиаплане можно посмотреть и изменить описание, дата, режим и звук при этом не меняются",
        "Через MCP schedule_reel можно обновить описание AI-ролика, передав только описание",
      ],
      en: [
        "AI videos from My content are back in the media plan via MCP get_calendar, with id, date, status, mode, sound and caption",
        "The AI video card in the media plan shows and edits the caption without changing the date, mode or sound",
        "MCP schedule_reel can update an AI video caption by sending only the caption",
      ],
    },
  },
  {
    version: "1.668",
    date: "2026-12-26",
    bullets: {
      ru: [
        "У загруженного MP4 в медиаплане появилась кнопка «Опубликовать», а при загрузке - переключатель «Сохранить оригинальный звук»: ролик выходит со своей звуковой дорожкой, без трендовой музыки",
        "В карточке ролика в медиаплане можно изменить дату и любое время публикации, в том числе поставить дополнительный ролик в день, где три слота уже заняты",
        "Через MCP можно перенести уже запланированный ролик на новую дату и время, описание, звук и режим пробного ролика сохраняются",
      ],
      en: [
        "An uploaded MP4 in the media plan now has a Publish button, and upload has a Keep original sound switch: the video goes out with its own audio, without trending music",
        "A video card in the media plan lets you change the publication date and any time, including adding an extra video on a day where all three slots are taken",
        "MCP can move an already scheduled video to a new date and time, keeping its caption, sound and trial mode",
      ],
    },
  },
  {
    version: "1.667",
    date: "2026-12-26",
    bullets: {
      ru: [
        "В «Подложках» на шаге выбора типа текста снова можно выбрать «Простой» или «Сценарный»",
        "Для «Простого» доступны подачи «По твоей нише», «Анекдот» и «Простая мысль», а свою тему можно написать в поле темы",
      ],
      en: [
        "In Backings, the text type step lets you choose Simple or Scenario again",
        "For Simple you can pick Your niche, Joke or Simple thought, and write your own topic in the topic field",
      ],
    },
  },
  {
    version: "1.666",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Тумблер «Публиковать сам» в окне «Автопилот» больше не остаётся неактивным после сборки роликов и виден при включённом автопилоте",
        "При загрузке своего MP4 в медиаплан можно выбрать, как выложить ролик в Instagram: «Пробный» или «В ленту»",
        "Через MCP-подключение можно поставить готовый ролик в медиаплан и выбрать для него пробный режим или основную ленту",
      ],
      en: [
        "The Publish automatically toggle in the Autopilot window no longer stays inactive after reels are assembled and is shown while autopilot is on",
        "When you upload your own MP4 to the media plan, you can choose how to post it on Instagram: Trial or Feed",
        "Via the MCP connection you can put a ready reel into the media plan and choose trial mode or the main feed for it",
      ],
    },
  },
  {
    version: "1.665",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Слайдер шаблонов в «Новом чате» и витрины шаблонов в «Моём контенте» теперь прокручиваются плавно, без тормозов",
      ],
      en: [
        "The template slider in New chat and the template showcases in My content now scroll smoothly, without lag",
      ],
    },
  },
  {
    version: "1.664",
    date: "2026-12-26",
    bullets: {
      ru: [
        "При открытии сайта ты сразу попадаешь в «Новый чат» - прошлые диалоги остаются в «Мои чаты»",
      ],
      en: [
        "When you open the site, you land straight in New chat - past conversations stay in My chats",
      ],
    },
  },
  {
    version: "1.663",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Шаблоны в «Моём контенте» и в «Новом чате» теперь чередуются: при каждом заходе сверху показываются разные видеошаблоны, фотошаблоны и шаблоны каруселей",
      ],
      en: [
        "Templates in My content and New chat now rotate: every visit shows different video, photo and carousel templates at the top",
      ],
    },
  },
  {
    version: "1.662",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Починили запуск видео- и фотошаблонов в «Новом чате» OKI - выбор шаблона сразу ведёт работу по его сцене без перехвата общим онбордингом",
        "Подсказки в запросе шаблона адаптированы для чата: просим прикрепить фото через «+» прямо здесь вместо слотов панели «Мой контент»",
      ],
      en: [
        "Fixed launching video and photo templates in OKI New chat - picking a template now continues straight in its scene without triggering generic onboarding",
        "Template prompts in chat now ask to attach photos via «+» right in the chat instead of showing My content panel slot instructions",
      ],
    },
  },
  {
    version: "1.661",
    date: "2026-12-26",
    bullets: {
      ru: [
        "Добавлены ещё 8 шаблонов каруселей 4:5 (всего 17): Ретро-окно, Вырезной коллаж, Кибер-HUD, Комикс, Доска расследований, Билет и штампы, Переписка и Карточка героя",
        "Каждый шаблон автоматически перестраивает твою карусель целиком: обложку, чередующиеся внутренние слайды, списки, блоки До/После и финал с кодовым словом",
        "Все 17 шаблонов доступны в «Новом чате», редакторе каруселей, «Моём контенте» и при автопубликации через «Медиаплан»",
      ],
      en: [
        "8 more 4:5 carousel templates (17 total): Retro window, Cutout collage, Cyber HUD, Comic book, Investigation board, Boarding pass, Messenger chat and Hero card",
        "Every template adapts your entire carousel automatically: cover, alternating inner slides, checklists, Before/After layouts and a bold keyword finale",
        "All 17 templates work in New chat, the carousel editor, My content, and scheduled Mediaplan publishing",
      ],
    },
  },
  {
    version: "1.660",
    date: "2026-12-26",
    bullets: {
      ru: [
        "В разделе «Шаблоны» появился блок «Трендовые фотошаблоны» - 19 готовых фото-сцен по 5 категориям, плюс 13 стилевых пресетов и 7 световых мудбордов",
        "В видеошаблоны добавлено 16 про-промптов и таймкод-раскадровок: техника референс-листа, говорящий маскот со звуком, перенос движения и вирусные хуки",
        "При клике на любой фото- или видеошаблон автоматически подставляются модель, формат, промпт и подсветка нужных слотов загрузки",
      ],
      en: [
        "Added Trending photo templates in Templates - 19 curated photo templates across 5 categories, plus 13 style presets and 7 lighting moodboards",
        "Added 16 pro video prompts and timecode storyboards: reference-sheet battle, talking mascot with sound, motion transfer, and viral hooks",
        "Clicking any photo or video template automatically sets the model, aspect ratio, prompt, and highlights the required upload slots",
      ],
    },
  },
  {
    version: "1.659",
    date: "2026-12-26",
    bullets: {
      ru: [
        "В шаблоны каруселей 4:5 добавлен бесшовный стиль «Сквозная нить» - тёплый студийный фон, шрифт Onest и непрерывная бордовая лента через стыки всех слайдов",
        "Шаблон автоматически подсвечивает формулу противопоставления «X, а не Y», подстраивается под твои фото и завершается бантом над карточкой с кодовым словом OKI",
      ],
      en: [
        "Added the Crimson Thread seamless 4:5 carousel template - warm studio backdrop, Onest typography, and a continuous crimson rope joining across slide seams",
        "Automatically highlights 'X, not Y' contrast headlines, adapts to your photos, and finishes with a sculpted crimson bow over the OKI keyword CTA card",
      ],
    },
  },
  {
    version: "1.658",
    date: "2026-12-26",
    bullets: {
      ru: [
        "В разделе «Шаблоны» появилось 20 трендовых видеошаблонов 9:16 по 5 категориям: кино и VFX, вирусные хуки, персонаж, продукт и переходы",
        "При клике на шаблон автоматически выбирается нужная модель генерации и подставляется промпт - остаётся загрузить своё фото и запустить ролик",
        "Для «Перехода через волну» сразу открываются слоты первого и последнего кадра, а для «Рэп-клипа» - фото и опциональный голос со встроенным звуком",
      ],
      en: [
        "Added 20 trending 9:16 video templates across 5 categories in Templates: Cinema & VFX, Viral hooks, Character, Product & ads, and Transitions",
        "Clicking a template automatically picks the right video model and fills the prompt - just upload your photo and generate",
        "Splash Transition highlights both first and last frame slots, and Rap Clip supports photo plus optional voice audio with built-in sound",
      ],
    },
  },
  {
    version: "1.657",
    date: "2026-12-26",
    bullets: {
      ru: [
        "8 новых шаблонов каруселей 4:5: Журнальный разворот, Тёмное кино, Заметка в телефоне, Газетная вырезка, Швейцарский плакат, Бесшовная лента, Скрапбук и Карточки-схемы",
        "При нажатии на шаблон вся карусель подстраивается автоматически: обложка, чередование внутренних слайдов с акцентами и списками и финал с крупным кодовым словом",
        "Все 8 шаблонов доступны в «Новом чате», в редакторе каруселей и при открытии готовой карусели в «Моём контенте»",
      ],
      en: [
        "8 new 4:5 carousel templates: Editorial spread, Dark cinema, Phone note, Newspaper clipping, Swiss poster, Seamless ribbon, Scrapbook and Bento cards",
        "Clicking any template adapts the entire carousel automatically: cover, alternating inner slide layouts with accents and checklists, and a bold keyword finale",
        "All 8 templates are available in New chat, in the carousel editor, and when opening a saved carousel in My content",
      ],
    },
  },
  {
    version: "1.656",
    date: "2026-12-26",
    bullets: {
      ru: [
        "MCP-команда «Мой контент» отдаёт все твои видео, изображения и карусели, со счётчиками, фильтром по типу и страницами",
        "При включённых «Действиях» через MCP доступен полный список команд, включая генерацию картинок и видео и постановку карусели в медиаплан",
        "Ответы MCP-сервера больше не кэшируются, поэтому подключённый ассистент видит актуальный список команд",
      ],
      en: [
        "The MCP My content command returns all your videos, images and carousels, with counts, a type filter and pages",
        "With Actions turned on, MCP exposes the full list of commands, including image and video generation and scheduling a carousel",
        "MCP server responses are no longer cached, so a connected assistant sees the current list of commands",
      ],
    },
  },
  {
    version: "1.655",
    date: "2026-12-26",
    bullets: {
      ru: [
        "На телефоне в «Медиаплане» одно расписание с переключателем «По дням | Списком» вместо двух похожих лент подряд",
        "Компактные карточки на телефоне: превью, время, площадки и пара строк текста, а свободные слоты дня - пунктирной карточкой «Поставить ролик»",
        "В шапке «Медиаплана» на телефоне появилась кнопка «+ Добавить», сводка показывает «В плане» и «Вышло» рядом",
      ],
      en: [
        "On phones, the Media plan now has one schedule with a By day | List switch instead of two similar feeds in a row",
        "Compact cards on phones: preview, time, platforms and a couple of lines of text, plus free slots of the day as a dashed Add a reel card",
        "The Media plan header on phones now has a + Add button, and the summary shows Planned and Published side by side",
      ],
    },
  },
  {
    version: "1.654",
    date: "2026-12-26",
    bullets: {
      ru: [
        "В «Медиаплане» карусель показывает настоящие слайды: листай их стрелками или свайпом прямо в карточке, а по нажатию открой все слайды по порядку",
        "На телефоне кнопка меню больше не закрывает сводку «В плане» в «Медиаплане»",
      ],
      en: [
        "In the Media plan, a carousel shows its real slides: flip through them with arrows or a swipe right in the card, or tap to open all slides in order",
        "On phones, the menu button no longer covers the Planned summary in the Media plan",
      ],
    },
  },
  {
    version: "1.653",
    date: "2026-12-25",
    bullets: {
      ru: [
        "В настройках аккаунта появился блок «Уведомления»: выбери, куда присылать - браузерные пуши, Telegram или почта",
        "Можно отдельно включить или выключить уведомления о готовности видео и генераций, о регистрации друга по твоей ссылке и об оплате приглашённого друга с начислением вознаграждения",
      ],
      en: [
        "Account settings now have a Notifications block: choose where to get them - browser push, Telegram or email",
        "You can separately turn on or off notifications about ready videos and generations, friends who sign up with your link and payments by invited friends with rewards",
      ],
    },
  },
  {
    version: "1.652",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Фоны от нейросети для карусели стоят 4 кредита за каждый слайд, дизайнерская карусель без ИИ-фонов за фоны не списывает",
        "Цена видео с видео-референсами учитывает длительность приложенных видео и показывается на кнопке до запуска",
        "Если фон или видео не получилось создать, кредиты за него возвращаются",
      ],
      en: [
        "AI backgrounds for a carousel cost 4 credits per slide, a designer carousel without AI backgrounds is not charged for backgrounds",
        "The price of a video with video references includes the length of the attached videos and is shown on the button before launch",
        "If a background or a video could not be created, the credits for it are returned",
      ],
    },
  },
  {
    version: "1.651",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Карусели собираются по новой структуре: сильный хук на первом слайде, самостоятельный акцентный второй слайд и конкретный призыв на последнем",
        "Слайды чередуют текст, крупную цифру, чек-лист и сравнение до/после, по умолчанию 10 слайдов, можно выбрать до 12",
        "OKI при разборе аудитории опирается только на твои данные, помечает гипотезы и делит аудиторию на сегменты",
      ],
      en: [
        "Carousels now follow a new structure: a strong hook on the first slide, a standalone accent second slide and a concrete call to action on the last one",
        "Slides alternate text, a big number, a checklist and a before/after comparison, 10 slides by default and up to 12",
        "When unpacking your audience, OKI relies only on your data, marks hypotheses and splits the audience into segments",
      ],
    },
  },
  {
    version: "1.650",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Когда видео или сборка роликов готовы, приходит уведомление «Видео готово - от OKI», нажатие открывает «Мой контент»",
        "Если подключён Telegram, такое же сообщение приходит в бот xReels",
        "Уведомления в браузере включаются в настройках аккаунта: «Уведомления о готовности видео»",
      ],
      en: [
        "When a video or reel build is ready, you get a “Video is ready - from OKI” notification; tapping it opens My content",
        "If Telegram is connected, the same message arrives in the xReels bot",
        "Browser notifications can be turned on in account settings: “Video ready notifications”",
      ],
    },
  },
  {
    version: "1.649",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Обновлена стоимость генерации видео и картинок в кредитах.",
        "Цена на кнопке генерации сразу учитывает модель, разрешение, длительность и количество.",
        "Обложка ролика и экспертное видео с аватаром теперь списывают кредиты за генерацию, при сбое кредиты возвращаются.",
      ],
      en: [
        "Updated credit cost of video and image generation.",
        "The price on the generation button reflects the model, resolution, duration and count.",
        "Reel covers and expert avatar videos now charge credits for generation, and credits are returned if it fails.",
      ],
    },
  },
  {
    version: "1.648",
    date: "2026-12-25",
    bullets: {
      ru: [
        "При подключении ассистента и при создании нового ключа действия и права записи теперь включены сразу",
        "В окне создания ключа, на экране подключения и в карточке ключа есть подсказка: подключение идёт с полными правами, отдельные действия можно отключить в настройках ключа",
      ],
      en: [
        "When you connect an assistant or create a new key, actions and write access are now on right away",
        "The key creation window, the connection screen and the key card now note that the connection gets full access and individual actions can be turned off in the key settings",
      ],
    },
  },
  {
    version: "1.647",
    date: "2026-12-25",
    bullets: {
      ru: [
        "В меню профиля сразу под «Оплатой» появилась «История генераций»: сводка списаний за месяц и список всех операций.",
        "Неудавшиеся генерации отмечены «Не удалось (не списано)», кредиты за них не показаны как списанные.",
        "В историю можно перейти и из баланса кредитов.",
      ],
      en: [
        "Generation history is now in the profile menu right under Billing: a monthly summary and a list of all operations.",
        "Failed generations are marked «Failed (not charged)» and do not count as spent credits.",
        "You can also open the history from your credit balance.",
      ],
    },
  },
  {
    version: "1.646",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Исправлена загрузка референсов с компьютера при создании изображений: картинки с русскими названиями файлов теперь загружаются во всех инструментах - в «Моём контенте», каруселях, раскадровке и чате OKI",
      ],
      en: [
        "Fixed uploading references from a computer when creating images: pictures with non-Latin file names now upload in every tool - My content, carousels, storyboard and OKI chat",
      ],
    },
  },
  {
    version: "1.645",
    date: "2026-12-25",
    bullets: {
      ru: [
        "В «Разборе аккаунта» можно переключаться между подключёнными профилями Instagram - разбор идёт по выбранному профилю",
        "В «Разборе аккаунта» появилась кнопка «Отключить» с подтверждением: после отключения открывается оставшийся профиль",
        "При загрузке готового ролика в медиаплан можно выбрать любой подключённый аккаунт Instagram и TikTok",
      ],
      en: [
        "Account analysis now lets you switch between connected Instagram profiles - the analysis runs for the selected profile",
        "Account analysis has a Disconnect button with confirmation: after disconnecting, the remaining profile opens",
        "When uploading a finished video to the media plan, you can choose any connected Instagram and TikTok account",
      ],
    },
  },
  {
    version: "1.644",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Исправлено зацикливание OKI при первой настройке кабинета у новых пользователей: OKI больше не повторяет приветствие по кругу, а шаг за шагом доводит настройку до конца прямо в чате",
        "Память, ниша и расписание автопилота в стартовом гайде OKI теперь сохраняются сразу и без сбоев, а пропуск или проверка шага ведут к следующему этапу без возврата в начало",
      ],
      en: [
        "Fixed an OKI onboarding loop for new users: OKI no longer repeats the intro message and now completes cabinet and automation setup step by step right inside chat",
        "Memory, niche, and autopilot schedule in OKI start guide now save reliably, and skipping or refreshing a step moves forward without resetting to step 1",
      ],
    },
  },
  {
    version: "1.643",
    date: "2026-12-25",
    bullets: {
      ru: [
        "Из своего ассистента можно генерировать картинки и видео, включая Happy One: выбери вариант генерации, формат и длительность, кредиты списываются как в «Моём контенте», а статус проверяется отдельно",
        "Из своего ассистента можно поставить готовую карусель в медиаплан на нужный Instagram-аккаунт, дату, время и с описанием",
        "Инструкция подключения ассистента стала пошаговой: создай новый плагин, вставь адрес https://xreels.one/mcp и нажми «Подключиться», ключ не нужен",
      ],
      en: [
        "Generate images and videos, including Happy One, from your assistant: pick a generation option, format and duration, credits are charged as in My content, and status is checked separately",
        "Put a finished carousel into the media plan from your assistant for the Instagram account, date, time and caption you choose",
        "The assistant connection guide is now step by step: create a new plugin, paste https://xreels.one/mcp and click Connect, no key needed",
      ],
    },
  },
  {
    version: "1.642",
    date: "2026-12-25",
    bullets: {
      ru: [
        "В медиаплан можно загрузить готовый MP4, добавить описание и выбрать день, время и соцсети. Звук и видео сохраняются.",
      ],
      en: [
        "Upload a finished MP4 in the media plan, add a caption and choose a slot and social networks. Original audio and video are preserved.",
      ],
    },
  },
  {
    version: "1.641",
    date: "2026-12-24",
    bullets: {
      ru: ["Модуль автопостинга: понятные подписи без лишних названий"],
      en: ["Autoposting module: clearer labels without unnecessary names"],
    },
  },
  {
    version: "1.640",
    date: "2026-12-24",
    bullets: {
      ru: [
        "В «Модулях» на карточках и экранах модулей озвучки и аватара теперь виден остаток баланса, чтобы не заходить на сайты самих сервисов",
        "На экране модуля осталась одна кнопка «← Модули», а общая «Назад» над разделами убрана - она оставалась после выхода из модуля и уводила обратно в него",
        "У всех трёх модулей одинаковая плашка статуса, а модуль публикаций теперь называется «Автопостинг»",
      ],
      en: [
        "In Modules, the voice and avatar module cards and screens now show the remaining balance, so you do not need to visit the services' own sites",
        "A module screen now has a single back to Modules button, and the shared Back above sections is removed - it stayed after leaving a module and led back into it",
        "All three modules now share the same status pill, and the publishing module is now called Autoposting",
      ],
    },
  },
  {
    version: "1.639",
    date: "2026-12-24",
    bullets: {
      ru: [
        "В телесуфлёре снова хорошо виден крестик закрытия - он лежит поверх окна с текстом на тёмной подложке",
      ],
      en: [
        "The teleprompter close button is clearly visible again - it sits on top of the text window on a dark background",
      ],
    },
  },
  {
    version: "1.638",
    date: "2026-12-24",
    bullets: {
      ru: [
        "В телесуфлёре текст теперь начинается у самого верха экрана, прямо под фронтальной камерой - взгляд при чтении направлен почти в объектив",
        "Выбор формата, «Черновики» и остальные кнопки переехали под текст и остаются под рукой",
      ],
      en: [
        "In the teleprompter, the text now starts at the very top of the screen, right under the front camera - your eyes stay close to the lens while reading",
        "The format switch, Drafts and other controls moved below the text and stay within reach",
      ],
    },
  },
  {
    version: "1.637",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Если видео не получилось, появилась кнопка «Сгенерировать заново» - тот же промпт, референсы и настройки в один клик",
        "Кнопка есть и в окне создания видео, и на карточке с ошибкой в «Моём контенте»",
      ],
      en: [
        "If a video fails, a new «Generate again» button restarts it with the same prompt, references and settings in one click",
        "The button is available in the video creation screen and on the failed card in My content",
      ],
    },
  },
  {
    version: "1.636",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Телесуфлёр в «Яппинге» теперь снимает и показывает естественный угол обзора камеры без лишнего приближения",
        "Исправили замирание картинки в середине записи - видео идёт плавно и синхронно со звуком до самого конца дубля",
      ],
      en: [
        "The Yapping teleprompter now previews and records with the camera's natural field of view instead of zooming in",
        "Fixed mid-recording video freezes so video stays smooth and synced with audio through the entire take",
      ],
    },
  },
  {
    version: "1.635",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Полный автопилот с ежедневной автовыкладкой теперь доступен и по подписке «Базовый» за 1 690 ₽",
        "На «Базовом» автопилот собирает до 3 роликов с подложкой в день, на «Полном доступе» - до 10",
      ],
      en: [
        "Full autopilot with daily auto-publishing is now available on the Basic subscription (1,690 ₽)",
        "Basic builds up to 3 backing reels per day on autopilot, Full access up to 10",
      ],
    },
  },
  {
    version: "1.634",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Подложки переведены на единый сценарный формат на основе глубокого анализа профиля: шаблонные тексты убраны, а загруженные видео автоматически выходят по расписанию каждый день",
        "В «Мой контент» - «Подложки» заработала массовая загрузка до 100 видео сразу с телефона и с компьютера с очередью, прогрессом и повтором ошибок, плюс напоминания в чате OKI и Telegram, когда запас подложек заканчивается",
        "В «Яппинге» появилась цель дня на 3 ролика подряд с автопубликацией по расписанию, генерация сразу 30 сценариев на день и непрерывная запись по телесуфлёру одним дублем",
      ],
      en: [
        "Backing videos now use a unified scenario format built on deep profile analysis: text templates are removed, and uploaded videos auto-publish daily on your schedule",
        "My Content - Backings now supports bulk upload of up to 100 videos at once from phone or desktop with a queue, progress bar, and error retry, plus low-queue reminders in OKI chat and Telegram",
        "Yapping now includes a 3-reels-in-a-row daily auto-publish flow, generation of 30 scripts at once per day, and continuous one-take teleprompter recording",
      ],
    },
  },
  {
    version: "1.633",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Длинные ответы OKI (включая карусели на 10 слайдов) больше не обрываются на 4 000 символах - приходят и сохраняются целиком вместе с финальным призывом к действию",
        "В «Видео с подложкой» режим «Анекдот» теперь стабильно выдаёт смешные и самоироничные тексты даже на серьёзные темы - без грусти и драмы",
        "Если ты уже загрузил видео в чат с подложкой и просишь переделать текст или мем, OKI держит контекст ролика и сразу предлагает поставить выбранный вариант на твою подложку",
      ],
      en: [
        "Long OKI answers (including 10-slide carousels) are no longer cut off at 4,000 characters - they arrive and save in full with the final call to action",
        "In Overlay Video, Joke mode now consistently produces funny, self-ironic lines even on serious topics - no sadness or drama",
        "When you already uploaded a video in the overlay chat and ask to redo a text or meme, OKI keeps your video context and offers to put the chosen option right onto your backing video",
      ],
    },
  },
  {
    version: "1.632",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В чате OKI появилась «Раскадровка»: напиши сценарий фильма, сюжета или рекламы, выбери 12, 16, 20 или 30 кадров - и получи всю историю сеткой прямо в диалоге",
        "У каждого кадра можно поправить промт и перегенерировать только его, а потом отметить нужные кадры галочками и собрать видео в Happy One или другой видеомодели",
        "Все готовые кадры сохраняются в «Мой контент» - «Картинки», а итоговое видео - в «Видео»",
      ],
      en: [
        "OKI chat now has Storyboards: share a film, story, or ad script, pick 12, 16, 20, or 30 frames, and get the full visual grid right in the chat",
        "Edit and regenerate any individual frame's prompt, check the frames you want, and generate a video with Happy One or another video model",
        "All generated frames are saved to My Content - Images, and the final video to Videos",
      ],
    },
  },
  {
    version: "1.631",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Мультиреференсы в генерации видео теперь работают по реальным лимитам каждой модели: HappyWan и HappyWan Prime принимают до 50 фото, 10 видео и 10 аудио; Seedance 2.5 и 2.6 - до 30 фото, 10 видео и 10 аудио; Seedance 2.0 - до 9 фото, 3 видео и 3 аудио; Muse Video 2.0 - до 20 фото, 5 видео и 5 аудио",
        "Для референсов фото, видео и аудио доступна пакетная загрузка и изменение порядка кадров стрелками или перетаскиванием - порядок уходит в генерацию ровно как на экране",
        "На кнопках референсов теперь сразу виден лимит файлов выбранной модели, а слот раскадровки вынесен первым",
      ],
      en: [
        "Video generation multi-references now match each model’s real limits: HappyWan and HappyWan Prime accept up to 50 images, 10 videos, and 10 audio files; Seedance 2.5 and 2.6 accept up to 30 images, 10 videos, and 10 audio files; Seedance 2.0 accepts up to 9 images, 3 videos, and 3 audio files; Muse Video 2.0 accepts up to 20 images, 5 videos, and 5 audio files",
        "Image, video, and audio reference slots all support multiple uploads and reordering via arrows or drag-and-drop, preserving exact frame order",
        "Reference slot buttons now display the selected model’s file limit right away, with storyboard image references shown first",
      ],
    },
  },
  {
    version: "1.630",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Карусель теперь можно создать прямо в чате OKI под готовым сценарием - без копирования текста и переходов в другие разделы",
        "Сценарий подставляется в форму сам, по умолчанию выбран формат «Пост (4:5)», можно выбрать инструмент, стиль, загрузить своё фото и прикрепить референс или шаблон из «Моего контента»",
        "Готовая карусель сразу открывается в чате и сохраняется в «Мой контент» - раздел «Карусели»",
      ],
      en: [
        "You can now create a carousel right inside OKI chat under any slide script - no copying text or switching sections",
        "The script fills in automatically with Post (4:5) selected by default, plus tool, style, your own photo upload, and reference or template picker from My Content",
        "The finished carousel appears directly in chat and saves to My Content - Carousels",
      ],
    },
  },
  {
    version: "1.629",
    date: "2026-12-23",
    bullets: {
      ru: [
        "«Назад» внутри раздела возвращает на предыдущий экран - например, на прошлый день в «Медиаплане» или прошлый шаг в «Модулях»",
      ],
      en: [
        "Back inside a section now returns to the previous screen - for example, the previous day in Media plan or the previous step in Modules",
      ],
    },
  },
  {
    version: "1.628",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В разделах кабинета появилась кнопка «Назад» - она возвращает на предыдущий экран",
        "Если раздел открыт из чата OKI, «Назад» вернёт тебя в тот же чат",
      ],
      en: [
        "Cabinet sections now have a Back button that returns you to the previous screen",
        "If you opened a section from the OKI chat, Back takes you to the same chat",
      ],
    },
  },
  {
    version: "1.627",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В телесуфлёре «Яппинга» запись в вертикальном формате теперь всегда сохраняется строго 9:16 - на компьютере и телефоне",
        "Прокрутка текста в телесуфлёре идёт с постоянной скоростью по заданным словам в минуту и больше не замедляется к концу",
        "Появилась кнопка «На весь экран» - крупный текст удобно читать издалека, выйти можно кнопкой «Свернуть» или Escape",
      ],
      en: [
        "Yapping teleprompter recordings in vertical mode now always save strictly in 9:16 - on both desktop and mobile",
        "Teleprompter scrolling now keeps a constant speed at your chosen words per minute without slowing down at the end",
        "Added a Full screen button with large text easy to read from afar, plus Exit full screen and Escape support",
      ],
    },
  },
  {
    version: "1.626",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Ответы OKI в чате теперь появляются сразу по мере написания - не нужно ждать, пока соберётся весь текст",
        "Длинные ответы вроде контент-плана на 30 роликов больше не обрываются по таймауту",
      ],
      en: [
        "OKI replies in chat now stream in as they are written - no need to wait for the full text",
        "Long replies like a 30-reel content plan no longer time out",
      ],
    },
  },
  {
    version: "1.625",
    date: "2026-12-23",
    bullets: {
      ru: [
        "OKI спокойно справляется с большими запросами вроде контент-плана на 30 роликов - ответ приходит целиком прямо в чат",
        "В мастере «Видео с подложкой» длительность видео на английском теперь тоже по-английски",
      ],
      en: [
        "OKI now handles big requests like a 30-reel content plan - the full answer arrives right in the chat",
        "In the Backing video wizard the video length is now shown in English too",
      ],
    },
  },
  {
    version: "1.624",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В мастере «Видео с подложкой» OKI теперь пишет для сценария свежий текст под твою тему, а не один и тот же шаблон",
      ],
      en: [
        "In the Backing video wizard OKI now writes a fresh scenario text for your topic instead of the same template",
      ],
    },
  },
  {
    version: "1.623",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Мастер «Видео с подложкой» теперь полностью на английском, если кабинет открыт на английском, и тексты для роликов OKI пишет тоже на нём",
      ],
      en: [
        "The Backing video wizard is now fully in English when your cabinet is in English, and OKI writes the reel texts in English too",
      ],
    },
  },
  {
    version: "1.622",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Любой ответ OKI в чате теперь стоит ровно 1 кредит - даже если ответ длинный",
        "В «Моём контенте» понятно, почему генерация нейросетью не стартует без подписки, и есть кнопка оформления",
      ],
      en: [
        "Any OKI answer in chat now costs exactly 1 credit - even a long one",
        "My content now explains why AI generation needs the Full access subscription, with a button to subscribe",
      ],
    },
  },
  {
    version: "1.621",
    date: "2026-12-23",
    bullets: {
      ru: ["Убрали плашку «Ещё не в плане» с карточек роликов в «Моём контенте»"],
      en: ["Removed the «Not in the plan yet» badge from video cards in My content"],
    },
  },
  {
    version: "1.620",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Исправили сборку «Простых» роликов с подложкой в чате с OKI: теперь сразу видны варианты хуков, превью 9:16 и кнопка «Создать видео»",
        "Исправили восстановление текстов при возврате в сценарный чат «Видео с подложкой» из «Моих чатов»",
      ],
      en: [
        "Fixed Simple backing-video creation in OKI chat: hook options, 9:16 preview, and Create video button now appear right away",
        "Fixed text restoration when returning to a Scenario backing-video chat from My chats",
      ],
    },
  },
  {
    version: "1.619",
    date: "2026-12-23",
    bullets: {
      ru: ["Пакеты кредитов стали в 2 раза дешевле: от 595 ₽ за 500 кредитов"],
      en: ["Credit packs are now 2x cheaper: from 595 ₽ for 500 credits"],
    },
  },
  {
    version: "1.618",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Открыли покупку пакетов кредитов: 500, 1 000, 2 500, 5 000 и 10 000 со скидкой до 20%",
        "Докупленные кредиты не сгорают",
      ],
      en: [
        "Credit packs are on sale: 500, 1,000, 2,500, 5,000 and 10,000 with up to 20% off",
        "Purchased credits never expire",
      ],
    },
  },
  {
    version: "1.617",
    date: "2026-12-23",
    bullets: {
      ru: ["Пустой новый чат больше не появляется в «Мои чаты», пока ты не начал диалог"],
      en: ["An empty new chat no longer shows up in «My chats» until you start the conversation"],
    },
  },
  {
    version: "1.616",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Кнопка «?» рядом с «Новый чат» теперь той же высоты и стоит ровно на одной линии с ней",
      ],
      en: ["The «?» button next to «New chat» now matches its height and is aligned with it"],
    },
  },
  {
    version: "1.615",
    date: "2026-12-23",
    bullets: {
      ru: ["Заголовки разделов в одном стиле, кнопка автопилота рядом с заголовком «Медиаплана»"],
      en: [
        "Section headers share one style, the autopilot button sits next to the «Mediaplan» title",
      ],
    },
  },
  {
    version: "1.614",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Рядом с «Новый чат» появилась кнопка «?» («С чего начать») - OKI шаг за шагом помогает настроить кабинет прямо внутри чата",
        "В гайде 6 шагов: память и ниша, соцсети, разбор аккаунта, подложки, расписание с автопилотом и первый ролик",
        "Новым пользователям гайд открывается при первом входе, а когда все 6 шагов готовы, кнопка «?» пропадает",
      ],
      en: [
        "Added a «?» («Where to start») button next to «New chat» - OKI guides you through setup step by step right inside the chat",
        "The guide covers 6 steps: memory & niche, socials, account analysis, backings, schedule & autopilot, and your first reel",
        "New users get the guide on first sign-in, and the «?» button hides once all 6 steps are completed",
      ],
    },
  },
  {
    version: "1.613",
    date: "2026-12-23",
    bullets: {
      ru: ["Кнопка автопилота в шапке теперь только в «Медиаплане», на остальных страницах её нет"],
      en: ["The autopilot button in the header is now shown only in «Mediaplan»"],
    },
  },
  {
    version: "1.612",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Видео с подложкой: при обрыве связи «Создать видео» повторяет запрос сам и пишет понятную причину",
        "Хук в сценарном комплекте совпадает с первой плашкой текста на видео",
        "Пока OKI пишет текст, в карточке видно «Пишу текст...», а описание берёт тему из твоей ниши",
      ],
      en: [
        "Video with backing: on a connection drop «Create video» retries by itself and shows a clear reason",
        "The scenario hook now matches the first on-screen text block",
        "While OKI writes, the card shows «Writing...», and the caption uses your niche as the topic",
      ],
    },
  },
  {
    version: "1.611",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В чате OKI после готового ролика плашка «В медиаплане» теперь стоит выше кнопки «Создать следующие ролики» и отмечена зелёной точкой",
      ],
      en: [
        "In OKI chat the «In media plan» badge now sits above «Create next reels» and has a green dot",
      ],
    },
  },
  {
    version: "1.610",
    date: "2026-12-23",
    bullets: {
      ru: [
        "OKI больше не предлагает бесплатные ролики тем, у кого есть подписка",
        "В демо OKI честно говорит, что у тебя 100 кредитов на что угодно",
      ],
      en: [
        "OKI no longer offers free videos to subscribers",
        "In demo OKI now says you have 100 credits to spend on anything",
      ],
    },
  },
  {
    version: "1.609",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Убрали суточный лимит в 10 генераций - теперь генерируешь сколько хочешь, пока хватает кредитов",
        "В демо-доступе у тебя 100 кредитов - трать их на любые генерации",
      ],
      en: [
        "No more daily cap of 10 generations - generate as much as your credits allow",
        "Demo access gives you 100 credits to spend on any generations",
      ],
    },
  },
  {
    version: "1.608",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Кредиты за ответы OKI, Яппинг и генерации теперь списываются у всех аккаунтов одинаково, без исключений",
      ],
      en: [
        "Credits for OKI replies, Yapping and generations are now charged equally for every account",
      ],
    },
  },
  {
    version: "1.607",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Починили вертикальную запись 9:16 в Яппинге с компьютера: видео теперь сразу сохраняется и собирается в вертикальном формате 9:16 без чёрных полос",
      ],
      en: [
        "Fixed vertical 9:16 Yapping recording on desktop webcams: videos are now saved and assembled in true 9:16 portrait format without black bars",
      ],
    },
  },
  {
    version: "1.606",
    date: "2026-12-23",
    bullets: {
      ru: ["Из «Медиаплана» убрали блок «Ещё не в плане» - остались только сетка и расписание"],
      en: ["Removed the Not in plan yet block from Media plan - only the grid and schedule remain"],
    },
  },
  {
    version: "1.605",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Подсказка в поле промпта «Моего контента» один раз печатается при входе и дальше стоит полностью - начни печатать, и она сразу уступит место твоему тексту",
      ],
      en: [
        "The My content prompt hint types itself out once when you open the page and then stays put",
      ],
    },
  },
  {
    version: "1.604",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Чат «Видео с подложкой» запоминает шаг: вернись в него из «Моих чатов» - подложки, текст, описание, сборка или готовые ролики будут на том же месте",
      ],
      en: [
        "Backing video chats remember their step: reopen one from My chats to find the same backings, text, caption, render progress, or ready reels",
      ],
    },
  },
  {
    version: "1.603",
    date: "2026-12-23",
    bullets: {
      ru: [
        "С активной подпиской подложки загружаются без демо-лимита 5 - и в «Мой контент → Подложки», и в чате OKI на шаге загрузки",
      ],
      en: [
        "With an active subscription, backings upload without the demo limit of 5 - both in My content and in OKI chat",
      ],
    },
  },
  {
    version: "1.602",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Починили запуск сборки сценарного ролика прямо из чата OKI - кнопка «Создать видео» больше не падает с ошибкой на сплошном тексте",
        "В превью 9:16 и на готовом ролике закрывающие кавычки и скобки больше не уезжают в начало следующей плашки",
      ],
      en: [
        "Fixed launching scenario reel assembly directly from OKI chat so Create video no longer fails on single-paragraph text",
        "Closing quotes and brackets in 9:16 preview and final renders now stay at the end of their sentence instead of wrapping to the next plate",
      ],
    },
  },
  {
    version: "1.601",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Чаты «Видео с подложкой» теперь сохраняются в «Мои чаты»: к ним можно вернуться и увидеть собранный ролик и описание",
      ],
      en: [
        "Backing video chats are now saved in My chats: reopen them to see the built reel and its caption",
      ],
    },
  },
  {
    version: "1.600",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Обновили Яппинг в чате OKI: можно сразу выбрать 1 сценарий или 3 сценария на день (утро, день, вечер), формат 9:16 или 16:9 и тему по твоей нише или свою мысль",
        "Готовые сценарии можно сразу запустить в телесуфлёре или отложить в черновики по одному и сразу все 3",
        "В телесуфлёре появилась панель «Черновики яппинга» со статусом «Записан / Не записан» - после записи ролик автоматически отмечается как записанный",
      ],
      en: [
        "Updated Yapping in OKI chat: pick 1 script or 3 daily scripts (morning, afternoon, evening), 9:16 or 16:9 format, and an auto-niche topic or your own idea",
        "Launch any ready script directly in the teleprompter or save one or all 3 to drafts for later",
        "Added a Yapping drafts panel right inside the teleprompter with automatic Recorded status after filming",
      ],
    },
  },
  {
    version: "1.599",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Превью 9:16 в сценарном комплекте: текст делится на абзацы-плашки ровно как в готовом ролике, а не одним сплошным блоком",
      ],
      en: [
        "9:16 preview in the scenario kit: text is split into separate paragraph plates exactly like the final reel",
      ],
    },
  },
  {
    version: "1.598",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Видео с подложкой в чате OKI: в ролик теперь уходит ровно тот сценарный текст, который ты выбрал или отредактировал и видел на превью, а не шаблонный",
      ],
      en: [
        "Backing videos in OKI chat: the reel now uses exactly the scenario text you picked or edited and saw in the preview, never a template",
      ],
    },
  },
  {
    version: "1.597",
    date: "2026-12-23",
    bullets: {
      ru: [
        "В «Яппинге» теперь можно выбирать формат записи - вертикальный 9:16 или горизонтальный 16:9: камера, телесуфлёр, предпросмотр и субтитры подстраиваются под выбранную ориентацию",
      ],
      en: [
        "Yapping now supports both vertical 9:16 and horizontal 16:9 recording: the camera, teleprompter, preview, and subtitles adapt to the chosen orientation",
      ],
    },
  },
  {
    version: "1.596",
    date: "2026-12-23",
    bullets: {
      ru: [
        "Перед созданием ролика в чате OKI видно живое вертикальное превью: хук ложится поверх выбранной подложки так же, как в готовом видео, и на телефоне тоже",
        "«Медиаплан» стал единым: картинки, карусели и видео сразу попадают в общую ленту «Выходы по дням» и в календарь, без отдельного блока снизу",
        "В телесуфлёре на телефоне больше нет двойной прокрутки: при свайпе и записи двигается только текст",
      ],
      en: [
        "Before creating a reel in OKI chat you see a live vertical preview: the hook sits on top of the chosen backdrop exactly as in the final video, on mobile too",
        "Mediaplan is now unified: images, carousels and videos go straight into the shared Posts by day feed and the calendar, without a separate block below",
        "The teleprompter on mobile no longer scrolls twice: swiping and recording move only the text",
      ],
    },
  },
  {
    version: "1.595",
    date: "2026-12-23",
    bullets: {
      ru: [
        "На карточках с ошибкой генерации в «Моём контенте» теперь написана понятная причина",
        "Создание роликов с подложкой в чате OKI стало проще, а автопилот стабильнее берёт новые подложки и сам ставит их в медиаплан",
        "Витрины шаблонов на главном экране выровнены по краям чата, а в нижней панели обновлён порядок кнопок",
      ],
      en: [
        "Cards with a generation error in My content now show a clear reason",
        "Creating backdrop reels in OKI chat is simpler, and autopilot picks up new backdrops more reliably and adds them to the mediaplan itself",
        "Template showcases on the home screen are aligned with the chat edges, and the bottom bar buttons have a new order",
      ],
    },
  },
  {
    version: "1.594",
    date: "2026-12-23",
    bullets: {
      ru: [
        "После входа по коду сразу открывается чат OKI",
        "На старте OKI остались главные сценарии «Видео с подложкой» и «Яппинг» под заголовком «Возможности xReels», лишние блоки убраны, а на телефоне кнопка меню и плашка Telegram стоят на одной линии",
        "В телесуфлёре бегущий текст поднят в самый верх, ближе к фронтальной камере",
      ],
      en: [
        "After signing in with a code, OKI chat opens right away",
        "The OKI start screen keeps the main scenarios Video with backdrop and Yapping under the xReels features heading, extra blocks are removed, and on mobile the menu button and the Telegram strip sit on one line",
        "In the teleprompter, the scrolling text is moved to the very top, closer to the front camera",
      ],
    },
  },
  {
    version: "1.593",
    date: "2026-12-22",
    bullets: {
      ru: [
        "В телесуфлёре снова работает запись видео с камеры и микрофона, а в яппинге появился пресет «Создатель платформы»",
        "В «Моём контенте» появились склейка роликов с автоматическими субтитрами, витрина шаблонов сообщества с «Ремиксом» прямо в поле ввода, пакеты дополнительных кредитов и ускоренная загрузка видео",
        "В OKI обновили пошаговый сценарий «Видео с подложкой», а плашка «Вышла новая версия xReels» теперь замечает каждую новую сборку",
      ],
      en: [
        "The teleprompter can record video with camera and microphone again, and Yapping got the Platform creator preset",
        "My content got video stitching with automatic subtitles, a community template showcase with Remix right in the input field, extra credit packs and faster video loading",
        "OKI got an updated step-by-step Video with backdrop scenario, and the A new xReels version is out notice now detects every new build",
      ],
    },
  },
  {
    version: "1.592",
    date: "2026-12-21",
    bullets: {
      ru: [
        "Все действия и сценарии OKI теперь проходят прямо в чате, без переходов в другие разделы",
        "У готового видео в чате OKI появились плеер, «Скачать» и «Копировать ссылку», а под ответами - кнопка «Скопировать текст»",
        "Если ты уже вошёл, с главной страницы сразу открывается чат OKI",
      ],
      en: [
        "All OKI actions and scenarios now happen right in the chat, without going to other sections",
        "Finished videos in OKI chat got a player, Download and Copy link, and answers got a Copy text button",
        "If you are already signed in, the home page takes you straight to OKI chat",
      ],
    },
  },
  {
    version: "1.591",
    date: "2026-12-20",
    bullets: {
      ru: [
        "В «Контент-заводе» больше нет чата OKI: сразу видны заголовок, «Медиаплан» и «Что создаём?»",
        "На старте OKI остались заголовок, поле ввода и кнопки «Разобрать аккаунт» и «Несколько вопросов»",
        "«Моя память» делится на факты, голос и истории роликов. После разбора OKI называет наблюдения, а хуки даёт тройкой с реакциями",
      ],
      en: [
        "Content factory no longer shows OKI chat: the title, Mediaplan and What shall we create stay on screen",
        "The OKI start screen keeps the heading, the message field, and Analyze account plus A few questions",
        "My memory is split into facts, voice and reel stories. After a breakdown OKI names observations, and hooks come as three choices with reactions",
      ],
    },
  },
  {
    version: "1.590",
    date: "2026-12-20",
    bullets: {
      ru: [
        "На стартовом экране OKI поле ввода стоит по центру, а заголовок OKI сверху не дублируется",
        "Кнопка «Разобрать аккаунт» открывает выбор прямо в чате: выбрать подключённый аккаунт или добавить новый",
        "Просмотр подписок открывается внутри чата OKI без перехода в другие разделы и без лишних кнопок снизу",
      ],
      en: [
        "On the OKI welcome screen, the chat input is centered and the top OKI label is not duplicated",
        "Analyze account opens an inline choice in chat: pick a connected account or add a new one",
        "Subscription details open inside OKI chat without leaving the window or showing distracting action chips below",
      ],
    },
  },
  {
    version: "1.589",
    date: "2026-12-20",
    bullets: {
      ru: ["«База знаний о тебе» открывается сразу, без старого экрана «Разобрать аккаунт»"],
      en: ["Knowledge base about you opens directly, without the old Audit Account screen"],
    },
  },
  {
    version: "1.588",
    date: "2026-12-20",
    bullets: {
      ru: [
        "В «Подписке» кнопка «Оформить» появляется сразу, без ожидания загрузки",
        "Если оплату нельзя создать, ошибка видна прямо под кнопкой выбранной подписки",
      ],
      en: [
        "On Subscription, the Subscribe button appears immediately, without waiting for loading",
        "If payment cannot start, the error is shown right under the selected subscription button",
      ],
    },
  },
  {
    version: "1.587",
    date: "2026-12-20",
    bullets: {
      ru: [
        "Верх кабинета прозрачный: кнопка меню круглая, со стеклом и тонкой обводкой",
        "В чате OKI статус подписки стоит в стеклянной плашке, сообщения и поле ввода тоже со стеклом и обводкой",
        "На остальных страницах верхнее меню такое же: прозрачная шапка и скруглённые стеклянные кнопки",
      ],
      en: [
        "The top of the cabinet is transparent: the menu button is round, with glass and a thin outline",
        "In OKI chat the subscription status sits in a glass pill, and messages and the input also use glass with an outline",
        "Other pages use the same top menu: a transparent header and rounded glass buttons",
      ],
    },
  },
  {
    version: "1.586",
    date: "2026-12-20",
    bullets: {
      ru: [
        "«Видео с нейросетями» открывается новым пустым чатом, без прошлых сообщений",
        "Убрали кнопку «Новый чат» и карточку генерации: после описания идеи видео снимается сразу",
        "Если ролик по ссылке недоступен, так и пишем и оставляем загрузку mp4",
      ],
      en: [
        "AI video opens as a new empty chat, without earlier messages",
        "Removed the New chat button and the generation card: describing an idea starts the video right away",
        "If a reel link is unavailable, the screen says so and mp4 upload stays available",
      ],
    },
  },
  {
    version: "1.585",
    date: "2026-12-20",
    bullets: {
      ru: [
        "На телефоне поле ввода в чате больше не прыгает, когда открывается клавиатура: чат и строка ввода остаются на месте",
      ],
      en: [
        "On a phone the chat input no longer jumps when the keyboard opens: the chat and the input line stay in place",
      ],
    },
  },
  {
    version: "1.584",
    date: "2026-12-20",
    bullets: {
      ru: [
        "На телефоне нижнее меню убрано - разделы открываются кнопкой меню слева сверху",
        "В шапке на телефоне больше нет круглой кнопки профиля справа. Аккаунт открывается из меню",
        "На экране создания видео на телефоне больше нет кнопки «Новый чат». Новый чат с OKI по-прежнему начинается из меню",
      ],
      en: [
        "The phone bottom menu is gone - open sections from the menu button at the top left",
        "The round profile button is gone from the phone header. Open the account from the menu",
        "The video creation screen no longer shows New chat on a phone. A new OKI chat still starts from the menu",
      ],
    },
  },
  {
    version: "1.583",
    date: "2026-12-20",
    bullets: {
      ru: [
        "В новом чате OKI предлагает только анализ аккаунта или несколько вопросов. Для анализа ключ вставляют прямо в чат",
        "Если сервер недоступен, OKI так и пишет и предлагает вернуться чуть позже",
      ],
      en: [
        "In a new chat OKI first offers account analysis or a few questions, then continues through onboarding and unpacking",
        "If the server is unavailable, OKI says so and asks to come back a little later",
      ],
    },
  },
  {
    version: "1.582",
    date: "2026-12-20",
    bullets: {
      ru: [
        "OKI отвечает на саму просьбу: «Придумать Reels» даёт идеи или один вопрос про продукт, без повторного «что хочешь сделать»",
        "Если ответ не собрался, чат коротко просит повторить. Кнопки под ответом идут по разговору и не повторяют только что выбранный шаг",
      ],
      en: [
        "OKI answers the request itself: Come up with Reels gives ideas or one question about the product, without asking again what you want to do",
        "If an answer could not be prepared, the chat briefly asks to retry. Buttons under a reply follow the conversation and do not repeat the step you just chose",
      ],
    },
  },
  {
    version: "1.581",
    date: "2026-12-20",
    bullets: {
      ru: ["Превью записи Яппинга в «Моём контенте» появляется сразу после сохранения"],
      en: ["A Yapping recording preview in My Content appears right after saving"],
    },
  },
  {
    version: "1.580",
    date: "2026-12-20",
    bullets: {
      ru: [
        "В чате OKI сверху знак и имя, под ними статус подписки. Нижнее меню на этом экране скрыто - разделы открываются кнопкой меню слева",
        "Над полем ввода больше нет выбора модели, статуса подключения и строки аккаунта. Новичку в чате есть компактная кнопка «Подключить аккаунт»",
        "Под ответом OKI кнопки «Подключить аккаунт», «Разобрать аккаунт» и «Придумать Reels». «Поставить в медиаплан» появляется, только если в сообщении было видео",
      ],
      en: [
        "OKI chat now shows the icon and name at the top, with subscription status underneath. The bottom menu is hidden on this screen - open sections from the menu button on the left",
        "The model picker, connection status and account row above the input are gone. Newcomers get a compact Connect account button in the chat",
        "Under an OKI reply: Connect account, Analyze an account and Come up with Reels. Add to media plan appears only if the message included a video",
      ],
    },
  },
  {
    version: "1.579",
    date: "2026-12-20",
    bullets: {
      ru: [
        "В чате OKI текст сообщений, подсказок и поля ввода стал крупнее",
        "Кнопка «Поставить в медиаплан» в чате появляется только если в сообщении есть видео",
        "Без подписки OKI пишет, что вначале доступны 5 видео с хуками",
      ],
      en: [
        "OKI chat messages, suggestions and the input field now use larger text",
        "The Add to media plan button in chat appears only when the message includes a video",
        "Without a subscription, OKI says 5 videos with hooks are available at the start",
      ],
    },
  },
  {
    version: "1.578",
    date: "2026-12-19",
    bullets: {
      ru: [
        "База знаний о тебе в режимах «Быстро» и «Подробно» начинается с трёх вопросов: зачем тебе ролики, какую проблему решаешь и что продаешь и кому",
        "Третий вопрос задаём всем, даже если ты ничего не продаешь: тогда описываешь портрет зрителя",
        "Дополнительные вопросы начинаются с тем роликов, общения со зрителем и клиентом и того, чего в роликах быть не должно",
      ],
      en: [
        "Knowledge base about you in Quick and Detailed modes now starts with three questions: why you need the videos, what problem you solve, and what you sell and to whom",
        "The third question is asked even if you do not sell: then you describe the viewer",
        "The extra questions now start with video topics, talking with a viewer and a client, and what must not appear in videos",
      ],
    },
  },
  {
    version: "1.577",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Агент OKI в xReels отвечает по-русски, даже если ты прислал ссылку, @ник или почту",
        "«Разобрать аккаунт» делает быстрый разбор по открытым данным: подключать Instagram не обязательно",
        "Если связь оборвалась, чат показывает понятную ошибку и кнопку «Попробовать ещё раз»",
      ],
      en: [
        "The OKI agent in xReels keeps the interface language even if you send a link, @handle or email",
        "Analyze an account now starts with a quick public breakdown: connecting Instagram is optional",
        "If the connection drops, chat shows a clear error and a Try again button",
      ],
    },
  },
  {
    version: "1.576",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Распаковка начинается с вопроса, для чего ты ведёшь блог: продажи, личный бренд или для себя",
        "Если цель не про продажи, вопросы про клиентов и цену не задаём, а уточнение больше не уходит в сторону от текущего вопроса",
      ],
      en: [
        "Unpacking now starts by asking why you run your blog: sales, a personal brand, or for yourself",
        "If the goal is not sales, we skip client and price questions, and a follow-up stays on the current question",
      ],
    },
  },
  {
    version: "1.575",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В оферте уточнили, что сервис предоставляется «как есть» и «как доступно»: временные сбои и технические работы не считаются нарушением, коммерческий результат не гарантируется",
        "В оферте и политике конфиденциальности указан адрес xreels.one",
      ],
      en: [
        "The terms of service now state that the product is provided as is and as available: temporary outages and maintenance are not a breach, and commercial results are not guaranteed",
        "The terms of service and the privacy policy now show the xreels.one address",
      ],
    },
  },
  {
    version: "1.574",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Оплата подписок «Базовый» и «Полный доступ» переведена на автоматическое создание счёта для мгновенного открытия доступа",
      ],
      en: [
        "Paying for Basic and Full access now creates the invoice automatically so access can open right away",
      ],
    },
  },
  {
    version: "1.573",
    date: "2026-12-19",
    bullets: {
      ru: ["Автоматическое открытие доступа после оплаты подписок «Базовый» и «Полный доступ»"],
      en: [
        "Access now opens automatically after you pay for the Basic or Full access subscription",
      ],
    },
  },
  {
    version: "1.572",
    date: "2026-12-19",
    bullets: {
      ru: [
        "На телефоне верхняя шапка кабинета больше не обрезается, а нижнее меню стоит у нижнего края экрана",
      ],
      en: [
        "On the phone the cabinet top bar is fully visible, and the bottom menu sits on the bottom edge of the screen",
      ],
    },
  },
  {
    version: "1.571",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Карточки форматов в «Контент-заводе» стали кнопками: на каждой есть «Создать» и стрелка",
        "«Экспертное видео» открыто: загрузи фото, напиши сценарий, выбери голос - готовый ролик появится в «Моём контенте»",
      ],
      en: [
        "Format cards in the Content factory are buttons now: each one has Create and an arrow",
        "Expert video is open: upload a photo, write a script, pick a voice - the finished reel shows up in My content",
      ],
    },
  },
  {
    version: "1.570",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Контент-завод: в витрине «Шаблоны: Карусели» теперь новые фото-стили - Кинокадр, Белая галерея, Тёмное стекло, Две половины, Карточка с воздухом и Обложка 2026",
        "«Хочу такое же» сразу открывает «Карусели» в выбранном стиле",
      ],
      en: [
        "Content factory: the Carousel templates showcase now uses the new photo styles - Cinema frame, White gallery, Dark glass, Two halves, Airy card and Cover 2026",
        "I want this opens Carousels already set to the chosen style",
      ],
    },
  },
  {
    version: "1.569",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Под каждым последним ответом OKI появляются чипы следующих шагов: подключить аккаунт, разобрать аккаунт, сделать видео, картинки или карусель",
        "OKI сам предлагает, что сделать дальше, и берёт работу на себя - простой шаг больше не нужно угадывать",
      ],
      en: [
        "Each latest OKI reply now shows next-step chips: connect an account, analyze the account, make a video, images, or a carousel",
        "OKI suggests what to do next and takes the work on, so you do not have to guess the next step",
      ],
    },
  },
  {
    version: "1.568",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В светлой теме плашки «В плане», «Сценарный», «Запланировано» и даты в окне медиаплана снова читаются",
        "Кнопка «Создать» в «Моём контенте» стала чёрно-белой, как остальные кнопки кабинета",
      ],
      en: [
        "In the light theme, Planned, Scenario, Scheduled, and media-plan date pills are readable again",
        "The Create button in My content is black and white, matching the other cabinet buttons",
      ],
    },
  },
  {
    version: "1.567",
    date: "2026-12-19",
    bullets: {
      ru: [
        "На бесплатной версии OKI встречает с лицом и коротко объясняет, с чего начать",
        "Длинное видео само режется на подложки до 15 секунд, в кабинете видно, сколько бесплатных подложек осталось",
        "Голос OKI открывается с платной подпиской, текстом можно пользоваться сразу",
      ],
      en: [
        "On the free version OKI greets you with a face and a short start",
        "A long clip is split into backgrounds of up to 15 seconds, and the cabinet shows how many free backgrounds are left",
        "OKI voice opens with a paid subscription; text chat works right away",
      ],
    },
  },
  {
    version: "1.566",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Подложка: если открыть медиатеку и вернуться без выбора, кнопки «Выбрать видео» и «Выбрать хуки» снова работают сразу",
        "Контент-завод: в открытом формате есть «Назад» и путь, где ты сейчас, а на карточках видно, что можно сделать сейчас и что ещё «Скоро»",
      ],
      en: [
        "Backing: after opening the media library and going back without a pick, Choose videos and Choose hooks work again right away",
        "Content factory: an open format shows Back and where you are, and format cards mark what you can use now versus Soon",
      ],
    },
  },
  {
    version: "1.565",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Раздел «Память» теперь называется «База знаний о тебе» - в меню, на экранах, в кнопках и в подсказках OKI",
      ],
      en: [
        "The Memory section is now called Knowledge base about you - in the menu, screens, buttons, and OKI hints",
      ],
    },
  },
  {
    version: "1.564",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Ассистент OKI и чат поддержки: ответы стали живее и естественнее - без канцеляризмов и шаблонных вступлений, ссылки и цифры сохраняются точно",
      ],
      en: [
        "OKI assistant and support chat: replies now sound more natural - no bureaucratic phrasing or canned openers, links and numbers stay exact",
      ],
    },
  },
  {
    version: "1.563",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Контент-завод: исправили цвета кнопок и плашек на экране вставки ссылки на Instagram в светлой теме - теперь текст хорошо читается",
      ],
      en: [
        "Content Factory: fixed button and badge colors on the Instagram link screen in light theme - text is now easy to read",
      ],
    },
  },
  {
    version: "1.562",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Редактор каруселей: обновили интерфейс - добавили пошаговую шкалу, крупное превью со свайпом и перестановкой слайдов, встроенную панель правок, загрузку и выбор фото, переписывание отдельного слайда и монохромный стиль «Кинокадр»",
        "Публикация каруселей: теперь ты можешь публиковать карусели напрямую из редактора, «Моего контента» и «Медиаплана», а запланированные карусели выходят автоматически через автопилот",
        "Статистика: открыли живую аналитику подключённых аккаунтов в разделе «Статистика» - она доступна по активной подписке",
      ],
      en: [
        "Carousel editor: refreshed UX - added step bar, large preview with swipe and slide reordering, inline edit panel, photo upload and gallery picker, single-slide rewrite, and monochrome Cinema preset",
        "Carousel publishing: publish carousels directly from the editor, My Content, and Mediaplan, with automatic publishing for scheduled carousels via autopilot",
        "Stats: launched live analytics for connected accounts in the Stats section, available with an active subscription",
      ],
    },
  },
  {
    version: "1.561",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Видео с подложкой: подключили «Мою память» по умолчанию для хуков, сценариев и описаний с хештегами, а при выборе Instagram память объединяется со свежим разбором",
        "Видео с подложкой: починили возврат между шагами без потери правок и дубликатов черновиков, синхронизировали тёмную/светлую плашку в превью с готовым роликом и убрали лишние настройки",
      ],
      en: [
        "Video with backing: connected My Memory by default for hooks, stories and captions with hashtags, combining with fresh Instagram analysis when selected",
        "Video with backing: fixed step-back navigation without losing edits or duplicating drafts, synced dark/light preview plates with the final render, and cleaned up extra settings",
      ],
    },
  },
  {
    version: "1.560",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Медиаплан: в карточках дня превью роликов 9:16 больше не обрезаются, а к посту можно загрузить свою обложку или сгенерировать её с ИИ",
        "Мой контент: у готовых видео, каруселей и картинок появилась кнопка «В медиаплан» с выбором даты и времени и статусом «В плане»",
        "Контент-завод: убрали лишние блоки шаблонов внутри «Картинок», «Видео с нейросетями» и «Каруселей», а ещё добавили разбор ссылки на Reels в промпт и видео со своим лицом",
      ],
      en: [
        "Mediaplan: day cards now show uncropped 9:16 video previews, and you can upload your own post cover or generate one with AI",
        "My content: finished videos, carousels and images now have a Send to mediaplan button with date and time picker and a Planned badge",
        "Content factory: removed duplicate template blocks inside Images, AI video and Carousels, and added Reels link breakdown into a prompt and video with your face",
      ],
    },
  },
  {
    version: "1.559",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Контент-завод: шаблоны в витринах сами плавно листаются туда-обратно, при наведении лента останавливается и запускается превью ролика",
      ],
      en: [
        "Content factory: template rows now scroll smoothly back and forth on their own, hover stops the row and plays the video preview",
      ],
    },
  },
  {
    version: "1.558",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Поддержка: полноценная система тикетов с номерами, категориями (Баг, Вопрос, Предложение) и статусами (Новый, В работе, Решён, Закрыт)",
        "Поддержка: прикрепление до 3 скриншотов к обращению - кнопкой, перетаскиванием или через Ctrl+V / Cmd+V",
      ],
      en: [
        "Support: full ticket system with numbers, categories (Bug, Question, Suggestion), and statuses (New, In progress, Resolved, Closed)",
        "Support: attach up to 3 screenshots to any ticket via file picker, drag-and-drop, or Ctrl+V / Cmd+V",
      ],
    },
  },
  {
    version: "1.557",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Контент-завод: превью видео и шаблонов теперь загружаются в разы быстрее - лёгкие WebP-постеры, сжатые превью, скелетоны загрузки, ленивая подгрузка и кэширование",
      ],
      en: [
        "Content factory: video and template previews now load much faster - lightweight WebP posters, compressed previews, loading skeletons, lazy loading and browser caching",
      ],
    },
  },
  {
    version: "1.556",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Яппинг: кнопка «Сценарий на день» - 3-5 роликов с темами, хуками и таймингом, правка карточек и отправка в суфлёр",
      ],
      en: [
        "Yapping: the Daily scripts button - 3-5 reels with topics, hooks and timing, editable cards and one tap to the teleprompter",
      ],
    },
  },
  {
    version: "1.555",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Чат поддержки теперь открывается сразу - без перезагрузки страницы после обновлений кабинета",
      ],
      en: ["Support chat now opens right away - without reloading the page after cabinet updates"],
    },
  },
  {
    version: "1.554",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Контент-завод: карточки «Картинки», «Видео с нейросетями» и «Карусели» теперь сразу открывают раздел по клику",
      ],
      en: [
        "Content factory: the Images, AI video and Carousels cards now open the section right away",
      ],
    },
  },
  {
    version: "1.553",
    date: "2026-12-19",
    bullets: {
      ru: ["Чат поддержки и блок «Поддержка» в «Моём аккаунте» теперь в фирменных цветах кабинета"],
      en: ["The support chat and the Support block in My account now use the cabinet brand colors"],
    },
  },
  {
    version: "1.552",
    date: "2026-12-19",
    bullets: {
      ru: ["Меню профиля: пункт «Модули» убран - раздел остался в боковом меню"],
      en: ["Profile menu: the «Modules» item is removed - the section stays in the sidebar"],
    },
  },
  {
    version: "1.551",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Обновлена мобильная версия «Медиаплана»: компактная сводка сверху, свайп по дням недели, карточки 9:16 без сжатия и строгий монохромный стиль",
      ],
      en: [
        "Improved the mobile Media plan: compact top summary, swipe gesture between days, uncropped 9:16 cards and strict monochrome styling",
      ],
    },
  },
  {
    version: "1.550",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В разделе «Карусели» появились 6 минималистичных фото-стилей с живыми превью 4:5 - Кинокадр, Белая галерея, Тёмное стекло, Две половины, Карточка с воздухом и Обложка 2026",
      ],
      en: [
        "Added 6 minimalist photo carousel styles with live 4:5 previews - Cinema Frame, Clean Frame, Dark Glass, Split Story, Polaroid Minimal, and Magazine Cover",
      ],
    },
  },
  {
    version: "1.549",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Раздел «Моя память» обновлён в фирменном тёмном стиле xReels - шапка профиля с главным инсайтом, плитки метрик, структурированные блоки бренд-профиля и топ рилсов по просмотрам",
      ],
      en: [
        "My Memory updated in the signature dark xReels style - profile header with key insight, metric tiles, structured brand profile cards, and top reels by views",
      ],
    },
  },
  {
    version: "1.548",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Яппинг: кнопка «Подготовить сценарий» больше не выкидывает обратно на стартовый экран после обновления сайта",
        "Яппинг: при временной ошибке сети или таймауте показывается понятное сообщение с кнопкой «Попробовать снова» без потери сценария",
      ],
      en: [
        "Yapping: the «Write a script» button no longer kicks you back to the start screen after a site update",
        "Yapping: temporary network errors or timeouts show a clear message with a «Try again» button without losing your script",
      ],
    },
  },
  {
    version: "1.547",
    date: "2026-12-19",
    bullets: {
      ru: ["Чат поддержки теперь в фирменных цветах xReels - тёмный фон, белый и серый текст"],
      en: [
        "The support chat now uses the xReels brand colors - dark background, white and gray text",
      ],
    },
  },
  {
    version: "1.546",
    date: "2026-12-19",
    bullets: {
      ru: [
        "«Контент-завод» и «Мой контент» теперь отдельные пункты меню: Контент-завод, Мой контент, Медиаплан, В тренде, Статистика",
        "Шаблоны в «Контент-заводе» листаются горизонтальным слайдером - стрелками или свайпом",
        "Кнопка «Хочу такое же» сразу отправляет запрос шаблона в студию",
      ],
      en: [
        "Content factory and My content are now separate menu items: Content factory, My content, Media plan, Trending, Stats",
        "Templates in the Content factory scroll in a horizontal slider - arrows or swipe",
        "The «Want the same» button sends the template request to the studio right away",
      ],
    },
  },
  {
    version: "1.545",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Медиаплан обновлён до недельной доски с вертикальными превью 9:16 без сжатия, перетаскиванием роликов между днями и переключателем «Неделя / Сетка / По площадкам»",
      ],
      en: [
        "Redesigned the Media plan into a 7-day week board with uncropped 9:16 vertical previews, drag-and-drop rescheduling and a Week / Grid / Platforms switcher",
      ],
    },
  },
  {
    version: "1.544",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В кабинете появился встроенный чат поддержки 24/7 с быстрыми ответами, сбором отзывов и автоматической передачей багов команде",
        "Поддержка в Telegram переехала в нового бота @xReels_support_bot",
      ],
      en: [
        "Added a built-in 24/7 support chat in the cabinet with instant replies, feedback collection and automatic bug escalation to the team",
        "Telegram support moved to the new @xReels_support_bot",
      ],
    },
  },
  {
    version: "1.543",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В Яппинге текст в суфлёре больше не меняет размер во время чтения - выбранный размер остаётся постоянным",
      ],
      en: [
        "In Yapping the teleprompter text no longer changes size while you read - the chosen size stays fixed",
      ],
    },
  },
  {
    version: "1.542",
    date: "2026-12-19",
    bullets: {
      ru: [
        "На главной странице появилась секция «Шаблоны видео» - 8 готовых вертикальных сцен, которые можно повторить в Студии",
      ],
      en: [
        "The home page now has a «Video templates» section - 8 ready vertical scenes you can recreate in Studio",
      ],
    },
  },
  {
    version: "1.541",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Обновили раздел «Мой контент»: единая медиа-витрина с крупными вертикальными карточками, один ряд фильтров с чипом «Готово к выходу» и выдвижная шторка действий по клику",
      ],
      en: [
        "Redesigned «My content»: unified media showcase with large vertical cards, a single filter row with «Ready to publish», and a slide-out action drawer on click",
      ],
    },
  },
  {
    version: "1.540",
    date: "2026-12-19",
    bullets: {
      ru: ["Вернули прежний вид раздела каруселей перед обновлением стилей"],
      en: ["Restored the previous carousel section layout ahead of the styles update"],
    },
  },
  {
    version: "1.539",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В «Картинках» слот «Референс» теперь по центру карточки, а поле промпта растёт по тексту - ничего не подрезается",
      ],
      en: [
        "In «Images» the «Reference» slot is now centered in the card, and the prompt field grows with the text - nothing gets cut off",
      ],
    },
  },
  {
    version: "1.538",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В «Картинках» у стоимости генерации теперь единая иконка монетки - как везде в кабинете",
      ],
      en: [
        "«Images» now shows the same coin icon next to the generation cost - as everywhere else in the cabinet",
      ],
    },
  },
  {
    version: "1.537",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Раздел переименован в «Студия» с двумя вкладками: «Контент-завод» и «Мой контент»",
        "На экране «Что создаём?» добавлены раскрывающиеся карточки, 3 витрины шаблонов (видео, карусели, картинки) и кнопка «Хочу такое же» с предзаполнением редактора",
      ],
      en: [
        "Renamed the section to «Studio» with two tabs: «Content factory» and «My content»",
        "Redesigned «What are we making?» with expandable cards, 3 template galleries (video, carousels, images) and «I want this» pre-fill into the editor",
      ],
    },
  },
  {
    version: "1.536",
    date: "2026-12-19",
    bullets: {
      ru: ["Убрал лишний блок «Черновик из Памяти» с экрана генерации видео"],
      en: ["Removed the extra «Draft from Memory» block from the video generation screen"],
    },
  },
  {
    version: "1.535",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В «Каруселях» появилась галерея из 8 стилей оформления: Журнал, Швейцарская сетка, Светлый минимализм, Нуар, Океан-градиент, Фото-история, Крупный плакат и Бенто-разбор",
        "Слайды каруселей рендерятся в высоком качестве PNG (1080×1350 и 1080×1080) - выбирай стиль и скачивай готовые слайды",
      ],
      en: [
        "Added a gallery of 8 curated carousel styles: Editorial, Swiss Grid, Minimal Light, Noir, Ocean Gradient, Photo Story, Bold Poster, and Bento",
        "Carousel slides render to crisp PNG (1080×1350 and 1080×1080) - pick a style and download ready-to-post slides",
      ],
    },
  },
  {
    version: "1.534",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Обновили описания подписок «Базовый» и «Полный доступ», на «Базовом» появилась метка «Хит продаж»",
      ],
      en: [
        "Refreshed the Basic and Full Access subscription descriptions and added a Best Seller badge to Basic",
      ],
    },
  },
  {
    version: "1.533",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Раздел разбора аккаунта до прохождения называется «Разобрать аккаунт», а после - «Моя память»",
      ],
      en: [
        "The account audit section is called «Audit Account» before the audit and «My Memory» after it",
      ],
    },
  },
  {
    version: "1.532",
    date: "2026-12-19",
    bullets: {
      ru: ["Подсказки в видео-студии теперь подставляют промпт в поле ввода без автоотправки"],
      en: [
        "Video studio suggestions now fill the prompt into the input without sending it automatically",
      ],
    },
  },
  {
    version: "1.531",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Добавил 10 новых видео-шаблонов с мужчинами и машинами и 8 трендовых шаблонов 2026 для картинок",
      ],
      en: ["Added 10 new video templates with men and cars and 8 trending 2026 image templates"],
    },
  },
  {
    version: "1.530",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Обновил галерею видео-шаблонов: 8 популярных вертикальных сцен 9:16, отсортированных по рейтингу - самые залетающие сверху",
      ],
      en: [
        "Refreshed the video template gallery: 8 popular vertical 9:16 scenes sorted by rating - the hottest ones on top",
      ],
    },
  },
  {
    version: "1.529",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Ускорил разбор аккаунта и убрал лишние технические подписи из интерфейса",
        "Чаты из «Видео с нейросетями» теперь сохраняются в общем списке «Твои чаты» - можно вернуться и продолжить любой диалог",
      ],
      en: [
        "Sped up the account audit and removed extra technical labels from the interface",
        "Chats from «Neural videos» are now saved in your chats list - come back and continue any conversation",
      ],
    },
  },
  {
    version: "1.528",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В «Картинках» появилась галерея из 8 живых шаблонов с примерами и промптами - открывай карточку и забирай промпт в один клик",
        "Исправил загрузку превью видео в кабинете и медиаплане - обложки и ролики теперь открываются через xreels.one без чёрных заглушек",
      ],
      en: [
        "Added a gallery of 8 live image templates with examples and prompts in «Images» - open any card to reuse its prompt in one click",
        "Fixed video thumbnail loading across the cabinet and media plan - posters and videos now load via xreels.one without black placeholders",
      ],
    },
  },
  {
    version: "1.527",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Шаблоны видео стали высокими вертикальными карточками 9:16 - при наведении видео видно целиком",
        "По клику на шаблон открывается окно с полным промптом, форматом с размерами и длительностью - жми «Использовать шаблон»",
      ],
      en: [
        "Video templates are now tall 9:16 cards - the video plays unobstructed on hover",
        "Clicking a template opens a preview with the full prompt, format with dimensions and duration - hit «Use template»",
      ],
    },
  },
  {
    version: "1.526",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Исправил вёрстку карточек в разделе «Модули» - названия и описания теперь видны полностью",
      ],
      en: ["Fixed card layout in «Modules» - names and descriptions are now fully visible"],
    },
  },
  {
    version: "1.525",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Вход в кабинет работает напрямую через xreels.one, добавлен таймаут 15 с и подсказка про VPN",
        "Яппинг: суфлёр больше не закрывается при кратковременном сбое сети, а повторный запрос сценария доступен сразу после ответа",
        "В плане по дням: исправлено обрезание карточек и статусов справа на мобильных экранах",
      ],
      en: [
        "Sign-in now works directly via xreels.one, with a 15 s timeout and a VPN hint",
        "Yapping: the teleprompter no longer closes on a brief network glitch, and you can request a script again right after the reply",
        "Daily plan: fixed cards and statuses being cut off on the right on mobile screens",
      ],
    },
  },
  {
    version: "1.524",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Закреплённая панель ввода и кнопка «Отправить» в «Видео с нейросетями» и «Картинках»: поле всегда под рукой при прокрутке шаблонов.",
      ],
      en: [
        "Pinned prompt bar with a Send button in AI Video and Images: the input stays at hand while you scroll templates.",
      ],
    },
  },
  {
    version: "1.523",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Видео-галерея шаблонов в «Видео с нейросетями»: наведи на карточку - увидишь живой предпросмотр ролика и полный промпт.",
        "Нажми на шаблон - промпт, формат и длительность подставятся в один клик.",
      ],
      en: [
        "Video template gallery in AI Video: hover a card to see a live preview and the full prompt.",
        "Tap a template to fill in the prompt, format and duration in one click.",
      ],
    },
  },
  {
    version: "1.522",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В генераторе видео появились готовые шаблоны - B-roll, предметка, фон для цитаты, пролёт камеры и другие.",
        "В «Картинках» добавили шаблоны для обложек Reels, портретов, предметных фото и рекламы.",
        "Клик по шаблону сразу подставляет промпт, формат и длительность - останется поправить пару слов.",
      ],
      en: [
        "Added ready-made templates to the video generator - B-roll, product shots, quote backgrounds, camera fly-throughs and more.",
        "Added templates to Images for Reels covers, portraits, product photos and ads.",
        "One click on a template fills in the prompt, format and duration - just tweak a couple of words.",
      ],
    },
  },
  {
    version: "1.521",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В телесуфлёре Яппинга текст теперь плавно поднимается вверх как титры - можно спокойно читать в ритме без скачков по фразам.",
        "Подстроили линию чтения ближе к камере и добавили ручную прокрутку текста свайпом или колесом мыши.",
      ],
      en: [
        "Yapping teleprompter text now scrolls smoothly upward like movie credits - read at your own pace without jumpy cue switches.",
        "Aligned the reading guide near the camera eye-line and added smooth manual drag and wheel scrolling.",
      ],
    },
  },
  {
    version: "1.520",
    date: "2026-12-19",
    bullets: {
      ru: [
        "В генераторе видео появились HappyWan и HappyWan Prime - длинные ролики до 45 секунд со звуком и поддержкой 4K.",
        "В выборе длительности добавили быстрые пресеты 5, 10, 15, 30 и 45 секунд.",
      ],
      en: [
        "Added HappyWan and HappyWan Prime to the video generator - single-pass clips up to 45 seconds with audio and 4K support.",
        "Added quick 5, 10, 15, 30 and 45 second presets in the duration picker.",
      ],
    },
  },
  {
    version: "1.519",
    date: "2026-12-19",
    bullets: {
      ru: [
        "После готового ролика в чате OKI можно сразу разместить его в медиаплане без автопубликации.",
        "Под готовым роликом появились подсказки следующих действий - описание, другие хуки и план на неделю.",
      ],
      en: [
        "When a reel is ready in OKI chat, you can place it in your media plan right away without auto-publishing.",
        "Added next-step suggestion chips under finished reels - caption, alternative hooks, and weekly plan.",
      ],
    },
  },
  {
    version: "1.518",
    date: "2026-12-19",
    bullets: {
      ru: [
        "Обновили текстовый чат OKI - ответы на простые и сложные вопросы теперь подбираются быстрее и точнее.",
      ],
      en: [
        "Updated OKI text chat - simple and complex questions are now routed for faster, sharper replies.",
      ],
    },
  },
  {
    version: "1.517",
    date: "2026-12-18",
    bullets: {
      ru: [
        "В разделе «Подписка» выбери тариф и проверь условия. Доступ подключаем вручную после проверки оплаты.",
      ],
      en: [
        "Review plan details in Subscription. Access is activated manually after payment verification.",
      ],
    },
  },
  {
    version: "1.516",
    date: "2026-12-18",
    bullets: {
      ru: [
        "В кабинете показана подписка «Базовый» за 1 690 ₽: подложки и Яппинг. «Полный доступ» за 4 990 ₽ закрыт. Продажи «Базового» пока не открыты.",
      ],
      en: [
        "The cabinet now shows the Basic plan with backing videos and Yapping. Full Access stays locked and Basic checkout is not yet open.",
      ],
    },
  },
  {
    version: "1.515",
    date: "2026-12-18",
    bullets: {
      ru: [
        "Кнопка в новом письме открывает вход на xreels.one. Подтверди вход на странице или введи код вручную.",
      ],
      en: ["New sign-in emails open xreels.one. Confirm on the page or enter the code manually."],
    },
  },
  {
    version: "1.514",
    date: "2026-12-17",
    bullets: {
      ru: [
        "В мобильном мастере подложек главная кнопка остаётся над нижним меню. Кадры подложек видны без нажатия Play.",
      ],
      en: [
        "The main action stays above the bottom menu on mobile. Backing video thumbnails show a frame without pressing Play.",
      ],
    },
  },
  {
    version: "1.513",
    date: "2026-12-17",
    bullets: {
      ru: [
        "Если запрос кода входа не отвечает, форма подсказывает, что делать дальше, вместо бесконечного ожидания.",
      ],
      en: ["If the sign-in code request stalls, the form now tells you what to do next."],
    },
  },
  {
    version: "1.512",
    date: "2026-12-17",
    bullets: {
      ru: [
        "Продукты полного тарифа закрыты для базовой подписки, в том числе при открытии по старой ссылке.",
      ],
      en: [
        "Full-plan tools stay locked on the basic plan, including when opened through an old link.",
      ],
    },
  },
  {
    version: "1.511",
    date: "2026-12-17",
    bullets: {
      ru: [
        "В карточке подписки «Подложки» теперь указан Яппинг: сценарий, телесуфлёр и запись видео. Подключение новой подписки пока закрыто.",
      ],
      en: [
        "The Backing Videos plan now lists Yapping: a script, teleprompter and video recording. The new subscription is not open for purchase yet.",
      ],
    },
  },
  {
    version: "1.510",
    date: "2026-12-17",
    bullets: {
      ru: [
        "В «Моём контенте» полный кадр видео виден в карточке и при выборе ролика, без запуска.",
      ],
      en: [
        "In My Content, see an uncropped video preview in the card and details without pressing Play.",
      ],
    },
  },
  {
    version: "1.509",
    date: "2026-12-17",
    bullets: {
      ru: [
        "В «Видео с подложкой» добавляй несколько видео, выбирай хук для каждого и меняй один вариант, не затрагивая остальные.",
        "В описании выбери призыв - написать кодовое слово или отправить пост в Директ.",
        "Перед сборкой посмотри текст на видео и поправь описание. В сценарном режиме можно начать с готового примера без анкеты.",
      ],
      en: [
        "In Backing Video, add several clips, choose a hook for each, and replace one option without changing the rest.",
        "Choose whether to ask viewers to comment a keyword or share the post by DM.",
        "Preview the text on the clip and edit the caption before rendering. In Story mode, you can start from a ready-made example without entering a brief.",
      ],
    },
  },
  {
    version: "1.506",
    date: "2026-12-17",
    bullets: {
      ru: ["Главная и страница с примерами прокручиваются свободно, без прилипания к блокам."],
      en: ["Scroll freely through the homepage and examples without snapping to sections."],
    },
  },
  {
    version: "1.505",
    date: "2026-12-17",
    bullets: {
      ru: [
        "В «Подложке»: выбери видео, проверь текст, затем отредактируй описание и призыв перед сборкой.",
      ],
      en: [
        "In Backing Video, choose a clip, review the text, then edit the caption and call to action before rendering.",
      ],
    },
  },
  {
    version: "1.504",
    date: "2026-12-17",
    bullets: {
      ru: [
        "На главной можно посмотреть, как видео из телефона и хук складываются в готовый Reels.",
        "У форматов, медиаплана и интеграций появились отдельные страницы с примерами.",
        "Обновили оформление статей, вопросов и юридических документов в обеих темах и на обоих языках.",
      ],
      en: [
        "The homepage shows how a clip from your phone and a hook come together in a Reel.",
        "Content formats, the media plan and integrations have their own pages with examples.",
        "Guides, FAQs and legal documents have a matching design in both themes and languages.",
      ],
    },
  },
  {
    version: "1.500",
    date: "2026-12-16",
    bullets: {
      ru: [
        "Если разбор аккаунта ещё идёт, проверь его статус прямо в чате. Новый разбор при этом не запустится.",
        "Сценарий и описание можно проверить и поправить перед сборкой. Из чата OKI открывается нужный черновик в «Производстве».",
        "«Кодовые слова» открываются до загрузки статистики. Редакторы в «Модулях» загружаются только при открытии.",
      ],
      en: [
        "Check the status of an account analysis in chat while it’s running, without starting it again.",
        "Review and edit a story and its caption before rendering. OKI chat opens the right draft in Production.",
        "Keywords open before statistics finish loading. Module editors load only when opened.",
      ],
    },
  },
  {
    version: "1.499",
    date: "2026-12-16",
    bullets: {
      ru: [
        "В «Производстве» заголовки и сценарии учитывают свежий разбор выбранного Instagram. Без разбора можно указать тему и для кого снимаешь.",
        "Сценарные примеры теперь явно помечены. Если образцы недоступны, «Производство» показывает это сразу.",
      ],
      en: [
        "Production uses the selected Instagram account’s recent analysis for headlines and scripts. If there’s no analysis, enter a topic and audience.",
        "Scenario examples are clearly labeled, and Production tells you when templates aren’t available.",
      ],
    },
  },
  {
    version: "1.498",
    date: "2026-12-16",
    bullets: {
      ru: ["Подсказки в новом чате OKI печатаются медленнее и дольше остаются на экране."],
      en: ["New chat suggestions type more slowly and stay on screen longer."],
    },
  },
  {
    version: "1.497",
    date: "2026-12-16",
    bullets: {
      ru: [
        "Пустой чат OKI сразу показывает новое приветствие и по кругу подсказывает, что спросить про свои видео.",
        "Пока OKI готовит ответ, в чате видно «OKI думает…».",
        "В меню моделей видно подключение MCP. Smart пока недоступен: внешний MCP для OKI ещё не поддерживается.",
      ],
      en: [
        "Empty OKI chats now open with the new welcome and rotating examples about your own clips.",
        "The chat shows “OKI is thinking…” while a reply is on its way.",
        "The model menu shows MCP setup. Smart is unavailable until OKI supports external MCP connections.",
      ],
    },
  },
  {
    version: "1.496",
    date: "2026-12-16",
    bullets: {
      ru: [
        "На телефоне «Мой контент», OKI и «Производство» доступны в нижнем меню. Кнопка OKI возвращает в текущий чат.",
      ],
      en: [
        "On mobile, My content, OKI and Production are now in the bottom bar. The OKI button returns you to your current chat.",
      ],
    },
  },
  {
    version: "1.495",
    date: "2026-12-16",
    bullets: {
      ru: [
        "OKI отвечает на короткие приветствия без лишних подсказок. Диктовка печатает по мере распознавания там, где это умеет браузер; в остальных случаях текст появляется после остановки.",
        "Справка OKI открывается рядом с полем ввода. Если разбор аккаунта недоступен, можно описать продукт или посмотреть условия текущей подписки.",
        "Когда выходит новая версия, xReels предлагает обновить страницу и предупреждает о несохранённых изменениях.",
      ],
      en: [
        "OKI answers short greetings directly. Dictation types as you speak where supported, or transcribes after you stop recording.",
        "The OKI guide opens next to the message box. If account analysis is unavailable, you can describe your product or see the current subscription terms.",
        "When a new version is available, xReels offers to reload and warns about unsaved changes.",
      ],
    },
  },
  {
    version: "1.494",
    date: "2026-12-16",
    bullets: {
      ru: [
        "В «Новом чате» главное теперь поле ввода. Примеры запросов печатаются, пока ты не начал писать.",
        "Кнопки «Разобрать аккаунт» и «Что ты умеешь?» помогают начать. Справка открывается прямо в чате.",
        "В меню теперь «Мои чаты»: подписи диалогов стали компактнее, а размер кнопок не изменился.",
      ],
      en: [
        "New Chat puts the message field first. Example prompts type out until you start writing.",
        "Use Analyze an account or What can you do? to get started. The guide opens right in the chat.",
        "The sidebar now says My chats, with smaller titles and the same tap targets.",
      ],
    },
  },
  {
    version: "1.493",
    date: "2026-12-16",
    bullets: {
      ru: [
        "В «Производстве» появился телесуфлёр. Вставь свой текст или открой готовый сценарий и настрой темп чтения и размер текста.",
        "Для картинок, каруселей и видео можно подготовить редактируемый черновик по выбранной «Памяти» автора или разбору аккаунта.",
      ],
      en: [
        "Production now has a teleprompter. Paste your own text or open a ready script, then adjust reading speed and text size.",
        "Prepare editable drafts for images, carousels, and videos using the selected author Memory or account analysis.",
      ],
    },
  },
  {
    version: "1.492",
    date: "2026-12-16",
    bullets: {
      ru: [
        "Если свежий разбор недоступен, OKI показывает прошлый или предлагает три черновых хука по описанию продукта.",
      ],
      en: [
        "If a fresh analysis is unavailable, OKI shows the previous one or suggests three draft hooks based on your product description.",
      ],
    },
  },
  {
    version: "1.491",
    date: "2026-12-16",
    bullets: {
      ru: [
        "«Новый чат» остаётся вверху меню. Открытый чат не прыгает в начало списка, а «Твои чаты» прокручивает к первому диалогу, не открывая его.",
        "На вопрос «С чего начать?» OKI предлагает разбор аккаунта или распаковку продукта прямо в чате.",
        "В чате видно текущий режим OKI. В «Производстве» на телефоне и компьютере одинаковый стиль карточек.",
      ],
      en: [
        "New chat stays at the top of the menu. Opening a chat keeps it in place. Your chats scrolls to the first conversation without opening it.",
        "When you ask how to start, OKI offers account analysis or a product brief in the chat.",
        "Chat shows the current OKI mode. Production cards share the same style on mobile and desktop.",
      ],
    },
  },
  {
    version: "1.490",
    date: "2026-12-16",
    bullets: {
      ru: [
        "Главная загружается легче: демонстрационные ролики подгружаются, когда ты до них прокручиваешь.",
      ],
      en: ["The home page loads less upfront: demo videos load when you scroll to them."],
    },
  },
  {
    version: "1.489",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Первый ролик можно собрать прямо в чате с OKI: загрузи видео, выбери хук и посмотри результат.",
        "Готовый ролик остаётся в том же чате. Его можно открыть снова без повторной сборки.",
      ],
      en: [
        "Make your first reel in OKI chat: upload a video, pick a hook, and watch the result.",
        "Your finished reel stays in the same chat. Open it again without rendering twice.",
      ],
    },
  },
  {
    version: "1.488",
    date: "2026-12-15",
    bullets: {
      ru: [
        "В чате с OKI больше нет отдельной полосы с логотипом над перепиской: плашка OKI висит прямо над лентой, сообщений на экране помещается больше.",
      ],
      en: [
        "The OKI chat no longer has a separate strip with the logo above the messages: the OKI badge floats right over the feed, so more messages fit on screen.",
      ],
    },
  },
  {
    version: "1.487",
    date: "2026-12-15",
    bullets: {
      ru: [
        "На главной в блоке «Видео из галереи создаются на автопилоте» картинки подложек догружаются сами, если связь оборвалась - серые карточки больше не остаются.",
      ],
      en: [
        "On the home page, in the «Videos from your gallery are created on autopilot» block, clip images now load again by themselves if the connection drops - grey cards no longer stay.",
      ],
    },
  },
  {
    version: "1.486",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Если сайт обновился, пока вкладка была открыта, раздел больше не падает на «Страница не загрузилась»: страница сама обновится один раз.",
      ],
      en: [
        "If the site updates while your tab is open, a section no longer fails with «This page didn't load»: the page reloads once by itself.",
      ],
    },
  },
  {
    version: "1.485",
    date: "2026-12-15",
    bullets: {
      ru: [
        "В «Производстве» на телефоне карточки «Видео с нейросетями» и «Экспертное видео» теперь во всю ширину, как «Карусели» - без пустых мест.",
        "В «Статистике» и «В тренде» плашка «Раздел в разработке. Скоро откроем» стоит по центру экрана и не уезжает при прокрутке.",
      ],
      en: [
        "In «Production» on the phone, the «Video with neural networks» and «Expert video» cards are now full width like «Carousels», with no empty gaps.",
        "In «Statistics» and «Trending», the «Section in development. Opening soon» label stays centered on the screen while you scroll.",
      ],
    },
  },
  {
    version: "1.484",
    date: "2026-12-15",
    bullets: {
      ru: ["OKI печатает новые ответы в полтора раза быстрее."],
      en: ["OKI now types new replies 1.5 times faster."],
    },
  },
  {
    version: "1.483",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Ответ OKI в чате списывает кредиты: обычно 1 кредит за ответ, под ответом видно цену, подписку и сколько осталось из пакета.",
        "Когда кредиты заканчиваются, OKI показывает подписку, остаток, дату нового пакета и кнопку в «Подписку».",
        "Генерация хуков через MCP работает по подписке и тоже списывает кредиты.",
      ],
      en: [
        "OKI chat replies now use credits: usually 1 credit per reply, with the price, your subscription and the remaining pack shown under it.",
        "When credits run out, OKI shows your subscription, balance, the next pack date and a link to «Subscription».",
        "Hook generation via MCP requires a subscription and uses credits too.",
      ],
    },
  },
  {
    version: "1.482",
    date: "2026-12-15",
    bullets: {
      ru: [
        "В меню «Медиаплан» и «В тренде» поменялись местами: «Медиаплан» теперь сразу после «Моего контента».",
        "У пунктов «В тренде» и «Статистика» в меню появилась пометка «Скоро».",
        "В «Статистике» и «В тренде» сверху плашка «Раздел в разработке. Скоро откроем», а под ней можно прокрутить затемнённое превью раздела. В разделе «В тренде» это карточки роликов с меткой «вирал» и фильтры, пока на примерах.",
      ],
      en: [
        "Media plan and Trending swapped places in the menu: Media plan now comes right after My content.",
        "Trending and Statistics now have a Soon label in the menu.",
        "Statistics and Trending show the note This section is in development at the top, and below it you can scroll a dimmed preview of the section. Trending shows reel cards with a viral label and filters, using examples for now.",
      ],
    },
  },
  {
    version: "1.481",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Новый чат стал понятнее: вместо приветствия - простые подсказки, с чего начать. Нажми на подсказку - текст встанет в поле.",
        "Чаты можно удалять, а открытый чат больше не прыгает наверх и не печатает уже написанные ответы заново.",
        "В настройках появился Telegram: подключи бота и пиши ему. Голос и «Что OKI помнит обо мне» убраны из настроек.",
      ],
      en: [
        "The new chat is clearer: simple starter hints instead of a greeting. Tap a hint to put it into the field.",
        "Chats can be deleted, and an opened chat no longer jumps to the top or retypes answers that are already written.",
        "Settings now have Telegram: connect the bot and write to it. Voice and the memory block were removed from settings.",
      ],
    },
  },
  {
    version: "1.480",
    date: "2026-12-15",
    bullets: {
      ru: [
        "«Разбор аккаунта» стал быстрее: модель пишет более короткий бренд-профиль и смотрит 18 последних рилсов.",
        "Пока идёт разбор, видно, сколько времени он уже идёт, и текст профиля появляется по мере готовности.",
        "Если разбор не успел завершиться, показывается понятная подсказка попробовать ещё раз.",
      ],
      en: [
        "Account analysis is faster: the model writes a shorter brand profile and looks at the 18 latest reels.",
        "While the analysis runs, you can see how long it has been running, and the profile text appears as it is written.",
        "If the analysis did not finish in time, a clear hint suggests trying again.",
      ],
    },
  },
  {
    version: "1.479",
    date: "2026-12-15",
    bullets: {
      ru: [
        "В «Разборе аккаунта» список «Рилсы в разборе» показывает первые 10 рилсов, а кнопка «Ещё 10» открывает следующие.",
        "Под списком видно, сколько рилсов показано из всех.",
      ],
      en: [
        "In account analysis, the reels list shows the first 10 reels, and the more button reveals the next ones.",
        "Below the list you can see how many reels are shown out of the total.",
      ],
    },
  },
  {
    version: "1.478",
    date: "2026-12-15",
    bullets: {
      ru: [
        "«Разбор аккаунта» сразу видит Instagram, который уже подключён в кабинете: повторно вводить ник и подключать его не нужно.",
      ],
      en: [
        "Account analysis now sees the Instagram already connected in the cabinet, so there is no need to enter the nickname and connect it again.",
      ],
    },
  },
  {
    version: "1.477",
    date: "2026-12-15",
    bullets: {
      ru: [
        "На компьютере «Возможности xReels» в новом чате видны без прокрутки: заголовок, вкладки и верхний ряд карточек.",
      ],
      en: [
        "On desktop, xReels features in a new chat are visible without scrolling: the title, tabs and the top row of cards.",
      ],
    },
  },
  {
    version: "1.476",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Ключ для автопостинга: на экране подключения теперь пошаговая инструкция, как получить ключ - что это такое, как зарегистрироваться, где создать ключ и куда его вставить.",
        "В инструкции есть прямые ссылки на регистрацию и на страницу создания ключа.",
      ],
      en: [
        "Autoposting key: the connect screen now has a step-by-step guide on how to get the key - what it is, how to sign up, where to create the key and where to paste it.",
        "The guide has direct links to sign-up and to the key creation page.",
      ],
    },
  },
  {
    version: "1.475",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Чат OKI: при вводе и стирании текста больше не появляется подсказка «Привет! Что сделаем сегодня?».",
        "«Возможности xReels» теперь идут сразу под стартовым экраном нового чата: их начало видно уже на первом экране, и понятно, что страницу можно пролистать.",
      ],
      en: [
        'OKI chat: the "Hi! What shall we make today?" hint no longer appears while typing or deleting text.',
        '"xReels features" now come right below the new chat start screen: the top of the block is visible on the first screen, so it is clear the page can be scrolled.',
      ],
    },
  },
  {
    version: "1.474",
    date: "2026-12-15",
    bullets: {
      ru: [
        "«Аккаунты»: TikTok, подключённый в твоём профиле сервиса автопостинга, теперь появляется в списке сам при открытии экрана.",
        "После возврата с подключения список аккаунтов обновляется сразу, без перезагрузки страницы.",
      ],
      en: [
        "Accounts: a TikTok connected in your autoposting profile now appears in the list by itself when you open the screen.",
        "After returning from connecting, the accounts list updates right away, without reloading the page.",
      ],
    },
  },
  {
    version: "1.473",
    date: "2026-12-15",
    bullets: {
      ru: [
        "Свой ключ автопостинга теперь нужен каждому, включая админов: поле для ключа на экране подключения аккаунта видно всем, и каждый работает только со своим ключом.",
      ],
      en: [
        "Every account, admins included, now needs its own autoposting key: the key field on the account connect screen is shown to everyone, and everyone works only with their own key.",
      ],
    },
  },
  {
    version: "1.472",
    date: "2026-12-15",
    bullets: {
      ru: [
        "В «Готовом контенте» у карточек роликов больше нет чёрных превью: пока кадр готовится, на карточке стоит заглушка с текстом, а потом появляется кадр из видео.",
        "На компьютере ролик в карточке играет без звука, пока ведёшь по нему мышью, и встаёт на первый кадр, когда убираешь курсор. На телефоне ничего не меняется.",
        "Переключение между «Производством», «Готовым контентом» и фильтрами идёт без скачков: список и счётчики не перегружаются каждый раз, а ролики подгружаются по мере прокрутки.",
      ],
      en: [
        "Ready content cards no longer show black previews: while the frame is being prepared the card shows a text placeholder, then the video frame appears.",
        "On desktop a reel in the grid plays muted while you hover over it and goes back to the first frame when you move away. Nothing changes on phones.",
        "Switching between Production, Ready content and the filters no longer jumps: the list and counters are not reloaded each time, and reels load as you scroll.",
      ],
    },
  },
  {
    version: "1.471",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В «Мой контент» → «Производство» карточка «Экспертное видео» перенесена в конец списка «Что создаём?».",
      ],
      en: [
        "In «My content» → «Production», the «Expert video» card moved to the end of the «What are we creating?» list.",
      ],
    },
  },
  {
    version: "1.470",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В панели «Автопилот» в «Медиаплане» появился тумблер «Публиковать сам»: автопилот сам выкладывает ролики из медиаплана в запланированное время. По умолчанию он выключен, включение нужно подтвердить.",
        "Если для публикации чего-то не хватает - подписки или подключённого аккаунта, - панель прямо об этом скажет и покажет кнопку «Подключи аккаунт».",
        "Выключил «Публиковать сам» - запланированные автопилотом посты снимаются, а то, что ты опубликовал сам, остаётся.",
      ],
      en: [
        "The «Autopilot» panel in the «Media plan» has a new «Publish by itself» switch: the autopilot posts reels from the media plan at the planned time. It is off by default and asks for confirmation.",
        "If something is missing for publishing - a subscription or a connected account - the panel says so and shows a «Connect an account» button.",
        "Turning «Publish by itself» off removes the posts the autopilot scheduled; posts you published yourself stay.",
      ],
    },
  },
  {
    version: "1.469",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Кнопки ответов в чате OKI («Сделай за меня», «Оформить подписку» и другие) стали меньше и подходят к новому размеру текста.",
        "Меню профиля по аватару на iPhone и iPad больше не закрывается сразу после нажатия.",
      ],
      en: [
        "Reply buttons in the OKI chat («Do it for me», «Get a subscription» and others) are smaller and match the new text size.",
        "The profile menu opened from the avatar on iPhone and iPad no longer closes right after a tap.",
      ],
    },
  },
  {
    version: "1.468",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В «Медиаплане» рядом с кнопкой «Автопилот» горит лампочка: зелёная - «Автопилот включён», серая - «Автопилот выключен».",
        "Текст в чатах OKI стал мельче основного меню - сообщения компактнее и читаются спокойнее.",
        "В меню рядом с профилем видно статус: без оплаты - «Подписка не оплачена» с кнопкой «Оформить», с подпиской - включён ли автопилот.",
      ],
      en: [
        "In the media plan a lamp next to «Autopilot» shows its state: green - «Autopilot on», grey - «Autopilot off».",
        "Text in OKI chats is now smaller than the main menu, so messages are more compact.",
        "The menu next to your profile shows a status: «Subscription not paid» with «Subscribe» when unpaid, and whether autopilot is on when subscribed.",
      ],
    },
  },
  {
    version: "1.467",
    date: "2026-12-14",
    bullets: {
      ru: [
        "OKI теперь видит картинку, приложенную в чате, и отвечает по тому, что на ней.",
        "«Мой контент» → «Готовый контент»: у нового человека вместо пустого места - подсказка и кнопка перехода в «Производство».",
        "Исправлена ошибка при загрузке кабинета на медленной связи; в подвале статей и в текстах - актуальный адрес сайта.",
      ],
      en: [
        "OKI now sees an image attached in the chat and answers from what it shows.",
        "My content → Ready content: a new user sees a hint and a button to Production instead of an empty space.",
        "Fixed an error when the cabinet loads on a slow connection and article footers and texts now show the current site address.",
      ],
    },
  },
  {
    version: "1.466",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Статус подписки в меню стал компактнее: «Без подписки» и «Оформить» помещаются в одну строку без обрезки.",
      ],
      en: [
        "The subscription status in the menu is more compact: «No subscription» and «Subscribe» now fit on one line without truncation.",
      ],
    },
  },
  {
    version: "1.465",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В меню, рядом с «ИИ-лимитом», видно статус подписки: «Подписка активна до ДД.ММ» или «Без подписки» с кнопкой «Оформить». Аватар профиля есть и в шапке на телефоне, а в открытом меню по аватару с именем открывается «Мой аккаунт».",
        "OKI на «Привет, как дела?» отвечает живо по контексту, а не справкой с приписанным шаблонным заданием.",
        "Убрали ссылки на несуществующий раздел «Соцсети»: подключение аккаунта везде ведёт на экран «Подключи аккаунт».",
      ],
      en: [
        "The menu now shows your subscription status next to the AI limit: «Subscription active until DD.MM» or «No subscription» with a «Subscribe» button. The profile avatar is also in the phone header, and tapping the avatar with your name in the open menu opens «My account».",
        "OKI answers «Hi, how are you?» naturally and in context, not with a help reply plus a canned next task.",
        "Removed links to the non-existent «Socials» section: connecting an account now always leads to the «Connect account» screen.",
      ],
    },
  },
  {
    version: "1.464",
    date: "2026-12-14",
    bullets: {
      ru: [
        "«Мой контент» → «Производство»: на компьютере в блоке «Что создаём?» у каждого вида теперь line-art иллюстрация в тёмной скруглённой рамке, как на телефоне.",
      ],
      en: [
        "My content → Production: on the computer, each kind in the «What are we making?» block now shows a line-art illustration in a dark rounded frame, like on the phone.",
      ],
    },
  },
  {
    version: "1.463",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Тумблер «Делать все подложки на автопилоте» в «Видео с подложкой» теперь сохраняется: после обновления страницы он остаётся включённым, а «Сделать со всеми подложками» включается вместе с ним.",
      ],
      en: [
        "The «Make all backings on autopilot» switch in «Video with a backing» is now saved: it stays on after a page refresh, and «Use all backings» turns on with it.",
      ],
    },
  },
  {
    version: "1.462",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В «Медиаплане» появилась кнопка «Автопилот»: он сам собирает ролики из твоих подложек и ставит их в медиаплан - публикуешь ты.",
        "В «Видео с подложкой» появился тумблер «Делать все подложки на автопилоте»: все твои подложки идут в работу сами, отмечать их вручную не нужно.",
      ],
      en: [
        "The media plan now has an «Autopilot» button: it builds reels from your backings and puts them into the media plan - you publish.",
        "«Video with a backing» now has a «Make all backings on autopilot» switch: all your backings go to work by themselves, no need to tick them by hand.",
      ],
    },
  },
  {
    version: "1.461",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В описании раздела «Разбор аккаунта» больше нет слов «один раз»: теперь «xReels разбирает твой Instagram».",
        "На экране подключения модуля автопостинга в «Модулях» - понятная инструкция по шагам: что это, зачем нужно, где взять ключ и сколько это стоит.",
        "Счётчик лимита аккаунтов на экране модуля автопостинга теперь виден только при платном аккаунте подключения; на бесплатном его нет.",
      ],
      en: [
        "The «Account analysis» section description no longer says «once»: it now reads «xReels analyses your Instagram».",
        "The autoposting module connect screen in «Modules» now has a clear step-by-step guide: what it is, why you need it, where to get the key and what it costs.",
        "The account limit counter on the autoposting module screen is now shown only for a paid connection account; it is hidden for a free one.",
      ],
    },
  },
  {
    version: "1.460",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Старое название раздела больше нигде не встречается: в вопросе OKI об обратной связи, в подсказках, приветствиях и следующих заданиях теперь «Производство» - вкладка в «Моём контенте».",
        "На стартовом экране чата на телефоне под карточкой подписки больше нет большого пустого места: заголовок «Возможности xReels» и верх карточек видны сразу, и понятно, что страницу можно листать.",
      ],
      en: [
        "The old section name is gone everywhere: OKI's feedback question, hints, greetings and next tasks now say «Production» - the tab in «My content».",
        "On the chat start screen on a phone there is no longer a big empty space under the subscription card: the «xReels capabilities» heading and the top of the cards are visible right away, hinting that the page scrolls.",
      ],
    },
  },
  {
    version: "1.459",
    date: "2026-12-14",
    bullets: {
      ru: [
        "В карточке «Генерация видео» подписи плиток «Стартовый кадр» и «Конечный кадр» теперь видны целиком: на телефоне они переносятся на две строки.",
        "На стартовом экране чата карточка «Подписка xReels» на телефоне стала вдвое ниже: цена и скидка в компактных строках, кнопка «Оформить» справа.",
        "OKI печатает приветствие и новые ответы в 1,5 раза быстрее.",
      ],
      en: [
        "In the «Video generation» card the «Start frame» and «End frame» tile labels are now fully visible: on a phone they wrap onto two lines.",
        "On the chat start screen the «xReels subscription» card is half as tall on a phone: price and discount in compact lines, the «Subscribe» button on the right.",
        "OKI types the greeting and new replies 1.5 times faster.",
      ],
    },
  },
  {
    version: "1.458",
    date: "2026-12-14",
    bullets: {
      ru: [
        "«Разбор аккаунта» встал на место прежнего раздела памяти - в меню и кнопкой под чатом. Старые ссылки ведут сюда же.",
        "Подключение прямо в разделе: введи ник и нажми «Подключить» - работает через твой ключ из «Модулей». Описание профиля можно вставить перед разбором.",
        "В разборе появились аудитория (возраст, пол, города), подписчики по дням и среднее время просмотра рилсов. Без подписки раздел показывает, что разбор тратит кредиты и доступен по подписке.",
      ],
      en: [
        "«Account analysis» replaced the former memory section - in the menu and as the button under the chat. Old links lead here too.",
        "Connect right in the section: enter your nickname and press «Connect» - it uses your own key from «Modules». You can paste your profile bio before the analysis.",
        "The analysis now shows the audience (age, gender, cities), followers by day and the average watch time of reels. Without a subscription the section explains that the analysis spends credits and is part of the subscription.",
      ],
    },
  },
  {
    version: "1.457",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Новый раздел «Разбор аккаунта»: xReels один раз разбирает твой Instagram и собирает бренд-профиль - что заходит, для кого и каким тоном, со ссылками на рилсы прямо рядом с выводами.",
        "Профиль можно править (до 10 000 символов), а рядом - графики просмотров, охватов и сохранений и список рилсов со ссылками.",
        "Разбор доступен по подписке, обновлять его можно раз в сутки.",
      ],
      en: [
        "New «Account analysis» section: xReels analyses your Instagram once and builds a brand profile - what works, for whom and in what tone, with reel links right next to the conclusions.",
        "You can edit the profile (up to 10,000 characters), next to charts of views, reach and saves and a list of reels with links.",
        "The analysis is part of the subscription and can be refreshed once a day.",
      ],
    },
  },
  {
    version: "1.456",
    date: "2026-12-14",
    bullets: {
      ru: [
        "«Мой контент» → «Производство»: на телефоне в блоке «Что создаём?» у каждого вида теперь line-art иллюстрация в тёмной скруглённой рамке вместо превью.",
      ],
      en: [
        "My content → Production: on the phone, each kind in the «What are we making?» block now shows a line-art illustration in a dark rounded frame instead of the preview.",
      ],
    },
  },
  {
    version: "1.455",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Главная прокручивается плавнее: блок про OKI больше не нагружает страницу после того, как ты его пролистал, а демо сборки роликов рисуется только пока оно на экране.",
        "Закреплённое меню, нижняя кнопка и полоски сбоку без размытия фона, а бегущая строка и фон «Галереи» стоят, пока блок вне экрана.",
      ],
      en: [
        "The home page scrolls more smoothly: the OKI block no longer loads the page after you scroll past it, and the reel-assembly demo is drawn only while it is on screen.",
        "The pinned menu, the bottom button and the side dots have no background blur, and the ticker and the gallery background pause while that block is off screen.",
      ],
    },
  },
  {
    version: "1.454",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Новый чат: первое предложение текста под логотипом OKI помещается в одну строку и на телефоне.",
      ],
      en: [
        "New chat: the first sentence of the text under the OKI logo fits on one line on phones too.",
      ],
    },
  },
  {
    version: "1.453",
    date: "2026-12-14",
    bullets: {
      ru: [
        "Новый чат: текст под логотипом OKI показан в две строки - каждое предложение на своей строке.",
      ],
      en: ["New chat: the text under the OKI logo is shown on two lines - one sentence per line."],
    },
  },
  {
    version: "1.452",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Новый чат: в тексте под логотипом OKI убрано первое предложение, осталось описание того, что можно сделать.",
      ],
      en: [
        "New chat: the first sentence of the text under the OKI logo is removed; the description of what you can make stays.",
      ],
    },
  },
  {
    version: "1.451",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Новый чат: мордочка OKI и буквы «KI» в логотипе стоят в один ровный ряд.",
        "Новый чат: текст о возможностях xReels под логотипом OKI показывается сразу целиком, подпись под логотипом убрана.",
      ],
      en: [
        "New chat: the OKI face and the letters «KI» in the logo now sit in one even row.",
        "New chat: the text about xReels capabilities under the OKI logo appears at once in full, and the caption under the logo is gone.",
      ],
    },
  },
  {
    version: "1.450",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Новый чат: вместо буквы «О» в логотипе OKI теперь мордочка OKI, под ним - коротко о том, что умеет xReels. Текст OKI в чате появляется как на печатной машинке.",
        "Под чатом на главном экране появился блок «Возможности xReels»: пролистай вниз и выбери, что делать - видео, картинки, карусели, аватар или голос.",
        "Первый запуск OKI: при первом знакомстве OKI сам ведёт тебя по шагам в чате - подключить аккаунт, добавить соцсети, выбрать, что создать, и разобрать свой ролик.",
      ],
      en: [
        "New chat: the letter «O» in the OKI logo is now the OKI face, with a short note under it about what xReels can do. OKI's chat text appears with a typewriter effect.",
        "A «xReels capabilities» block appeared under the chat on the home screen: scroll down and pick what to do - video, images, carousels, avatar or voice.",
        "OKI first run: when you first meet OKI, it walks you through the steps in chat - connect an account, add socials, pick what to create and review your reel.",
      ],
    },
  },
  {
    version: "1.449",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Чат: убрали плашку голосового разговора и кнопку «Новый чат» сверху. В поле остались микрофон и «Отправить»: нажми микрофон, скажи - текст появится в поле, поправь и отправляй сам.",
        "Левое меню компактнее, поле ввода ниже - в чате больше места для переписки.",
        "OKI ожил: глаза осматриваются и моргают, пока он ждёт, а пока готовит ответ - бегут точки.",
      ],
      en: [
        "Chat: the voice conversation panel and the top «New chat» button are gone. The input keeps a microphone and «Send»: tap the microphone, speak - the text appears in the field, edit it and send it yourself.",
        "The left menu is more compact and the input is lower, so the chat has more room.",
        "OKI feels alive: its eyes look around and blink while it waits, and dots run while it prepares a reply.",
      ],
    },
  },
  {
    version: "1.448",
    date: "2026-12-13",
    bullets: {
      ru: [
        "В истории обновлений запись про «Модули» теперь понятнее описывает подключение своих ключей для видео с аватаром и озвучки.",
      ],
      en: [
        "In the update history, the «Modules» entry now describes connecting your own keys for avatar video and voiceover more clearly.",
      ],
    },
  },
  {
    version: "1.447",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Автопилот публикации» больше не показывается в левом меню - ни на компьютере, ни в меню на телефоне.",
      ],
      en: [
        "«Publishing autopilot» is no longer shown in the left menu - neither on desktop nor in the phone menu.",
      ],
    },
  },
  {
    version: "1.446",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Модули»: подключи свои ключи для видео с аватаром и озвучки - «Добавить ключ» открывает экран подключения.",
        "«Видео с аватаром»: выбери аватар или своё фото, вставь текст, голос, формат, качество и субтитры.",
        "Твои голоса для озвучки доступны в выборе голоса, готовые видео - в «Моём контенте».",
      ],
      en: [
        "«Modules»: connect your own keys for avatar video and voiceover - «Add key» opens the connect screen.",
        "«Avatar video»: pick an avatar or your photo, add the script, voice, format, quality and captions.",
        "Your voiceover voices are available in the voice picker; finished videos appear in «My content».",
      ],
    },
  },
  {
    version: "1.445",
    date: "2026-12-13",
    bullets: {
      ru: ["«Картинки»: подсказка в поле ввода короче и помещается в одну строку на iPhone."],
      en: ["«Images»: the input hint is shorter and fits on one line on iPhone."],
    },
  },
  {
    version: "1.444",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Карусели»: в подписке у каждого слайда может быть свой нарисованный фон под тему - текст ложится сверху и читается на любом фоне.",
        "Пока фоны рисуются, у каждого слайда видна метка «Рисую фон» и общий счётчик готовых.",
        "Скачанные слайды, архив и PDF - уже с фонами.",
      ],
      en: [
        "Carousels: with a subscription every slide can get its own drawn background - the text sits on top and stays readable.",
        "While backgrounds are drawing, each slide shows a progress mark and there is a counter of ready ones.",
        "Downloaded slides, the archive and the PDF include the backgrounds.",
      ],
    },
  },
  {
    version: "1.443",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Генерация видео открыта: опиши идею - пришлю карточку с подробным описанием сцены и ценой.",
        "В карточке - стартовый и конечный кадр, картинки, видео и аудио-референсы, длительность ползунком, формат, качество и звук.",
        "Пока видео снимается, видна заглушка, готовое появляется в ленте с плеером и сохраняется в «Готовый контент».",
      ],
      en: [
        "Video generation is open: describe an idea and get a card with a detailed scene description and price.",
        "The card has start and end frames, image, video and audio references, a duration slider, format, quality and sound.",
        "A placeholder shows while the video renders; the result appears with a player and is saved to your ready content.",
      ],
    },
  },
  {
    version: "1.442",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Картинки»: запрос пишешь как в чате - в ответ карточка с референсом, размером, форматом, количеством и ценой, кнопка «Создать».",
        "Формат подбирается из запроса (9:16, сторис, YouTube, квадрат), появился размер 4K.",
        "Готовые картинки появляются прямо в ленте, по нажатию - просмотр во весь экран со «Скачать» и «Инфо».",
      ],
      en: [
        "«Images»: write the prompt like in a chat - you get a card with a reference, size, format, count and price, and a «Create» button.",
        "The format is picked from the prompt (9:16, stories, YouTube, square); a 4K size is now available.",
        "Finished images appear right in the feed; tap one for a fullscreen view with «Download» and «Info».",
      ],
    },
  },
  {
    version: "1.441",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Карусели» открыты: выбери сценарий, ответь на пару вопросов - и получишь готовые слайды 4:5 с подписью к посту.",
        "Каждый слайд можно скачать и поправить: заголовок, подзаголовок, кнопка, ник, выравнивание и номер слайда.",
        "Готовую карусель можно скачать архивом или PDF, она сохраняется в «Готовый контент» и листается в просмотре.",
      ],
      en: [
        "Carousels are open: pick a scenario, answer a few questions and get ready 4:5 slides with a post caption.",
        "Every slide can be downloaded and edited: title, subtitle, button, username, alignment and slide number.",
        "Download a finished carousel as an archive or PDF; it is saved to Ready content and pages in the viewer.",
      ],
    },
  },
  {
    version: "1.440",
    date: "2026-12-13",
    bullets: {
      ru: [
        "OKI: на телефоне длинные примеры запросов в пустом поле чата переносятся на следующую строку, а не обрезаются.",
      ],
      en: [
        "OKI: on a phone, long example prompts in the empty chat field wrap to the next line instead of being cut off.",
      ],
    },
  },
  {
    version: "1.439",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Мой контент» и вкладка «Производство» всегда открывают «Что создаём?» - раньше после готовой сборки сразу кидало в «Видео с подложкой».",
        "«Картинки» открывают свой редактор с панелью генерации - в нём только картинки.",
        "На экране выбора вида и в «Готовом контенте» панели генерации больше нет.",
      ],
      en: [
        'My content and the Production tab always open "What are we making?" - after a finished build they used to jump straight into Video with backing.',
        "Images open their own editor with a generation panel - images only.",
        "The type picker and Ready content no longer show the generation panel.",
      ],
    },
  },
  {
    version: "1.438",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Мой контент»: сверху две вкладки - «Производство» и «Готовый контент» со счётчиком.",
        "В «Производстве» - «Что создаём?»: пять видов карточками с примерами, внизу панель генерации.",
        "«Готовый контент» - списком со статусами и фильтрами Все, Видео, Картинки, Карусели, Скрытые.",
      ],
      en: [
        "My content: two tabs on top - Production and Ready content with a counter.",
        'Production starts with "What are we making?": five types as cards with examples, the generation panel below.',
        "Ready content is a list with statuses and filters All, Videos, Images, Carousels, Hidden.",
      ],
    },
  },
  {
    version: "1.437",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Мой контент» - главный раздел: всё производство теперь во вкладке «Производство», рядом Все, Картинки, Карусели, Видео и Скрытые.",
        "Пункта «Цех» в меню больше нет: старые ссылки на «Цех» открывают вкладку «Производство».",
        "«В тренде» - отдельный пункт меню в группе «Производство».",
      ],
      en: [
        "My content is now the main section: all production lives in the Production tab next to All, Images, Carousels, Videos and Hidden.",
        "The Workshop menu item is gone: old Workshop links open the Production tab.",
        "Trending is a separate menu item in the Production group.",
      ],
    },
  },
  {
    version: "1.436",
    date: "2026-12-13",
    bullets: {
      ru: [
        "«Цех»: закрытый «Сценарный» с замочком открывает окно-подсказку - для сценарных роликов нужна «Память». Мелкая подсказка под «Простым» убрана.",
        "«Цех»: если без подписки сборка упёрлась в лимит, подписка предлагается окном поверх экрана, а не карточкой внутри «Собери». «Цех»: плашку с текстом можно поставить «Сверху», «По центру» или «Снизу» - чтобы не ложилась на текст, вшитый в видео. Готовый ролик собирается ровно как превью: тот же текст, те же переносы строк, та же позиция, фон и выравнивание.",
        "«Цех»: отдельного шага с черновиками больше нет - превью и есть черновик, «Собрать ролик» сразу запускает сборку.",
      ],
      en: [
        "Workshop: the locked Story reels option with a lock opens a hint - story reels need Memory. The small hint under Simple is gone.",
        "Workshop: when building without a subscription hits the limit, the subscription is offered in a window over the screen instead of a card inside Build. Workshop: the text plate can sit at the Top, Center or Bottom so it does not cover text burned into the video. The finished reel matches the preview: same text, line breaks, position, background and alignment.",
        "Workshop: no separate drafts step - the preview is the draft, Build reel starts the build right away.",
      ],
    },
  },
  {
    version: "1.435",
    date: "2026-12-13",
    bullets: {
      ru: [
        "OKI: «Новый чат» больше не создаёт двойные чаты в списке «Твои чаты», а при смене чата в ленту не попадают сообщения прежнего.",
      ],
      en: [
        'OKI: "New chat" no longer creates double chats in the "Your chats" list, and messages from the previous chat no longer leak into the feed when you switch.',
      ],
    },
  },
  {
    version: "1.434",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Мой контент: убраны плашки «Тут пока пусто...» и «Пока нет подтверждённых роликов...» с кнопкой «Собрать ролики».",
      ],
      en: [
        "My content: removed the «Nothing here yet...» and «No approved reels yet...» cards with the «Make reels» button.",
      ],
    },
  },
  {
    version: "1.433",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Лицо OKI пульсирует в такт голосу: когда OKI говорит, лицо мягко дышит, а пока думает или слушает тебя - три точки подпрыгивают. На главной вместо картинки - живое лицо OKI.",
      ],
      en: [
        "The OKI face now pulses with the voice: it gently breathes while OKI speaks, and the three dots bounce while OKI thinks or listens to you. The home page shows the living OKI face instead of a picture.",
      ],
    },
  },
  {
    version: "1.432",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Обновили оферту и политику конфиденциальности: везде указан адрес xreels.fun, добавлены разделы про акцепт, возвраты, форс-мажор, претензии и споры, согласие на обработку данных и твои права.",
      ],
      en: [
        "We updated the terms of service and the privacy policy: the xreels.fun address everywhere, new sections on acceptance, refunds, force majeure, claims and disputes, consent to data processing and your rights.",
      ],
    },
  },
  {
    version: "1.431",
    date: "2026-12-13",
    bullets: {
      ru: ["OKI: в пустом чате, как только начинаешь печатать, появляется приветствие-подсказка."],
      en: ["OKI: in an empty chat a greeting hint appears as soon as you start typing."],
    },
  },
  {
    version: "1.430",
    date: "2026-12-13",
    bullets: {
      ru: [
        "OKI без подписки показывает понятную подсказку «Чтобы OKI отвечал, оформи подписку» и кнопку «Оформить подписку».",
      ],
      en: [
        "Without a subscription OKI shows a clear hint «To get OKI replies, get a subscription» and a «Get a subscription» button.",
      ],
    },
  },
  {
    version: "1.429",
    date: "2026-12-13",
    bullets: {
      ru: [
        "Кодовые слова: конструктор открывается после подключения Instagram или Facebook, кнопки аккаунтов больше не вылезают за карточку.",
      ],
      en: [
        "Code words: the builder opens once you connect Instagram or Facebook, and the account buttons no longer overflow the card.",
      ],
    },
  },
  {
    version: "1.428",
    date: "2026-12-13",
    bullets: {
      ru: [
        "OKI: несколько чатов. В боковом меню появился список «Твои чаты», а «Новый чат» начинает новый диалог - прежняя переписка сохраняется.",
      ],
      en: [
        "OKI: multiple chats. The sidebar now has a «Your chats» list, and «New chat» starts a new conversation - your earlier chats are kept.",
      ],
    },
  },
  {
    version: "1.427",
    date: "2026-12-12",
    bullets: {
      ru: [
        "Главная страница не прыгает при прокрутке: шрифт грузится заранее и не подменяется на ходу, блок сборки и блок про OKI рисуются плавно, видео играют только когда до них доехал экран.",
      ],
      en: [
        "The home page no longer jumps while you scroll: the font loads up front and is not swapped mid-scroll, the assembly and OKI blocks render smoothly, and videos play only when they come near the screen.",
      ],
    },
  },
  {
    version: "1.426",
    date: "2026-12-12",
    bullets: {
      ru: [
        "MCP-подключение работает на адресе https://xreels.fun/mcp. Если подключаешь xReels через вход в своём ассистенте, действия включены сразу: можно собирать ролики без ручных настроек.",
      ],
      en: [
        "The MCP connection now works at https://xreels.fun/mcp. When you connect xReels by signing in from your assistant, actions are on right away, so you can build reels with no manual setup.",
      ],
    },
  },
  {
    version: "1.425",
    date: "2026-12-12",
    bullets: {
      ru: [
        "Черновики: если «Подтвердить и собрать» не сработало, причина теперь видна на карточке и в панели черновиков. Если на одну подложку уже был ролик, остальные черновики всё равно уйдут в сборку.",
      ],
      en: [
        "Drafts: if «Approve and build» doesn't go through, the reason now shows on the card and in the drafts panel. If a backing already has a reel, the other drafts are still sent to build.",
      ],
    },
  },
  {
    version: "1.424",
    date: "2026-12-12",
    bullets: {
      ru: ["OKI: в Chrome голосовой ответ снова звучит. Раньше звук мог не запускаться совсем."],
      en: [
        "OKI: the voice reply plays again in Chrome. Previously the sound could fail to start at all.",
      ],
    },
  },
  {
    version: "1.423",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: голосовой ответ меньше зависает в Safari. Озвучка стартует сразу, а если звук не пошёл, появляется кнопка «Прослушать». Запись отправляется быстрее и сама повторяется, если сеть подвисла.",
      ],
      en: [
        "OKI: the voice reply hangs less in Safari. Speech starts right away, and if the sound doesn't start, a «Listen» button appears. Your recording uploads faster and retries by itself if the network stalls.",
      ],
    },
  },
  {
    version: "1.422",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: голосовой разговор быстрее понимает, что ты договорил, в том числе при тихом микрофоне в Safari. Ответ больше не задерживается из-за долгой записи.",
      ],
      en: [
        "OKI: voice talk detects the end of your phrase faster, including with a quiet microphone in Safari. The reply is no longer delayed by a long recording.",
      ],
    },
  },
  {
    version: "1.421",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: голосовой разговор надёжнее слышит тебя в Safari и на iPhone. Если речь не слышна 5 секунд, OKI подсказывает проверить микрофон, а распознавание ждёт дольше и один раз повторяет запрос.",
      ],
      en: [
        "OKI: voice talk hears you more reliably in Safari and on iPhone. If no speech is heard for 5 seconds, OKI suggests checking the microphone, and recognition waits longer and retries once.",
      ],
    },
  },
  {
    version: "1.420",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: если голос не распознался или сервер не ответил, в разговоре теперь видно «Голос временно недоступен», а не тишина.",
      ],
      en: [
        "OKI: if speech wasn't recognised or the server didn't answer, the talk now shows «Voice is temporarily unavailable» instead of silence.",
      ],
    },
  },
  {
    version: "1.419",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: живой разговор стабильнее запускается в Safari и на iPhone. Если голос временно недоступен, OKI честно об этом пишет, а пока готовит ответ - показывает «Обрабатываю…».",
      ],
      en: [
        "OKI: live talk starts more reliably in Safari and on iPhone. If the voice is temporarily unavailable, OKI says so, and shows «Processing…» while it prepares a reply.",
      ],
    },
  },
  {
    version: "1.418",
    date: "2026-12-12",
    bullets: {
      ru: [
        "OKI: «Живой разговор» на подписке - говоришь, и OKI отвечает сразу голосом, его можно перебить. Включается в настройках разговора.",
      ],
      en: [
        "OKI: «Live talk» on the subscription - speak and OKI answers right away by voice, and you can interrupt. Turn it on in the talk settings.",
      ],
    },
  },
  {
    version: "1.417",
    date: "2026-12-12",
    bullets: {
      ru: [
        "Голос OKI: новый мужской голос по умолчанию, чуть быстрее и живее. Если он недоступен - звучит прежний голос, озвучка не пропадает.",
      ],
      en: [
        "OKI voice: a new default male voice, a bit faster and livelier. If it is unavailable, the previous voice plays, so voicing never drops.",
      ],
    },
  },
  {
    version: "1.416",
    date: "2026-12-12",
    bullets: {
      ru: [
        "Голос OKI: собственный голос OKI держит связь стабильнее - сервер голоса сам сообщает сайту свой новый адрес.",
      ],
      en: [
        "OKI voice: OKI's own voice stays connected more reliably - the voice server reports its new address to the site itself.",
      ],
    },
  },
  {
    version: "1.415",
    date: "2026-12-12",
    bullets: {
      ru: [
        "Голос OKI: короткие ответы теперь можно озвучивать новым собственным голосом OKI. Если он не отвечает вовремя - звучит привычный голос, озвучка не пропадает.",
      ],
      en: [
        "OKI voice: short replies can now be spoken in OKI's new own voice. If it does not answer in time, the usual voice plays, so voicing never drops.",
      ],
    },
  },
  {
    version: "1.414",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Лендинг, блок про автопилот: хуки и подложки теперь летят к машине xReels на одной линии.",
      ],
      en: [
        "Landing, autopilot block: hooks and backgrounds now fly to the xReels machine along one line.",
      ],
    },
  },
  {
    version: "1.413",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Лендинг на телефоне: бегущая строка с продуктами теперь точно от левого до правого края экрана, без зазоров по бокам.",
      ],
      en: [
        "Landing on phone: the product ticker now runs exactly from the left to the right edge of the screen, with no gaps at the sides.",
      ],
    },
  },
  {
    version: "1.412",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Главная: всё содержимое первого экрана - заголовок, подзаголовок, переключатель и кнопка «Начать бесплатно» - теперь выровнено по центру на телефоне и на компьютере",
      ],
      en: [
        "Home: everything on the first screen - the title, subtitle, toggle and the Start for free button - is now centred on phone and desktop",
      ],
    },
  },
  {
    version: "1.411",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Раздел «Разбор аккаунта» теперь называется «Память»: что OKI знает о тебе и твоём аккаунте.",
        "В «Памяти» - портрет из пяти блоков: кто ты, аудитория и её боли, голос, подход и запреты, правила общения. Его можно править в одном поле до 10 000 символов и сохранить.",
        "OKI использует портрет в каждом ответе, текстом и голосом. Пройти заново можно кнопкой «Пройти заново» в том же разделе.",
      ],
      en: [
        "The Unpacking section is now called Memory: what OKI knows about you and your account.",
        "Memory holds a five-block portrait: who you are, audience and its pains, voice, approach and taboos, how to talk. Edit it in one field of up to 10,000 characters and save.",
        "OKI uses the portrait in every answer, text and voice. You can start over with the Start over button in the same section.",
      ],
    },
  },
  {
    version: "1.410",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Лендинг, блок про автопилот: хуки и подложки теперь видны на всём пути до машины xReels, а не только в щелях между плитками.",
        "Лендинг на телефоне: бегущая строка с продуктами доходит до правого края экрана.",
      ],
      en: [
        "Landing, autopilot block: hooks and backgrounds are now visible along the whole path to the xReels machine, not only in the gaps between tiles.",
        "Landing on phone: the product ticker now reaches the right edge of the screen.",
      ],
    },
  },
  {
    version: "1.409",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI теперь живой: белый круг с глазами, которые смотрят по сторонам и моргают, а когда OKI слушает или думает - круг перетекает в три точки с бегущей волной",
      ],
      en: [
        "OKI is alive now: a white face with eyes that look around and blink; while OKI listens or thinks the face melts into three dots with a travelling wave",
      ],
    },
  },
  {
    version: "1.408",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI теперь помнит тебя: что ты рассказываешь о себе в чате - нишу, стиль, цели, что нравится и что нет - он учитывает в любом новом чате и в голосе.",
        "В «Мой аккаунт» появился блок «Что OKI помнит обо мне»: там видно, что он знает, и любой факт можно удалить.",
      ],
      en: [
        "OKI now remembers you: what you tell him about yourself in chat - your niche, style, goals, likes and dislikes - he uses in any new chat and in voice.",
        "My account has a new block, What OKI remembers about me: see what he knows and delete any fact.",
      ],
    },
  },
  {
    version: "1.407",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Модули» снова отдельный раздел: пункт «Модули» есть в боковой панели и в меню профиля, а из окна «Мой аккаунт» блок «Модули» убран. «Добавить ключ» в «Модулях» открывает экран подключения аккаунтов, «назад» оттуда и с прямой ссылки возвращает в «Модули». Из нового чата «назад» по-прежнему возвращает в чат",
      ],
      en: [
        "Modules is a separate section again: the Modules item is in the sidebar and in the profile menu, and the Modules block is removed from the My account window. Add key in Modules opens the account connection screen, and back from there or from a direct link returns to Modules. From a new chat, back still returns to the chat",
      ],
    },
  },
  {
    version: "1.406",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Вход больше не слетает: «Выйти» закрывает сессию только на этом устройстве и не выкидывает тебя на других устройствах.",
      ],
      en: [
        "You no longer get signed out by surprise: Sign out now ends the session only on this device and does not sign you out on your other devices.",
      ],
    },
  },
  {
    version: "1.405",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Разбор аккаунта»: профиль больше не пропадает после нормального ответа OKI - если пункты не сошлись с твоими ответами, они подбираются заново, а при сбое связи сборка сама повторяется один раз",
      ],
      en: [
        "Unpacking: your profile no longer disappears after a normal OKI reply - items that do not match your answers are re-matched, and a connection hiccup is retried once automatically",
      ],
    },
  },
  {
    version: "1.404",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Экран подключения аккаунтов, открытый из нового чата OKI по кнопке «Подключи аккаунт», больше не подписан «Модули»: кнопка «назад» там называется «Назад» и возвращает в этот чат. «Модули» остаются в окне «Мой аккаунт»",
      ],
      en: [
        "The account connection screen opened from a new OKI chat with Connect account is no longer labeled Modules: its back button is called Back and returns to that chat. Modules stay in the My account window",
      ],
    },
  },
  {
    version: "1.403",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Пригласи друга»: тебе 20% с первой оплаты подписки друга (318 ₽ с 1590 ₽), с продлений начислений нет",
        "Начисление 14 дней на удержании, потом становится доступным; видно переходы, регистрации, оплаты и статус каждого начисления",
        "Защита от накруток: своя ссылка на себя, второй аккаунт и массовые регистрации не засчитываются, подозрительное уходит на проверку",
      ],
      en: [
        "Invite a friend: you get 20% of your friend's first subscription payment (318 ₽ from 1590 ₽), renewals don't count",
        "A reward is on hold for 14 days, then becomes available; you see visits, sign-ups, payments and the status of each reward",
        "Fraud protection: your own link on yourself, second accounts and mass sign-ups don't count, suspicious ones go to review",
      ],
    },
  },
  {
    version: "1.402",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Внизу меню теперь виден твой баланс кредитов на месяц. По нажатию - остаток, сколько израсходовано и на сколько каруселей, видео, разборов и ответов OKI его хватит",
      ],
      en: [
        "Your monthly credit balance is now shown at the bottom of the menu. Tap it to see what's left, what's used and how many carousels, videos, reviews and OKI answers it covers",
      ],
    },
  },
  {
    version: "1.401",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Главная: на первом экране вместо картинки с OKI мягкий серый градиент по центру",
        "Главная: схема сборки «Хуки / Подложки / Готовые рилс» стала крупнее и почти во всю ширину экрана, текст в карточках и превью рилс читаются; каждый блок занимает один экран без прокрутки",
      ],
      en: [
        "Home: the first screen shows a soft grey gradient in the centre instead of the OKI picture",
        "Home: the Hooks / Clips / Ready Reels assembly diagram is larger and almost full width, card text and reel previews are readable; every block fits one screen without scrolling",
      ],
    },
  },
  {
    version: "1.400",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Мой контент»: картинки, видео и аватары генерируются по-настоящему - готовый файл появляется в ленте сам",
        "Генерация доступна на подписке, до 10 в сутки",
      ],
      en: [
        "My content: images, videos and avatars are generated for real - the finished file shows up in the feed by itself",
        "Generation is part of the subscription, up to 10 per day",
      ],
    },
  },
  {
    version: "1.399",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Телефон: панель генерации в «Моём контенте» стоит вплотную к низу экрана и когда роликов мало или ещё нет",
      ],
      en: [
        "Phone: the generation panel in My content sits flush with the bottom of the screen even when there are few or no reels",
      ],
    },
  },
  {
    version: "1.398",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: сценарные тексты пишутся надёжнее - слишком длинный абзац сокращается сам, лишние отказы по похожим оборотам убраны, больше попыток",
      ],
      en: [
        "Workshop: scenario texts are written more reliably - an overlong paragraph is trimmed automatically, false rejects on common phrases are gone, more attempts",
      ],
    },
  },
  {
    version: "1.397",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Основной адрес сайта теперь xreels.fun: подключение соцсетей и подтверждение почты работают на xreels.fun, canonical и превью ссылок ведут на xreels.fun",
      ],
      en: [
        "The main site address is now xreels.fun: social account connection and email confirmation work on xreels.fun, canonical and link previews point to xreels.fun",
      ],
    },
  },
  {
    version: "1.396",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Кнопка «назад» на странице подключения аккаунтов возвращает туда, откуда ты пришёл: из нового чата OKI - обратно в этот чат, из «Модулей» в «Моём аккаунте» - обратно в «Модули». Кнопка «назад» браузера и свайп работают так же",
      ],
      en: [
        "The back button on the account connection page returns you to where you came from: from a new OKI chat back to that chat, from Modules in My account back to Modules. The browser back button and swipe work the same way",
      ],
    },
  },
  {
    version: "1.395",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: тексты для сценарных роликов снова пишутся - исправлена ошибка «Не получилось написать сценарии», из-за которой генерация обрывалась на обычных оборотах вроде «а на следующий день»",
      ],
      en: [
        "Workshop: scenario texts are written again - fixed the «Could not write scenarios» error that cut generation off on common phrases like «the next day»",
      ],
    },
  },
  {
    version: "1.394",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Телефон: панель генерации в «Моём контенте» и кнопки «Цеха» стали компактнее и стоят вплотную к низу экрана",
        "Панель генерации сворачивается при прокрутке вниз и по тапу на ручку - остаются промпт и нижняя строка с кнопками; разворачивается тапом или прокруткой вверх",
      ],
      en: [
        "Phone: the generation panel in My content and the Workshop buttons are more compact and sit flush with the bottom of the screen",
        "The generation panel collapses when you scroll down or tap the handle - the prompt and the bottom button row stay; tap it or scroll up to expand",
      ],
    },
  },
  {
    version: "1.393",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: на превью текста можно выбрать фон - без фона, полупрозрачная или плотная плашка - и выравнивание: слева, по центру или справа",
        "«Цех»: в готовом видео пока прежний вид текста, выбор виден на превью",
      ],
      en: [
        "Workshop: on the text preview you can pick the background - none, semi-transparent or solid plate - and alignment: left, center or right",
        "Workshop: the finished video still uses the previous text look; your choice shows on the preview",
      ],
    },
  },
  {
    version: "1.392",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: если сборку нельзя начать (например, не пройден «Разбор аккаунта»), ролик не застревает в «Производится», а возвращается к черновикам с понятной ошибкой",
      ],
      en: [
        "Workshop: if a build cannot start (for example, Unpacking is not done), the reel no longer sticks in «In production» and goes back to drafts with a clear error",
      ],
    },
  },
  {
    version: "1.391",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: сборка не обрывается при перезагрузке страницы - после нажатия «Собрать» ролик находится в базе и доезжает до сборки сам, прогресс виден после обновления",
        "«Цех»: если сборка зависла или не получилась, ролик помечается «Не собралось» с кнопкой «Собрать заново» - видео и текст не пропадают",
      ],
      en: [
        "Workshop: a build no longer breaks when you reload the page - after you press Build the reel is saved and finishes on its own, progress is visible after a refresh",
        "Workshop: a stuck or failed build is marked «Build failed» with a «Build again» button - your clip and text are kept",
      ],
    },
  },
  {
    version: "1.390",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: тумблер «Сделать со всеми подложками» теперь стоит прямо под блоком подложек",
        "«Цех»: включённый режим «со всеми подложками» виден сразу, берутся все загруженные подложки",
      ],
      en: [
        "Workshop: the «Use all backings» toggle now sits right under the backings block",
        "Workshop: when «use all backings» is on it is clearly visible, and every uploaded backing is used",
      ],
    },
  },
  {
    version: "1.389",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Разбор аккаунта»: профиль собирается, даже если ответы очень короткие - вместо ошибки «Не получилось собрать профиль» берутся твои слова с пометкой «[уточнить]»",
      ],
      en: [
        "Unpacking: the profile is built even from very short answers - instead of an error it uses your own words marked as to-clarify",
      ],
    },
  },
  {
    version: "1.388",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Чат OKI: поле ввода по центру только на пустом чате, с сообщениями всегда внизу и не перекрывает переписку",
        "Разбор аккаунта: ошибка «Не получилось собрать профиль» стоит после вопросов, а не над приветствием OKI",
        "Разбор аккаунта: лента не дёргается при прокрутке - сама прокручивается вниз, только если ты уже у низа",
      ],
      en: [
        "OKI chat: the input is centered only in an empty chat; with messages it stays at the bottom and never covers them",
        "Unpacking: the «could not build the profile» error now appears after the questions, not above OKI's greeting",
        "Unpacking: the feed no longer jumps while you scroll - it auto-scrolls only when you are already at the bottom",
      ],
    },
  },
  {
    version: "1.387",
    date: "2026-12-11",
    bullets: {
      ru: ["Голосовая панель OKI: у шестерёнки нет всплывающей подсказки поверх кнопки микрофона"],
      en: ["OKI voice panel: the gear no longer shows a tooltip over the mic button"],
    },
  },
  {
    version: "1.386",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI теперь подписан «контент-ассистент» - на главной и на стартовом экране чата",
        "Бегущая строка на главной показывает всю продуктовую линейку xReels",
      ],
      en: [
        "OKI is now described as a “content assistant” - on the home page and on the chat start screen",
        "The running line on the home page shows the full xReels product line",
      ],
    },
  },
  {
    version: "1.385",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Чат OKI открывается без скачков: сразу на последнем сообщении, без промежуточного стартового экрана и прокрутки сверху вниз; поле ввода не сдвигается, на телефоне клавиатура не выезжает сама после ответа",
        "Поле ввода OKI плавно переезжает из центра вниз и обратно у самого верха ленты",
        "Голосовая панель OKI не перекрывает заголовок, настройки разговора - шестерёнка в самой панели вместо отдельной строки с «⋯»",
      ],
      en: [
        "OKI chat opens without jumps: right at the latest message, with no interim start screen or top-to-bottom scroll; the input stays put and on phones the keyboard no longer pops up by itself after a reply",
        "The OKI input glides from the center to the bottom and back at the top of the feed",
        "The OKI voice panel no longer covers the title; call settings are a gear in the panel instead of a separate «⋯» row",
      ],
    },
  },
  {
    version: "1.384",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех»: сценарии, «Другой текст», хуки, заголовки и описания снова собираются; «Разбор аккаунта» и разбор профиля снова отвечают; голосовые в Telegram распознаются",
      ],
      en: [
        "Workshop: scenarios, «Other text», hooks, titles and captions are generated again; unpacking and profile scan answer again; Telegram voice notes are recognized",
      ],
    },
  },
  {
    version: "1.383",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Голос OKI: в голосовом разговоре OKI отвечает вслух сразу, без поиска переключателя озвучки (выключить можно там же)",
      ],
      en: [
        "OKI voice: in a voice conversation OKI answers out loud right away (you can still turn it off with the speak toggle)",
      ],
    },
  },
  {
    version: "1.382",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI: подписчики снова получают полные ответы в чате и голосом, а не короткую подсказку",
      ],
      en: ["OKI: subscribers get full answers in chat and by voice again instead of a short hint"],
    },
  },
  {
    version: "1.381",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI снова отвечает по-настоящему в чате и голосом - для тех, у кого активна подписка; без подписки - карточка «это на подписке»",
      ],
      en: [
        "OKI gives real answers again in chat and by voice for active subscribers; without a subscription it shows the subscription card",
      ],
    },
  },
  {
    version: "1.380",
    date: "2026-12-11",
    bullets: {
      ru: ["Боковое меню при высоте окна 700: «MCP-подключение» видно целиком"],
      en: ["Side menu at a 700 px window height: MCP connection is fully visible"],
    },
  },
  {
    version: "1.379",
    date: "2026-12-11",
    bullets: {
      ru: ["Боковое меню на низком экране компьютера: все пункты видны и при высоте окна 700"],
      en: [
        "Side menu on short computer screens: all items are visible even at a 700 px window height",
      ],
    },
  },
  {
    version: "1.378",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Мой контент» на телефоне: панель генерации во всю ширину, крупные плитки референсов, настройки под кнопкой-шестерёнкой",
        "На телефоне выбор в панели генерации больше не поднимает клавиатуру - она появляется только по тапу в поле ввода",
        "Чат на телефоне держит ленту на последнем сообщении, когда выезжает клавиатура",
      ],
      en: [
        "My content on phones: full-width generation panel, large reference tiles, settings behind a gear button",
        "On phones, choosing settings or references no longer opens the keyboard - it opens only when you tap the input",
        "The chat on phones keeps the feed on the latest message when the keyboard slides up",
      ],
    },
  },
  {
    version: "1.377",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Боковое меню на невысоком экране компьютера стало компактнее: все пункты, включая «MCP-подключение», видны сразу",
      ],
      en: [
        "The side menu on shorter computer screens is more compact: all items, including MCP connection, are visible at once",
      ],
    },
  },
  {
    version: "1.376",
    date: "2026-12-11",
    bullets: {
      ru: ["«Цех»: подсказка «Выбери видео» больше не закрывает текст хука в превью"],
      en: ["Workshop: the «Pick a video» hint no longer covers the hook text in the preview"],
    },
  },
  {
    version: "1.375",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Новый вид чата с OKI: заголовок «OKI - контент-ассистент», широкое поле ввода с микрофоном и кнопкой голоса, плашка OKI сверху",
        "Разбор аккаунта можно пройти прямо в чате: вопросы по одному, ответы кнопками или текстом, профиль сохраняется как раньше",
        "Без подписки OKI отвечает карточкой с кнопкой «Выбрать подписку»",
      ],
      en: [
        "A new look for the OKI chat: the title «OKI - content assistant», a wide input with a microphone and a voice button, the OKI badge on top",
        "You can now do the unpacking right in the chat: one question at a time, answer with buttons or text, the profile is saved as before",
        "Without a subscription OKI replies with a card and a «Choose a subscription» button",
      ],
    },
  },
  {
    version: "1.374",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Главная страница на телефоне: первый экран с крупным OKI справа и заголовком «OKI - контент-ассистент», крупный текст, каждый блок ровно в один экран",
      ],
      en: [
        "Home page on phones: a first screen with a big OKI on the right and the title “OKI - content assistant”, larger text, every block fits exactly one screen",
      ],
    },
  },
  {
    version: "1.373",
    date: "2026-12-11",
    bullets: {
      ru: [
        "OKI: в панели разговора три кнопки - микрофон, чат и красная «завершить», аватар слева показывает, что OKI слушает или говорит",
        "Настройки голоса (выбор голоса, звук ответов) и «Новый чат» теперь в меню «⋯» в шапке чата",
      ],
      en: [
        "OKI: the call panel now has three buttons - microphone, chat and the red end button; the avatar on the left shows when OKI is listening or speaking",
        "Voice settings (voice choice, reply sound) and New chat are now in the ⋯ menu in the chat header",
      ],
    },
  },
  {
    version: "1.372",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Модули» теперь только в одном месте - в блоке «Модули» окна «Мой аккаунт». Старая ссылка на отдельный раздел «Модули» открывает это окно",
        "В «Моём аккаунте» почта показана один раз, в «Почте для входа»",
      ],
      en: [
        "Modules now live in one place only - the Modules block in My account. The old link to the separate Modules section opens this window",
        "In My account the email is shown once, under Sign-in email",
      ],
    },
  },
  {
    version: "1.371",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Кнопка «Войти в xReels» из письма открывает кабинет, а не главную; если ссылка устарела, ты попадёшь на вход с подсказкой",
        "Ссылка с кодом из письма сразу открывает кабинет, код не остаётся в адресной строке",
      ],
      en: [
        "The «Войти в xReels» button in the email opens your account instead of the home page; if the link has expired you land on sign-in with a hint",
        "The link with the code from the email opens your account right away, and the code does not stay in the address bar",
      ],
    },
  },
  {
    version: "1.370",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Цех» в два шага: загрузи видео и нажми «Собрать», по центру - живое превью ролика",
        "Тип хука одной кнопкой: «Простой» или «Сценарный» - превью меняется сразу",
        "В чате OKI принимает видео, предлагает хуки, показывает превью и собирает ролик - это тот же проект, что и в «Цехе»",
      ],
      en: [
        "The Workshop in two steps: upload a video and press «Build», with a live reel preview in the middle",
        "Hook type in one tap: «Simple» or «Story» - the preview updates right away",
        "In the chat OKI takes a video, suggests hooks, shows the preview and builds the reel - the same project as in the Workshop",
      ],
    },
  },
  {
    version: "1.369",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«MCP-подключение»: у каждого ключа переключатель «Действия» - он разрешает сборку и хуки, если есть право записи на раздел",
        "У нового ключа действия выключены, у созданных раньше ключей включены; переключатель можно менять в любой момент",
      ],
      en: [
        "MCP connection: each key has an Actions switch that allows builds and hooks if the key has write access to the section",
        "New keys start with actions off, earlier keys have them on; you can change the switch at any time",
      ],
    },
  },
  {
    version: "1.367",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«Библиотека» стала разделом «Мой контент»: вкладки «Все», «Картинки», «Карусели», «Видео» и «Скрытые», подтверждённые ролики - во вкладке «Видео»",
        "Внизу раздела - поле генерации картинок, видео и аватара: размер, соотношение сторон, количество и референсы. Сама генерация скоро подключится",
      ],
      en: [
        "Library is now My content: tabs All, Images, Carousels, Videos and Hidden, approved reels are in Videos",
        "A field at the bottom to generate images, videos and avatars: size, aspect ratio, count and references. Generation itself is coming soon",
      ],
    },
  },
  {
    version: "1.366",
    date: "2026-12-11",
    bullets: {
      ru: [
        "«MCP-подключение»: ключ создаётся в окне с правами по разделам (чтение и запись отдельно) и сроком действия, ключ показываем один раз",
        "В списке ключей видно права, срок и когда ключ использовался; пошаговые инструкции для популярных ассистентов и редакторов кода",
        "Через MCP пока работает только чтение: сборка, генерация и публикации выключены",
      ],
      en: [
        "MCP connection: create a key in a dialog with per-section access (read and write separately) and an expiry, the key is shown once",
        "The key list shows access, expiry and last use; step-by-step setup for popular assistants and code editors",
        "Over MCP only reading works for now: builds, generation and publishing are off",
      ],
    },
  },
  {
    version: "1.364",
    date: "2026-12-11",
    bullets: {
      ru: ["«Модули» убраны из меню кабинета: они остаются в настройках, в блоке «Модули»"],
      en: ["Modules removed from the cabinet menu: they stay in Settings, in the Modules block"],
    },
  },
  {
    version: "1.363",
    date: "2026-12-11",
    bullets: {
      ru: ["Переключатель «Автопилот» на главной странице теперь открывает регистрацию"],
      en: ["The Autopilot switch on the home page now opens sign-up"],
    },
  },
  {
    version: "1.362",
    date: "2026-12-11",
    bullets: {
      ru: ["Вход по коду: поле принимает код из письма любой длины, в том числе из 8 цифр"],
      en: [
        "Sign-in by code: the field now accepts a code of any length from the email, including 8 digits",
      ],
    },
  },
  {
    version: "1.361",
    date: "2026-12-11",
    bullets: {
      ru: [
        "Вход и регистрация без пароля: напиши почту, получи код в письме и введи его",
        "В письме с кодом есть и ссылка - можно войти по ней",
      ],
      en: [
        "Sign-in and sign-up without a password: enter your email, get a code in the email and type it in",
        "The email with the code also has a link - you can sign in with it",
      ],
    },
  },
  {
    version: "1.360",
    date: "2026-12-08",
    bullets: {
      ru: ["Исправлена ошибка загрузки сайта и кабинета"],
      en: ["Fixed a loading error affecting the website and cabinet"],
    },
  },
  {
    version: "1.359",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Сигналы начала и конца голосового режима OKI звучат всегда, даже если «Звук» в меню панели выключен",
      ],
      en: [
        "The OKI voice mode start and end chimes now always play, even when Sound in the panel menu is off",
      ],
    },
  },
  {
    version: "1.358",
    date: "2026-12-08",
    bullets: {
      ru: ["Разбор аккаунта: уточняющий вопрос OKI теперь всегда заканчивается знаком вопроса"],
      en: ["Unpacking: OKI's follow-up question now always ends with a question mark"],
    },
  },
  {
    version: "1.357",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Разбор аккаунта: когда идём к следующему вопросу, OKI коротко реагирует на ответ без своего вопроса - спрашивает только следующий вопрос",
      ],
      en: [
        "Unpacking: when moving to the next question, OKI reacts briefly without asking its own question - only the next question asks something",
      ],
    },
  },
  {
    version: "1.356",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Голосовой режим OKI теперь начинается с короткого сигнала «пип-пип» вверх, а при завершении звучит сигнал вниз",
      ],
      en: ["OKI voice mode now starts with a short rising beep and ends with a falling one"],
    },
  },
  {
    version: "1.355",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Разбор аккаунта: если вместо ответа спросить OKI «что делаем?», он объяснит, что делаем сейчас, и повторит тот же вопрос - реплика не засчитается ответом",
      ],
      en: [
        'Unpacking: if you ask OKI "what are we doing?" instead of answering, it explains the current step and repeats the same question - the message is not counted as an answer',
      ],
    },
  },
  {
    version: "1.354",
    date: "2026-12-08",
    bullets: {
      ru: ["Подготовлен блок отзывов для статей (пока выключен)"],
      en: ["Prepared a reviews block for articles (currently turned off)"],
    },
  },
  {
    version: "1.353",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Голос OKI: красная кнопка сразу обрывает речь, убрали лишний кружок при записи, а микрофон стал переключателем (выкл/вкл) и не завершает разговор",
        "Новый голос OKI по умолчанию, и OKI лучше слышит тебя: не реагирует на «А?» и вздохи, ждёт паузу подольше и правильно понимает своё имя и xReels",
        "Открытая панель OKI лежит поверх страницы и ничего под ней не двигает",
      ],
      en: [
        "OKI voice: the red button stops speech instantly, the extra spinner is gone, and the mic is now a mute toggle that does not end the call",
        'New default OKI voice, and OKI hears you better: it ignores "Uh?" and breaths, waits a bit longer for a pause and correctly understands its name and xReels',
        "The open OKI panel sits on top of the page and does not move anything beneath it",
      ],
    },
  },
  {
    version: "1.352",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Голос OKI теперь по умолчанию работает на нашем собственном сервере, запасной вариант включается сам при сбое",
      ],
      en: [
        "OKI voice now runs on our own speech server by default, with an automatic backup if it fails",
      ],
    },
  },
  {
    version: "1.351",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Голос OKI может работать на нашем собственном сервере озвучки и распознавания речи, а при сбое сам переключается на запасной вариант без пауз",
      ],
      en: [
        "OKI voice can now run on our own speech server, and switches to the backup automatically if it fails",
      ],
    },
  },
  {
    version: "1.350",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Модуль автопостинга: теперь подключается своим ключом - вставь его в модуле, и аккаунты подключаются в твой аккаунт сервиса",
        "Без ключа кнопки подключения аккаунтов неактивны, рядом подсказка и ссылка, где взять ключ",
      ],
      en: [
        "Autoposting module now works with your own key: paste it in the module and your accounts connect to your own service account",
        "Without a key the connect buttons are disabled, with a hint and a link to where to get the key",
      ],
    },
  },
  {
    version: "1.349",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Исправлена ошибка: при подключённых соцсетях кабинет мог не открываться на экране «Что-то пошло не так»",
      ],
      en: [
        "Fixed a bug: with connected social accounts the cabinet could show a generic error screen instead of opening",
      ],
    },
  },
  {
    version: "1.348",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Модуль автопостинга в «Модулях»: на карточке - кружки подключённых соцсетей, по клику открывается вкладка с аккаунтами (полные имена, дата подключения, «Отключить») и кнопкой «Подключить дополнительный аккаунт»",
        "Раздел «Социальные сети» убран из настроек: подключение и отключение аккаунтов теперь в модуле автопостинга, старые ссылки ведут туда же",
      ],
      en: [
        "Autoposting module: the card shows circles of connected social networks, a click opens a tab with accounts (full names, connection date, Disconnect) and a Connect another account button",
        "The Social networks section is removed from settings: connecting and disconnecting accounts now lives in the autoposting module, old links lead there",
      ],
    },
  },
  {
    version: "1.347",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Письма для подтверждения почты, входа по ссылке, сброса пароля и других действий с аккаунтом теперь приходят на русском от xReels",
      ],
      en: [
        "Emails for confirming your address, signing in with a link, resetting your password and other account actions now come in Russian from xReels",
      ],
    },
  },
  {
    version: "1.346",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Письма для подтверждения почты, входа по ссылке, сброса пароля и других действий с аккаунтом теперь оформлены в стиле xReels",
      ],
      en: [
        "Emails for confirming your address, signing in with a link, resetting your password and other account actions now use the xReels style",
      ],
    },
  },
  {
    version: "1.345",
    date: "2026-12-08",
    bullets: {
      ru: [
        "В «Цехе» кнопка «Собрать предварительно ролики» (в том числе в сценарном режиме) теперь называется «Сгенерировать хуки»",
      ],
      en: [
        "In the Workshop the «Make drafts» button (including story mode) is now called «Generate hooks»",
      ],
    },
  },
  {
    version: "1.344",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Главная, листание по блокам: на телефоне плотные блоки (OKI, галерея, шаги, мемы и другие) помещаются в один экран без мелкого текста, в блоке галереи убран дубль кнопки «Начать бесплатно» сверху, на компьютере галерея - ровно один экран; быстрые повторные нажатия пробела листают по одному блоку за нажатие",
      ],
      en: [
        "Home page, block-by-block scrolling: on a phone, dense sections (OKI, gallery, steps, memes and others) fit one screen without tiny text, the duplicate top Start free button in the gallery is removed, on desktop the gallery is exactly one screen; fast repeated Space presses move one section per press",
      ],
    },
  },
  {
    version: "1.343",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Главная страница теперь листается по блокам: сбоку полоски-индикаторы, пробел переходит к следующему блоку, на телефоне один блок - один экран. Первый экран получил ту же подложку, что у стартового экрана «Чата»",
      ],
      en: [
        "The home page now flips block by block: side indicator bars, Space jumps to the next section, and on a phone one section is one screen. The first screen uses the same background as the Chat start screen",
      ],
    },
  },
  {
    version: "1.342",
    date: "2026-12-08",
    bullets: {
      ru: [
        "«Модули»: подключение аккаунтов соцсетей теперь работает по-настоящему. Нажми «Подключить аккаунт», выбери Instagram, TikTok или Facebook, войди в новом окне - и аккаунт появится в списке. Там же можно добавить ещё один аккаунт или отключить. YouTube пока «Скоро»",
      ],
      en: [
        "Modules: connecting social accounts now works for real. Tap Connect account, pick Instagram, TikTok or Facebook, log in in the new window and the account shows up in the list. You can also add another account or disconnect there. YouTube is coming soon",
      ],
    },
  },
  {
    version: "1.341",
    date: "2026-12-08",
    bullets: {
      ru: [
        "OKI: на стартовом экране «Чата» панель звонка стоит под строкой аккаунта и не закрывает логотип «xReels.», шумовые пометки распознавания в звёздочках тоже убираются",
      ],
      en: [
        "OKI: on the Chat start screen the call panel sits below the account row and does not cover the «xReels.» logo; asterisked noise tags are filtered too",
      ],
    },
  },
  {
    version: "1.340",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Новая иконка сайта: логотип «xReels.» вместо «Хитрые Reels.» на ярлыке «На экран Домой» и в приложении",
      ],
      en: [
        "New site icon: the «xReels.» logo instead of «Хитрые Reels.» on the home-screen shortcut and in the app",
      ],
    },
  },
  {
    version: "1.339",
    date: "2026-12-08",
    bullets: {
      ru: [
        "На стартовом экране «Чата» в чёрном блоке «Подписка xReels» теперь тоже видна скидка 50%: зачёркнутая цена 3 180 ₽, бейдж «скидка 50%» и «Цена действует в декабре»",
      ],
      en: [
        "On the Chat start screen, the black «xReels subscription» block now shows the 50% discount too: a crossed-out price, a «50% off» badge and «Price valid in December»",
      ],
    },
  },
  {
    version: "1.338",
    date: "2026-12-08",
    bullets: {
      ru: [
        "В «Разборе аккаунта» теперь два шага - интервью и профиль. После профиля ведём в «Цех»: там на подложках пишутся тексты и собираются ролики",
        "В начале «Чата» и «Разбора аккаунта» подсказываем порядок: сначала разбор аккаунта, потом подложки. Если после разбора аккаунта подложек долго нет, OKI мягко напомнит про них в «Чате» - не раньше чем через сутки и не чаще раза в 3 дня",
      ],
      en: [
        "Unpacking now has two steps - the interview and the profile. After the profile we lead you to the Workshop, where texts are written and reels are built on your backing videos",
        "At the start of Chat and Unpacking we hint at the order: first unpacking, then backing videos. If there are still no backing videos long after unpacking, OKI gently reminds you in Chat - no earlier than a day later and no more than once every 3 days",
      ],
    },
  },
  {
    version: "1.337",
    date: "2026-12-08",
    bullets: {
      ru: [
        "«Чат»: кнопка с искрой открывает выбор помощника - «Смарт-режим» сам подбирает лучший вариант, выбор запоминается в твоём аккаунте",
      ],
      en: [
        "Chat: the sparkle button opens the assistant picker - Smart mode picks the best option for you, and your choice is saved to your account",
      ],
    },
  },
  {
    version: "1.336",
    date: "2026-12-08",
    bullets: {
      ru: [
        "В «Модулях» подготовили макет подключения аккаунта для просмотра по специальной ссылке - в обычном разделе пока ничего не меняется",
      ],
      en: [
        "In Modules, a draft of account connection is ready for review via a special link - the regular section stays the same for now",
      ],
    },
  },
  {
    version: "1.335",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Разбор аккаунта: вернули прежний первый вопрос «…сколько лет уже в этом…» - правило про возраст и вес из 1.333 отменено",
      ],
      en: [
        "Unpacking: the previous first question is back - the age and weight rule from 1.333 was rolled back",
      ],
    },
  },
  {
    version: "1.334",
    date: "2026-12-08",
    bullets: {
      ru: ["В «Цехе» кнопка «Подобрать хуки» теперь называется «Сгенерировать хуки»"],
      en: ["In the Workshop, the «Pick hooks» button is now called «Generate hooks»"],
    },
  },
  {
    version: "1.333",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Разбор аккаунта: OKI больше не спрашивает про твой возраст и вес - ни в быстрых, ни в подробных вопросах",
      ],
      en: [
        "Unpacking: OKI no longer asks about your age or weight - in either the quick or the detailed questions",
      ],
    },
  },
  {
    version: "1.332",
    date: "2026-12-08",
    bullets: {
      ru: [
        "В поле ввода на стартовом экране «Чата» снова печатаются по буквам примеры запросов - подсказка останавливается, когда ты ставишь курсор в поле или начинаешь писать",
      ],
      en: [
        "The input on the Chat start screen again types example requests letter by letter - the hint stops when you put the cursor in the field or start typing",
      ],
    },
  },
  {
    version: "1.331",
    date: "2026-12-08",
    bullets: {
      ru: [
        "«Подключить MCP»: у уже подключённого ассистента в шагах больше нет кнопки создания ключа и ссылки на его настройки - остаются инструкция и статус",
      ],
      en: [
        "Connect MCP: for an already connected assistant the steps no longer show the key button or the settings link - instructions and status stay",
      ],
    },
  },
  {
    version: "1.330",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Меню кабинета больше не прыгает при переключении разделов: список разделов не прокручивается от клика, а логотип «xReels.» в шторке на телефоне стоит там же, где в шапке",
      ],
      en: [
        "The cabinet menu no longer jumps when switching sections: clicking no longer scrolls the section list, and the «xReels.» logo in the phone drawer sits where it is in the header",
      ],
    },
  },
  {
    version: "1.329",
    date: "2026-12-08",
    bullets: {
      ru: [
        "OKI: на стартовом экране «Чата» панель звонка больше не закрывает строку аккаунта - весь стартовый экран сдвигается под панель",
      ],
      en: [
        "OKI: on the Chat start screen the call panel no longer covers the account row - the whole start screen moves below the panel",
      ],
    },
  },
  {
    version: "1.328",
    date: "2026-12-08",
    bullets: {
      ru: [
        "OKI: панель звонка стала как у ассистента - шестерёнка с меню (голос, звук, «Отключить»), чат раскрывается внутри панели",
        "OKI: шумовые пометки вроде «[щелчки]» не показываются и не уходят ассистенту; панель не закрывает логотип, тень без резкой линии",
      ],
      en: [
        "OKI: the call panel now matches the assistant's - a gear menu (voice, sound, Disconnect) and the chat opens inside the panel",
        "OKI: noise tags like [clicks] are no longer shown or sent; the panel no longer covers the logo and its shadow has no hard edge",
      ],
    },
  },
  {
    version: "1.327",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Если пропал интернет, внизу экрана появляется плашка «Нет соединения», а при плохой связи вместо пустого экрана открывается страница «Сайт временно недоступен, скоро вернёмся»",
      ],
      en: [
        "If the internet drops, a «No connection» banner appears at the bottom, and on a poor connection the «Site temporarily unavailable» page opens instead of a blank screen",
      ],
    },
  },
  {
    version: "1.326",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Стартовый экран «Чата» по новому образцу: фон из точек с мягким градиентом снизу, поле ввода - высокая карточка с подсказкой «Опиши идею...» и селектором режима (чат или OKI голосом)",
        "Вкладка «Подключи MCP» теперь прикреплена к низу поля ввода",
        "В шапке «Чата» - выбор аккаунта: подключённые аккаунты, «Добавить аккаунт» и «Без аккаунта»; выбранный аккаунт учитывается в ответе помощника",
      ],
      en: [
        "The Chat start screen follows the new sample: a dotted background with a soft bottom gradient, the input is a tall card with the «Describe your idea...» hint and a mode selector (chat or OKI by voice)",
        "The «Connect MCP» tab is now attached to the bottom of the input",
        "The Chat header has an account switcher: connected accounts, «Add account» and «Without account»; the chosen account is used in the assistant reply",
      ],
    },
  },
  {
    version: "1.325",
    date: "2026-12-08",
    bullets: {
      ru: [
        "«Подключить MCP»: у каждого ассистента свой статус - «Подключено» только если этот ассистент реально обращался",
      ],
      en: [
        "Connect MCP: each assistant has its own status - Connected only if that assistant actually made requests",
      ],
    },
  },
  {
    version: "1.324",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Голос OKI отвечает быстрее: короче пауза перед ответом, первая фраза короче и без лишнего ожидания на сервере",
      ],
      en: [
        "OKI voice replies faster: shorter pause before replying, shorter first sentence, less server waiting",
      ],
    },
  },
  {
    version: "1.323",
    date: "2026-12-08",
    bullets: {
      ru: [
        "Приветствие помощника в «Чате» стало разнообразнее: разные зачины и формулировки, время суток упоминается лишь иногда, а ссылки на разделы в ответе кликабельные",
      ],
      en: [
        "The Chat assistant greeting is more varied: different openings and wording, the time of day is mentioned only sometimes, and section links in the reply are clickable",
      ],
    },
  },
  {
    version: "1.322",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Голос OKI: служебные замеры скорости ответа по этапам, для пользователя ничего не меняется",
      ],
      en: ["OKI voice: internal stage timings for reply speed, nothing changes for users"],
    },
  },
  {
    version: "1.321",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Чат»: на стартовом экране из описания под логотипом убран пункт «помогает найти нишу» - теперь там «Собирает рилс из твоих видео, пишет хуки и сценарии, ведёт календарь публикаций»",
      ],
      en: [
        "Chat: the start screen description under the logo no longer says it helps you find your niche",
      ],
    },
  },
  {
    version: "1.320",
    date: "2026-12-07",
    bullets: {
      ru: ["«Чат»: карточки файлов и видео рядом с картинкой больше не растягиваются по высоте"],
      en: ["Chat: file and video cards next to an image no longer stretch vertically"],
    },
  },
  {
    version: "1.319",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Помощник в «Чате» на «Тут?», «Привет» и «Ау» отвечает живо и каждый раз по-новому: учитывает время суток, имя и что ты уже сделал, и подсказывает следующий шаг со ссылкой на нужный раздел",
      ],
      en: [
        "On «Hi» or «Are you there?» the Chat assistant now answers in a fresh way every time: it takes the time of day, your name and progress into account and suggests the next step with a link",
      ],
    },
  },
  {
    version: "1.318",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Чат»: карточки вложений и статус загрузки теперь внутри капсулы поля ввода и не закрывают текст над ней",
      ],
      en: [
        "Chat: attachment cards and upload status now sit inside the input capsule and no longer cover the text above it",
      ],
    },
  },
  {
    version: "1.317",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Между абзацами сценарного текста на видео зазор стал больше: 40 px кадра вместо 14 - белые плашки соседних абзацев больше не сливаются. Превью и рендер берут один и тот же отступ",
      ],
      en: [
        "The gap between paragraphs of scenario on-video text is larger: 40 frame px instead of 14 - neighbouring white plates no longer merge. Preview and render use the same spacing",
      ],
    },
  },
  {
    version: "1.316",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Чат»: загруженные через «+» картинки, файлы и видео показываются карточками над полем ввода и в сообщении, без длинных ссылок",
        "«Чат»: подсказка в поле ввода на телефоне больше не выходит за капсулу",
      ],
      en: [
        "Chat: images, files and videos added via «+» show as cards above the input and in the message, without long links",
        "Chat: the input hint on a phone no longer spills out of the capsule",
      ],
    },
  },
  {
    version: "1.315",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Плашка скидки над оплатой подписки теперь в фирменном стиле кабинета: серая карточка со знаком «x» и кнопка основного цвета, без яркого жёлтого; бейдж «скидка 50%» тоже серый с рамкой. Зачёркнутая цена, скидка 50% и срок до 31 декабря остались, после 31.12 всё прячется само",
      ],
      en: [
        "The discount plate above subscription payment now matches the cabinet style: a gray card with the «x» mark and a primary-color button, without bright yellow; the «50% off» badge is gray with a border too. The crossed-out price, 50% off and the December 31 deadline stay, and everything hides itself after December 31",
      ],
    },
  },
  {
    version: "1.314",
    date: "2026-12-07",
    bullets: {
      ru: ["Меню «+» в «Чате» с плотным фоном, списки в ответах помощника с маркерами"],
      en: [
        "The «+» menu in the Chat has a solid background, lists in assistant answers show bullets",
      ],
    },
  },
  {
    version: "1.313",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Модули»: поля ключа и кнопки «Подключить» стоят на одной линии во всех трёх карточках",
      ],
      en: ["«Modules»: the key fields and «Connect» buttons line up across all three cards"],
    },
  },
  {
    version: "1.312",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый вид «Чата»: ответы в мягких скруглённых пузырях с разметкой (жирный, списки, код), пока помощник думает - значок и переливающееся «Работает»",
        "Поле ввода - капсула: слева «+» с меню вложений (изображение, файл, видео, ссылка на контент), справа микрофон и синяя кнопка голосового OKI, а когда есть текст - «Отправить»",
      ],
      en: [
        "New look for the Chat: answers in soft rounded bubbles with formatting (bold, lists, code); while the assistant thinks - an icon and a shimmering «Working»",
        "The input is a capsule: «+» on the left with an attachment menu (image, file, video, content link); on the right a microphone and the blue OKI voice button, replaced by «Send» when there is text",
      ],
    },
  },
  {
    version: "1.311",
    date: "2026-12-07",
    bullets: {
      ru: [
        "OKI: при повторном включении после «Завершить» панель появляется сразу, без короткого проявления из прозрачности",
      ],
      en: [
        "OKI: when turned on again after «End», the panel appears at once, without a short fade-in",
      ],
    },
  },
  {
    version: "1.310",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый раздел «Модули» в меню, рядом с «Подключить MCP»: публикация, голос и аватар. Подключение своим ключом, оплата отдельно, пока «Скоро»",
        "Те же модули есть в настройках кабинета",
      ],
      en: [
        "New «Modules» section in the menu, next to «Connect MCP»: publishing, voice and avatar. Connect with your own key, billed separately, «Soon» for now",
        "The same modules are in the cabinet settings",
      ],
    },
  },
  {
    version: "1.309",
    date: "2026-12-07",
    bullets: {
      ru: [
        "OKI включается сразу по нажатию, а после «Завершить» повторное включение снова показывает панель; микрофон перезапускается на новой фразе, не выключая OKI",
      ],
      en: [
        "OKI turns on right after the tap, and after «End» turning it on again shows the panel again; the microphone restarts for the next phrase without turning OKI off",
      ],
    },
  },
  {
    version: "1.308",
    date: "2026-12-07",
    bullets: {
      ru: ["Новый заголовок раздела «Подключить MCP»"],
      en: ["New heading in the «Connect MCP» section"],
    },
  },
  {
    version: "1.307",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Оплата и подписка» теперь со своим адресом: после обновления страницы открывается она, а не «Соцсети», и наоборот.",
      ],
      en: [
        "«Payment and subscription» now has its own address: after refreshing the page it opens again, not «Socials», and vice versa.",
      ],
    },
  },
  {
    version: "1.306",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Статус MCP в «Подключить MCP» и в чате: время последнего запроса и кнопка «Проверить подключение»",
      ],
      en: [
        "MCP status in «Connect MCP» and in the chat: time of the last request and a «Check connection» button",
      ],
    },
  },
  {
    version: "1.305",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Ролик из «Цеха» подтверждается один раз - на черновике: после «Подтвердить и собрать» он собирается и сам уходит в «Библиотеку», без второго «Подтвердить» и без карточки в «Цехе»",
        "Текст на видео в сценарных роликах переносится только по словам и меряется по ширине букв: кегль сам уменьшается, если слово не влезает, ничего не обрезается и не выходит за край кадра. У букв появилась белая обводка",
      ],
      en: [
        "A Workshop reel is approved once - on the draft: after «Approve and build» it is built and goes straight to «Library», with no second approval and no card in the Workshop",
        "Scenario on-video text now wraps by words using real glyph widths: the size steps down when a word doesn't fit, nothing is cut or pushed past the frame edge. Letters got a white outline",
      ],
    },
  },
  {
    version: "1.304",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Подключить MCP»: готовые поля формы «Добавить сервер MCP» с копированием, ключ сразу встаёт в «Значение»",
      ],
      en: [
        "«Connect MCP»: ready fields of the «Add MCP server» form with copy buttons, the key goes straight into «Value»",
      ],
    },
  },
  {
    version: "1.303",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Обновление страницы кабинета больше не уводит в другой раздел: открывается тот же раздел, где ты был, включая «Цех».",
        "Если из открытого дня медиаплана перейти в другой раздел, обновление больше не возвращает в «Медиаплан».",
      ],
      en: [
        "Refreshing the cabinet page no longer sends you to another section: the section you were in opens again, including the Workshop.",
        "If you move from an open media plan day to another section, refreshing no longer takes you back to the Media plan.",
      ],
    },
  },
  {
    version: "1.302",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Оплата и подписка» в меню профиля: только подписка и строка про цену публикации в аккаунт. Блок «Социальные сети» остался в разделе «Соцсети».",
      ],
      en: [
        "«Payment and subscription» in the profile menu shows only the subscription and the per-account publishing price line. The «Social networks» block stays in the Socials section.",
      ],
    },
  },
  {
    version: "1.301",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В оплате подписки показана скидка 50%: зачёркнутая цена вдвое выше, текущая крупно, бейдж «скидка 50%» и «Цена действует в декабре»; сверху - яркий баннер «Скидка 50% на подписку xReels» с кнопкой «Получить скидку». Сумма к оплате не меняется, после 31 декабря всё прячется само",
      ],
      en: [
        "Subscription payment now shows a 50% discount: a crossed-out price twice as high, the current price in large type, a «50% off» badge and «Price valid in December»; a bright «50% off the xReels subscription» banner with a «Get the discount» button sits on top. The amount charged does not change, and everything hides itself after December 31",
      ],
    },
  },
  {
    version: "1.300",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» черновики теперь за кнопкой «Черновики» в шаге 1 - со счётчиком и красной отметкой, если сборка не получилась. Список открывается в панели: там можно поправить текст, удалить черновик или «Подтвердить и собрать»",
        "Превью черновика - чистая подложка без текста поверх: текст хранится отдельно и вшивается в ролик только при сборке",
      ],
      en: [
        "Workshop drafts now sit behind a «Drafts» button in step 1 - with a counter and a red mark when a build failed. The list opens in a panel: edit the text, delete a draft or «Approve and build»",
        "A draft preview shows the clean backing with no text on top: the text is kept separately and burned in only during the build",
      ],
    },
  },
  {
    version: "1.299",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На главной в английской версии слайд «Разбор аккаунта» показывает английский мокап профиля.",
      ],
      en: [
        "On the home page, the English version of the Unpacking slide now shows an English profile mockup.",
      ],
    },
  },
  {
    version: "1.298",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На главной в блоке «Весь кабинет» телефон помещается целиком, вкладки не уходят под него, а слайд «Разбор аккаунта» показывает готовый профиль фитнес-тренера.",
      ],
      en: [
        "On the home page, the “Whole cabinet” block keeps the phone fully in view and the tabs no longer slide under it; the “Unpacking” slide shows a ready fitness-coach profile.",
      ],
    },
  },
  {
    version: "1.297",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Подключить MCP» в новом виде: адрес сервера сверху, сервисы списком, шаги одной лентой",
        "Для терминала ключ сразу встаёт в команду - остаётся только скопировать",
      ],
      en: [
        "«Connect MCP» redesigned: server address on top, services as a list, steps in one timeline",
        "For the terminal the key goes straight into the command - just copy it",
      ],
    },
  },
  {
    version: "1.296",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Статистика» открывается как раньше, но поверх - полупрозрачная плашка «Раздел в разработке. Скоро откроем»",
        "В «Цехе» убрали заголовок «Ролики в цехе», а кнопка «Сделать черновики» теперь называется «Собрать предварительно ролики»",
      ],
      en: [
        "Statistics opens as before, with a translucent «This section is in development. Opening soon» note on top",
        "The Workshop no longer shows the «Reels in the workshop» heading",
      ],
    },
  },
  {
    version: "1.295",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Результат быстрого «Разбора аккаунта» стал короче: без списков и кнопок «Скопировать», шаги - только «Интервью» и «Профиль». Хуки и тексты на подложку сами подставляются в сценарные ролики «Цеха», а призыв ставится в описание постов, если ты не вписал своё",
        "Когда лимит закончился, мы пишем, через сколько он обновится, и подсказываем про MCP - работу через свою подписку без ограничений xReels",
        "Подпись про автопилот: он откроется после первых роликов и оплаты подписки",
      ],
      en: [
        "The quick Unpacking result is shorter: no lists or Copy buttons, and the steps are just Interview and Profile. Hooks and clip texts fill into the Workshop's story reels on their own, and the call to action goes into post captions unless you wrote your own",
        "When a limit runs out we now say when it renews and point to MCP - working through your own subscription without xReels limits",
        "Autopilot note: it opens after your first reels and subscription payment",
      ],
    },
  },
  {
    version: "1.294",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Поле ввода в «Чате» и «Разборе аккаунта»: пока голосовой помощник OKI выключен, там одна кнопка «Включить OKI» с подписью и подсказкой. Звук и микрофон появляются только при включённом помощнике.",
        "Надиктовал текст микрофоном и отправил: поле ввода сразу пустое для следующего сообщения, запоздалый результат распознавания его не возвращает",
      ],
      en: [
        "Chat and Unpack input: while the OKI voice assistant is off, there is a single «Turn on OKI» button with a label and tooltip. Sound and microphone appear only while the assistant is on.",
        "Dictate with the mic and send: the input is cleared right away for the next message, and a late recognition result does not bring the text back",
      ],
    },
  },
  {
    version: "1.293",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Раздел «Подключить MCP» в новом виде: вкладки по клиентам, шаги карточками и жёлтая кнопка создания ключа",
        "Подключение по одному адресу: в окне xReels достаточно вставить ключ или подтвердить вход",
      ],
      en: [
        "«Connect MCP» section redesigned: client tabs, step cards and a yellow button to create a key",
        "Connect with one address: just paste your key or confirm sign-in in the xReels window",
      ],
    },
  },
  {
    version: "1.292",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На стартовом экране «Чата» заголовок - логотип «xReels.» с точкой, как в меню",
        "В «Цехе» под заголовком «Цех» больше нет серой подписи с названием раздела - остаются только заголовок и вкладки",
      ],
      en: [
        "On the Chat start screen the heading is the «xReels.» wordmark with a period, same as in the menu",
        "In the Workshop the gray section name under the «Workshop» heading is gone - only the heading and the tabs remain",
      ],
    },
  },
  {
    version: "1.291",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Закреплённая кнопка «Цеха» стоит вплотную к низу экрана, контент под ней не просвечивает. Из «Цеха» убрали лишнюю кнопку «К готовым роликам»",
      ],
      en: [
        "The pinned Workshop button now sits flush with the bottom of the screen, no content peeks below it. The extra «Back to finished reels» button is gone from the Workshop",
      ],
    },
  },
  {
    version: "1.290",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На светлой теме свечение стартового экрана «Чата» стало заметнее, текст по-прежнему читается.",
      ],
      en: [
        "On the light theme, the Chat start screen glow is a bit stronger, and the text stays readable.",
      ],
    },
  },
  {
    version: "1.289",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» главная кнопка - «Сделать черновики» или «Подтвердить и собрать все» - закреплена внизу экрана и всегда под рукой, на телефоне и на компьютере",
        "Из «Цеха» убрали строку «За 3 дня в «Библиотеку» ушло роликов» и сетку готовых роликов с «Сохранить»: подтверждённые ролики и скачивание - в «Библиотеке»",
      ],
      en: [
        "In the Workshop the main button - «Make drafts» or «Approve and build all» - is pinned to the bottom of the screen and always at hand, on phone and desktop",
        "The Workshop no longer shows the «Moved to Library in the last 3 days» line and the grid of finished reels with «Save»: approved reels and downloads live in the Library",
      ],
    },
  },
  {
    version: "1.288",
    date: "2026-12-07",
    bullets: {
      ru: [
        "После быстрого «Разбора аккаунта» OKI пишет не готовые сценарии, а набор для роликов: сценарные хуки-заголовки с коротким описанием, текст на подложку из твоих слов и призыв к действию на твою страницу",
        "Текст и призыв из набора сами подставляются в сценарные заготовки «Цеха», а глубокие сценарии открываются после полного разбора аккаунта",
        "Служебная приписка «без привязки к нише» больше не попадает в описание ролика - она показывается серой плашкой в «Цехе», а из ещё не опубликованных описаний убрана",
      ],
      en: [
        "After quick Unpacking OKI no longer writes ready scripts but a kit for your reels: hook titles with a short description, clip text made of your words and a call to action for your page",
        "The kit's text and call to action fill into the Workshop's story drafts on their own, and deep scripts open after full unpacking",
        'The note about stories "not tied to a niche" no longer lands in the reel caption - it shows as a gray plate in the Workshop and is removed from unpublished captions',
      ],
    },
  },
  {
    version: "1.287",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Поле ввода в «Чате» и «Разборе аккаунта»: кнопки внутри рамки, одного размера и фона, отступ 8 px справа и снизу, «Отправить» больше не прижата к краю.",
      ],
      en: [
        "Chat and Unpack input: buttons sit inside the frame, share one size and background, with 8 px padding on the right and bottom.",
      ],
    },
  },
  {
    version: "1.286",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» снова заголовок «Цех», под ним название раздела - «С подложкой»",
        "Вкладки короче: «С подложкой», «Тренды» и «Видео». Новый формат «Карусели» пока под замком «Скоро»",
      ],
      en: [
        "The Workshop heading is «Workshop» again, with the section name «On your clip» underneath",
        "Shorter tabs: «On your clip», «Trends» and «Video». The new «Carousels» format stays locked as «Soon»",
      ],
    },
  },
  {
    version: "1.285",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Стартовый экран «Чата»: за строкой примеров мягкое серое свечение, которое плавно уходит в фон страницы - без краёв и ступенек.",
      ],
      en: [
        "Chat start screen: a soft gray glow behind the prompt field that fades smoothly into the page background, with no edges or steps.",
      ],
    },
  },
  {
    version: "1.284",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Стартовый экран «Чата»: серый блок заканчивается аккуратным скруглённым краем, приветствие OKI ниже отделено отступом.",
      ],
      en: [
        "Chat start screen: the gray block now ends with a clean rounded edge and the OKI welcome below is spaced apart.",
      ],
    },
  },
  {
    version: "1.283",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Черновики в «Цехе» на компьютере стали шире - две карточки в ряд, плашки текста на видео удобнее читать и править",
      ],
      en: [
        "Workshop drafts are wider on desktop - two cards per row, so the on-video text plates are easier to read and edit",
      ],
    },
  },
  {
    version: "1.282",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый раздел «Подключить MCP» в «Настройках»: подключи xReels к своему ассистенту по адресу и ключу доступа - пошаговая инструкция для популярных клиентов",
        "Ключи доступа: создай ключ (он показывается один раз), смотри список и отзывай ненужные",
        "Через MCP ассистент читает профиль, подложки, библиотеку и медиаплан, генерирует хуки и запускает сборку роликов - с теми же лимитами тарифа",
      ],
      en: [
        "New «Connect MCP» section in Settings: connect xReels to your assistant with a URL and an access key - step-by-step guide for popular clients",
        "Access keys: create a key (shown only once), see the list and revoke the ones you no longer need",
        "Over MCP your assistant reads your profile, clips, library and media plan, generates hooks and starts reel builds - with the same plan limits",
      ],
    },
  },
  {
    version: "1.281",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Пометка «Черновик» и плашка про полный разбор аккаунта теперь в сером цвете, как весь кабинет",
      ],
      en: [
        "The «Draft» badge and the full unpacking note are now gray, like the rest of the cabinet",
      ],
    },
  },
  {
    version: "1.280",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Бесплатно - пять подложек, на каждую один заголовок или один сценарий; дальше показываем карточку подписки с кнопкой оплаты.",
        "Стартовый экран «Чата» - на всю ширину, на сером фоне, текст контрастнее.",
        "Запрос к OKI теперь до 2000 символов: у лимита появляется счётчик, длиннее отправить нельзя.",
      ],
      en: [
        "Free plan: five backings, one hook or one scenario per backing; after that you see the subscription card with a pay button.",
        "The Chat start screen is full width on a gray background with higher text contrast.",
        "Requests to OKI are limited to 2000 characters: a counter appears near the limit and longer text cannot be sent.",
      ],
    },
  },
  {
    version: "1.279",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» вместо заголовка «Цех» с подсказкой - «Возможности xReels» по центру и компактная строка вкладок, она целиком помещается на компьютере и прокручивается на телефоне",
      ],
      en: [
        "In the Workshop the «Workshop» heading and hint are replaced by a centered «xReels features» title and a compact tab row that fits on desktop and scrolls on mobile",
      ],
    },
  },
  {
    version: "1.278",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» сначала черновик: текст на видео - хук или каждую из трёх плашек сценарного ролика - можно поправить до сборки, описание тоже",
        "Сборка начинается только после «Подтвердить и собрать» и берёт уже исправленный текст. С включённым «Автоматически принимать подложки без подтверждения» ролики собираются сразу, как раньше",
        "Плашка готовой сборки зовёт проверить и подтвердить ролики, если они ждут в «Цехе», а про «Библиотеку» пишет, только когда ролики правда там. Убрали лишнюю строку про занятый медиаплан под готовыми роликами",
      ],
      en: [
        "The Workshop now starts with a draft: the on-video text - the hook or each of the three plates of a story reel - and the description can be edited before the build",
        "The build starts only after «Approve and build» and uses the edited text. With «Accept backings without approval» on, reels are built right away, as before",
        "The finished-build banner asks you to check and approve reels waiting in the Workshop, and mentions the Library only when they are really there. The extra media plan line under finished reels is gone",
      ],
    },
  },
  {
    version: "1.277",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Быстрый «Разбор аккаунта» на бесплатном тарифе - 5 вопросов, после них сразу черновик хуков и заголовков; полный разбор аккаунта открывается с подпиской",
      ],
      en: [
        "Quick Unpacking on the free plan is 5 questions, followed by an instant draft of hooks and titles; full unpacking comes with a subscription",
      ],
    },
  },
  {
    version: "1.276",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Цех» открывается сразу на «Видео с подложкой», без промежуточного экрана с продуктами. Вверху - «Возможности xReels» и строка вкладок, остальные форматы под замком «Скоро»",
        "Убрали лишние «Изменить профиль» и «Все продукты» с экрана «Цеха»",
      ],
      en: [
        "The Workshop opens straight on «Video on your clip», with no products screen in between. On top: «xReels features» and a row of tabs, other formats stay locked as «Soon»",
        "Removed the extra «Edit profile» and «All products» links from the Workshop",
      ],
    },
  },
  {
    version: "1.275",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Стартовый экран «Чата» снова ровно по центру окна, даже когда внизу есть приглашение OKI: оно просто идёт ниже",
      ],
      en: [
        "The Chat start screen is centered in the window again, even when an OKI invitation sits below it: it just flows underneath",
      ],
    },
  },
  {
    version: "1.274",
    date: "2026-12-07",
    bullets: {
      ru: [
        "У «Разбора аккаунта» теперь два режима: «Быстро, ~5 мин» - 6 коротких вопросов, и OKI сразу набрасывает хуки и заголовки под тебя, и «Подробно» - глубокое интервью, как раньше",
        "После быстрого режима профиль помечен как черновик без полной привязки к нише, а одной кнопкой можно дойти до полного разбора аккаунта - уже данные ответы сохранятся",
      ],
      en: [
        "Unpacking now has two modes: «Quick, ~5 min» - 6 short questions and OKI instantly sketches hooks and titles for you, and «Detailed» - the deep interview, as before",
        "After the quick mode the profile is marked as a draft not fully tied to your niche, and one button takes you to full unpacking - the answers you already gave stay",
      ],
    },
  },
  {
    version: "1.273",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Стартовый экран «Чата» и карточка тарифа без фиолетового свечения: спокойный серый фон, как в остальном кабинете",
      ],
      en: [
        "The Chat start screen and the plan card no longer have a purple glow: a calm gray background like the rest of the dashboard",
      ],
    },
  },
  {
    version: "1.272",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Стартовый экран «Чата» стоит ровно по центру: приглашение OKI и подсказки теперь ниже, а мягкое свечение за полем не обрезается по краям",
      ],
      en: [
        "The Chat start screen is now exactly centered: OKI's invitation and hints sit below it, and the soft glow behind the field is no longer clipped at the edges",
      ],
    },
  },
  {
    version: "1.271",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Панель разговора с OKI и раскрытый чат теперь плавают поверх рабочего чата и больше его не сдвигают вниз",
      ],
      en: [
        "The OKI call bar and its open chat now float over the work chat and no longer push it down",
      ],
    },
  },
  {
    version: "1.270",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый стартовый экран «Чата»: по центру xReels, поле ввода с примерами запросов, которые печатаются по буквам, кнопки «Закинь своё видео», «Пройти разбор аккаунта», «Открыть календарь» и плашка подписки. Прошлую переписку можно спрятать кнопкой «Новый чат»",
        "Когда действие не входит в тариф или бесплатные подложки закончились, вместо красной ошибки показываем карточку тарифа: что откроет подписка и кнопка оплаты",
      ],
      en: [
        "A new start screen for Chat: xReels in the center, an input with example prompts typed out letter by letter, buttons to drop your video, start unpacking and open the calendar, and a subscription card. Hide earlier messages with the New chat button",
        "When an action is not in your plan or the free clips are used up, you see a plan card instead of a red error: what the subscription unlocks and a pay button",
      ],
    },
  },
  {
    version: "1.269",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В разговоре с OKI панель как пилюля сверху: капля и волны по голосу, динамик, чат вниз под панелью, завершение с анимацией. Пока помощник выключен, ответы в рабочем чате не озвучиваются и кнопок-динамиков нет",
        "В «Цехе» можно собрать сразу со всеми подложками, пустую карточку-пояснение убрали, а сценарные без разбора аккаунта OKI предлагает с пометкой, что они без привязки к нише",
        "Автопилот открывается маленьким меню, как профиль: тумблер вкл/выкл и два пункта - принимать подложки и выкладывать в календарь и соцсеть без подтверждения",
      ],
      en: [
        "The OKI call bar is a pill at the top: a drop and waves follow your voice, a speaker, chat opening downward, and a short hang-up animation. While the assistant is off, work-chat replies are not spoken and speaker buttons stay hidden",
        "In the workshop you can build from every backing at once, the empty explanation card is gone, and OKI may offer story reels without unpacking - with a note that they are not tied to your niche",
        "Autopilot opens a compact menu like the profile: an on/off switch and two flags - accept backings and add to the calendar and socials without confirmation",
      ],
    },
  },
  {
    version: "1.268",
    date: "2026-12-07",
    bullets: {
      ru: ["В библиотеке у роликов сразу видна обложка: кадр видео, а не чёрный прямоугольник"],
      en: ["Library reels now show a cover right away: a video frame, not a black rectangle"],
    },
  },
  {
    version: "1.267",
    date: "2026-12-07",
    bullets: {
      ru: ["Панель разговора с OKI теперь сверху, над сообщениями, и не закрывает поле ввода"],
      en: [
        "The OKI call bar now sits at the top, above the messages, and no longer covers the reply field",
      ],
    },
  },
  {
    version: "1.266",
    date: "2026-12-07",
    bullets: {
      ru: ["В разборе аккаунта поле ответа стоит у самого низа экрана, без пустой полосы под ним"],
      en: [
        "In unpacking, the reply field now sits at the very bottom of the screen, with no empty strip under it",
      ],
    },
  },
  {
    version: "1.265",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В разборе аккаунта нижняя панель ответа стала компактнее: прогресс, поле и голосовые кнопки помещаются в две короткие строки",
      ],
      en: [
        "The unpacking reply bar is more compact: progress, the field and the voice buttons now fit in two short rows",
      ],
    },
  },
  {
    version: "1.264",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Сказанное голосом в панели разговора с OKI теперь доходит до него: запись больше не обрывается при остановке",
        "Выбор голоса OKI и переключатель «Делать без спроса» теперь в настройках аккаунта",
      ],
      en: [
        "What you say in the OKI voice bar now reaches him: recording no longer gets cut off when it stops",
        "OKI voice choice and the Act without asking switch are now in account settings",
      ],
    },
  },
  {
    version: "1.263",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Главная страница листается экранами: каждый блок занимает один экран",
        "Нижняя кнопка «Начать бесплатно» появляется, только когда основные кнопки не видны",
      ],
      en: [
        "The home page now scrolls screen by screen: each block fills one screen",
        "The bottom Start free button appears only when the main buttons are out of view",
      ],
    },
  },
  {
    version: "1.262",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На главном экране лендинга появился OKI: он сидит справа на серебристом фоне, а текст и кнопка «Начать бесплатно» остаются слева",
      ],
      en: [
        "The landing home screen now features OKI sitting on the right against a silver scene, with the text and the Start free button still on the left",
      ],
    },
  },
  {
    version: "1.261",
    date: "2026-12-07",
    bullets: {
      ru: [
        "На главной появился блок про OKI: помощник во всех разделах, голос в «Чате» и «Разборе аккаунта», подсказки без давления, и сцена с персонажем OKI",
      ],
      en: [
        "The home page now has a section about OKI: help in every section, voice in Chat and Unpacking, hints without pressure, and a scene with the OKI character",
      ],
    },
  },
  {
    version: "1.260",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Чате» и «Разборе аккаунта» разговор с OKI голосом теперь как звонок: внизу панель с волной звука, можно открыть расшифровку и выбрать голос OKI",
        "В настройках кабинета тоже можно выбрать голос и прослушать его",
      ],
      en: [
        "In Chat and Unpacking, talking to OKI by voice now feels like a call: a bar at the bottom shows the sound wave, you can open the transcript and pick OKI's voice",
        "You can also pick a voice and listen to it in cabinet settings",
      ],
    },
  },
  {
    version: "1.259",
    date: "2026-12-07",
    bullets: {
      ru: [
        "OKI говорит мужским энергичным голосом",
        "Перед тем как что-то сделать, OKI спрашивает: сделать сам или сделать ему. Можно включить «Делать без спроса» в настройках - тогда он действует сразу",
      ],
      en: [
        "OKI now speaks in an energetic male voice",
        "Before doing something, OKI asks whether you want to do it yourself or have him do it. Turn on Act without asking in settings if he should just go ahead",
      ],
    },
  },
  {
    version: "1.258",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Голосовые ответы OKI в «Чате» начинаются быстрее: первую фразу слышно через пару секунд после вопроса, не дожидаясь всего ответа",
      ],
      en: [
        "OKI's voice replies in Chat start sooner: you hear the first sentence a couple of seconds after your question, without waiting for the whole answer",
      ],
    },
  },
  {
    version: "1.257",
    date: "2026-12-07",
    bullets: {
      ru: [
        "У голоса OKI больше запас на день: можно слушать ответы и говорить с ним, не упираясь в короткий лимит. Если снова включаешь ту же реплику, повторно это не считается",
      ],
      en: [
        "OKI's voice has a larger daily allowance, so you can listen and talk without hitting a tight cap. Playing the same line again does not count twice",
      ],
    },
  },
  {
    version: "1.250",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Голос OKI надёжнее включается, даже если ключ на сервере сохранили в кавычках или с лишней подписью",
      ],
      en: [
        "OKI's voice turns on more reliably even if the server key was saved in quotes or with an extra label",
      ],
    },
  },
  {
    version: "1.248",
    date: "2026-12-07",
    bullets: {
      ru: ["Голос OKI надёжнее включается после настройки на сервере"],
      en: ["OKI's voice turns on more reliably after it is set up on the server"],
    },
  },
  {
    version: "1.247",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Чате» и «Разборе аккаунта» ответы OKI можно прослушать, а ещё поговорить с ним голосом: держи кнопку, скажи, отпусти - OKI ответит голосом",
        "Можно включить «Озвучивать ответы OKI», и новые реплики будут читаться сами",
      ],
      en: [
        "In Chat and Unpacking you can listen to OKI's replies, or talk by voice: hold the button, speak, release - OKI answers out loud",
        "Turn on Speak OKI's replies and new messages will be read aloud",
      ],
    },
  },
  {
    version: "1.246",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Цехе» на каждую подложку подбираются 3 варианта хука-заголовка: выбираешь лучший и собираешь до 3 роликов за раз",
        "Сценарные ролики открываются после «Разбора аккаунта», а тексты пишутся под твоё направление",
      ],
      en: [
        "In the Workshop each clip gets 3 hook-headline options: you pick the best one and build up to 3 reels at a time",
        "Story reels unlock after Unpacking, and the texts are written to match your direction",
      ],
    },
  },
  {
    version: "1.244",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Разборе аккаунта» на телефоне поле для ответа всегда видно внизу экрана",
        "Коротко объясняю, зачем пройти разбор аккаунта: хуки, заголовки и сценарии пишутся под тебя, а не общими шаблонами",
      ],
      en: [
        "In Unpacking on a phone the answer field stays visible at the bottom of the screen",
        "A short note on why unpacking is worth doing first: hooks, titles and scripts are written for you, not as generic templates",
      ],
    },
  },
  {
    version: "1.243",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Разборе аккаунта» сразу после приветствия виден первый вопрос и поле для ответа - текстом или голосом",
        "Если интервью не загрузилось, есть понятная ошибка и кнопка «Попробовать снова»",
      ],
      en: [
        "In Unpacking the first question and the answer field appear right after the greeting - text or voice",
        "If the interview fails to load, you get a clear error and a Try again button",
      ],
    },
  },
  {
    version: "1.242",
    date: "2026-12-07",
    bullets: {
      ru: ["Мелкая правка: OKI в «Чате» точнее спрашивает про раздел, где ты только что был"],
      en: ["Small fix: OKI in Chat now asks more accurately about the section you were just in"],
    },
  },
  {
    version: "1.241",
    date: "2026-12-07",
    bullets: {
      ru: [
        "В «Разборе аккаунта» сначала интервью с OKI, а блок дополнительных данных свёрнут и стоит ниже, чтобы не загораживать кнопку «Начать»",
      ],
      en: [
        "In Unpacking the interview with OKI comes first: the extra-details block is collapsed and sits below, so it does not cover the Start button",
      ],
    },
  },
  {
    version: "1.240",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Раздел «Ниша» убран: всё про тебя теперь в «Разборе аккаунта» - интервью, профиль и дополнительные данные (обращение, имя, сайт)",
        "Старые ссылки на нишу открывают «Разбор аккаунта». В «Цехе» ссылка «Изменить профиль» ведёт туда же, а нового человека мы сразу приглашаем пройти интервью",
        "Если данные о деле уже были заполнены вручную, хуки пишутся как раньше, а в «Разборе аккаунта» можно пройти интервью и поправить поля",
      ],
      en: [
        "The Niche section is gone: everything about you now lives in Unpacking - the interview, your profile and extra details (how to address viewers, name, site)",
        "Old niche links open Unpacking. In the Workshop, “Edit profile” goes there too, and new people are invited to the interview right away",
        "If you already filled in your details by hand, hooks still use them, and in Unpacking you can take the interview and edit the fields",
      ],
    },
  },
  {
    version: "1.239",
    date: "2026-12-07",
    bullets: {
      ru: [
        "OKI изредка спрашивает, что в xReels можно сделать удобнее: после готового ролика, сценариев или разбора аккаунта и иногда в «Чате». Коротко, с быстрыми кнопками, можно ответить текстом или голосом",
        "Не чаще раза в несколько дней, не раньше первого результата. «Не сейчас» - пауза, «Больше не спрашивай» - и OKI замолчит насовсем",
        "Твои ответы помогают нам решать, что доделывать в первую очередь",
      ],
      en: [
        "OKI occasionally asks what could be easier in xReels: after a finished reel, scripts or unpacking, and sometimes in Chat. Short, with quick buttons, answer by text or voice",
        "No more than once every few days and never before your first result. “Not now” pauses it, “Don't ask again” silences OKI for good",
        "Your answers help us decide what to improve first",
      ],
    },
  },
  {
    version: "1.238",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый человек сразу знакомится с OKI: он пишет первым и даёт выбор - «Сделай за меня», «Разберусь сам, подсказывай» или «Познакомимся»",
        "Про подписку OKI говорит только после того, как уже что-то для тебя сделал (профиль, сценарии, первые ролики) - по твоему профилю, без давления, не чаще раза в сутки. «Не сейчас» - пауза на несколько дней",
        "Переписка интервью над готовым профилем свёрнута, а подсказка «Давай начнём с ниши» не мешает приглашению OKI",
      ],
      en: [
        "New people meet OKI right away: it writes first and offers three paths - “Do it for me”, “I'll figure it out, guide me” or “Let's get acquainted”",
        "OKI mentions the plan only after it has already done something for you (profile, scripts, first reels) - based on your profile, no pressure, at most once a day. “Not now” pauses it for a few days",
        "The interview chat above a finished profile is collapsed, and the niche hint no longer competes with OKI's invite",
      ],
    },
  },
  {
    version: "1.236",
    date: "2026-12-07",
    bullets: {
      ru: [
        "После разбора аккаунта с OKI кнопка «Распаковать» в «Нише» больше не показывается - поля уже заполнены",
        "OKI говорит «продолжаем», только когда ты вернулся к незаконченном разборе аккаунта",
      ],
      en: [
        "After unpacking with OKI the Unpack button in Niche is hidden - the fields are already filled",
        "OKI says “let's continue” only when you come back to an unfinished unpacking",
      ],
    },
  },
  {
    version: "1.235",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Новый раздел «Разбор аккаунта»: OKI задаёт вопросы по одному, переспрашивает на общие ответы и собирает твой профиль - только из того, что ты сказал",
        "Профиль можно поправить и подтвердить - «Ниша» заполнится сама, а хуки, заголовки, описания и сценарии пишутся из профиля",
        "Кнопка «Сгенерировать 5 сценариев» - ролики «говорящая голова» с хуками, раскадровкой по секундам и проверкой по законам удержания",
      ],
      en: [
        "New Unpacking section: OKI asks one question at a time, asks for real examples and builds your profile only from what you said",
        "Edit and confirm the profile - your niche fills in by itself, and hooks, titles, captions and scripts are written from the profile",
        "“Generate 5 scripts” makes talking-head videos with hooks, a second-by-second plan and a retention check",
      ],
    },
  },
  {
    version: "1.234",
    date: "2026-12-07",
    bullets: {
      ru: [
        "Кабинет при открытии делает ещё меньше лишних запросов: настройки и диалоги подгружаются, когда ты их открываешь",
      ],
      en: [
        "The cabinet makes even fewer extra requests on open: settings and dialogs load when you open them",
      ],
    },
  },
  {
    version: "1.233",
    date: "2026-12-07",
    bullets: {
      ru: [
        "«Цех» показывается раньше: сначала грузится только нужное для него, остальное - следом",
        "Кабинет стал легче: разделы вроде «Библиотеки», «Статистики» и настроек подгружаются отдельно",
        "Расстановка роликов по расписанию идёт в фоне и не задерживает открытие кабинета",
      ],
      en: [
        "The workshop appears sooner: only what it needs loads first, the rest follows",
        "The cabinet is lighter: sections like the Library, Stats and settings load separately",
        "Placing reels on the schedule runs in the background and no longer delays opening the cabinet",
      ],
    },
  },
  {
    version: "1.230",
    date: "2026-12-06",
    bullets: {
      ru: [
        "«Цех» открывается быстрее: кабинет собирает данные за один заход, а не по очереди",
        "Статусы публикаций обновляются в фоне и больше не задерживают загрузку",
        "Примеры подложек качаются, только когда до них доскроллил, - экономим трафик",
      ],
      en: [
        "The workshop opens faster: the cabinet gathers its data in one pass instead of one by one",
        "Publication statuses refresh in the background and no longer delay loading",
        "Backing examples download only when you scroll to them, saving data",
      ],
    },
  },
  {
    version: "1.229",
    date: "2026-12-06",
    bullets: {
      ru: ["С главной убрал ссылку на Telegram-канал из шапки - в подвале она осталась"],
      en: ["Removed the Telegram channel link from the home page header - it stays in the footer"],
    },
  },
  {
    version: "1.228",
    date: "2026-12-06",
    bullets: {
      ru: ["На главной в шапке и подвале появилась ссылка на Telegram-канал xReels"],
      en: ["The home page header and footer now link to the xReels Telegram channel"],
    },
  },
  {
    version: "1.227",
    date: "2026-12-06",
    bullets: {
      ru: [
        "Меню на телефоне открывается целиком в видимой части экрана и больше не оставляет чёрную пустоту, даже если страница была прокручена",
      ],
      en: [
        "On a phone the menu opens fully in the visible area and no longer leaves a black gap, even if the page was scrolled",
      ],
    },
  },
  {
    version: "1.226",
    date: "2026-12-06",
    bullets: {
      ru: [
        "«Кодовые слова»: слова из заготовок «Цеха» подхватываются сразу, ещё до сборки ролика, и показываются в подсказке «Сейчас в цехе»",
        "Поправил слово в заготовке - бот с галкой «Добавлять кодовые слова роликов из цеха» обновляется сам",
      ],
      en: [
        "«Keywords»: keywords from «Workshop» drafts are picked up right away, before the reel is built, and show in the «In the workshop now» hint",
        "Edit a draft keyword and any bot with «Add keywords from your workshop reels» updates by itself",
      ],
    },
  },
  {
    version: "1.225",
    date: "2026-12-06",
    bullets: {
      ru: [
        "Тариф и оплата теперь в «Социальных сетях»: блок стоит под подключением сетей",
        "Старые ссылки на «Подписку» открывают этот же блок",
      ],
      en: [
        "Plan and payment now live in Social networks: the block sits under the connected accounts",
        "Old Subscription links still open this same block",
      ],
    },
  },
  {
    version: "1.224",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Ролики в галерее больше не мигают и не перерисовываются при прокрутке на телефоне, пока список обновляется в фоне",
      ],
      en: [
        "Reels in the gallery no longer flicker or redraw while you scroll on a phone and the list refreshes in the background",
      ],
    },
  },
  {
    version: "1.223",
    date: "2026-12-05",
    bullets: {
      ru: [
        "На главной блок со сборкой рилс растянут на весь экран: без рамки и боковых отступов, и на телефоне, и на компьютере",
      ],
      en: [
        "On the home page the reel assembly block now fills the screen: no frame and no side margins, on the phone and on the computer",
      ],
    },
  },
  {
    version: "1.222",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В карточках хуков в «Цехе» числа вроде 7 лет, 90% и 10 минут показываются цифрами: цифра крупная и жирная, единица обычным шрифтом рядом",
      ],
      en: [
        "In Workshop hook cards, numbers like 7 years, 90% and 10 minutes show as digits: the number is large and bold, the unit sits next to it in regular type",
      ],
    },
  },
  {
    version: "1.221",
    date: "2026-12-05",
    bullets: {
      ru: ["Название сервиса везде пишется одинаково: xReels"],
      en: ["The product name is written the same way everywhere: xReels"],
    },
  },
  {
    version: "1.220",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Цехе» текст на подложке сценарного ролика стоит левее и чуть ниже, а строки выровнены по левому краю",
        "Между строками и абзацами меньше пустого места, так что текст читается плотнее",
      ],
      en: [
        "In the workshop, story text on a backing sits further left and a little lower, with lines aligned to the left",
        "Line and paragraph spacing is tighter, so the text reads more compactly",
      ],
    },
  },
  {
    version: "1.219",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Статистика» сама обновляет цифры роликов раз в час, даже если раздел не открывать",
        "Вместо «не с чем сравнить» видно, сколько было за прошлый период, а рядом с процентом - прошлое число",
      ],
      en: [
        "Statistics refreshes your reels' numbers every hour on its own, even when the section is closed",
        "Instead of «nothing to compare» you now see the previous period's number, and the old number next to the percentage",
      ],
    },
  },
  {
    version: "1.218",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Цехе» ролики и заготовки больше не пропадают при переходе между страницами, а сборка и загрузка не обрываются",
        "Рядом с пунктом «Цех» в меню крутится значок, пока ролики загружаются или собираются",
        "Можно выбрать, сколько роликов собрать за раз, и одной кнопкой подтвердить и собрать их все",
      ],
      en: [
        "Reels and drafts in the workshop no longer disappear when you move between pages, and builds and uploads keep going",
        "A small spinner next to «Workshop» in the menu shows while reels are uploading or building",
        "Pick how many reels to build at once, and approve and build them all with one button",
      ],
    },
  },
  {
    version: "1.217",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» последние разборы форматов Reels: структура роликов, сценарий по секундам, частые ошибки и форматы «до и после», «миф и факт», «вопрос-ответ» и «день из жизни»",
      ],
      en: [
        "The last guides on Reels formats: video structures, a second-by-second script, common mistakes and ready-to-repeat formats",
      ],
    },
  },
  {
    version: "1.216",
    date: "2026-12-05",
    bullets: {
      ru: ["В «Библиотеке» ролики идут от новых к старым и собраны по дням: Сегодня, Вчера и даты"],
      en: [
        "In Library, reels are listed newest first and grouped by day: Today, Yesterday and dates",
      ],
    },
  },
  {
    version: "1.215",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Помощник в чате на приветствие здоровается и подсказывает первый шаг, а нишу предлагает только по желанию - без обязательного разбора аккаунта",
      ],
      en: [
        "The chat assistant now greets you and suggests a first step; filling in your niche is optional, not a requirement",
      ],
    },
  },
  {
    version: "1.214",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» новые разборы про кросспостинг, календарь публикаций, сравнение Instagram, TikTok и Shorts, говорящую голову и видео без лица",
      ],
      en: [
        "New guides on crossposting, content calendars, Reels vs TikTok vs Shorts, and talking-head vs faceless videos",
      ],
    },
  },
  {
    version: "1.213",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» новые разборы про статистику, удержание и монетизацию Reels, TikTok и Shorts, а в статьях про музыку точнее описано, как автопилот добавляет треки",
      ],
      en: [
        "New guides on stats, retention and monetization for Reels, TikTok and Shorts, and a more accurate description of how Autopilot adds music",
      ],
    },
  },
  {
    version: "1.212",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» появились разборы про хуки, тренды и сценарии: примеры хуков, хуки для экспертов, трендовые звуки и форматы, которые легко повторять",
      ],
      en: [
        "New guides on hooks, trends and scripts: hook examples, script templates, trending audio and ideas for days with nothing to film",
      ],
    },
  },
  {
    version: "1.211",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» появились разборы про монтаж: Reels из фото и из одного видео, длина ролика, текст на экране, субтитры и быстрый монтаж",
      ],
      en: [
        "New guides on making and editing reels: from existing videos, best length, on-screen text and phone editing",
      ],
    },
  },
  {
    version: "1.210",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» появились разборы про просмотры и подписчиков: почему упали просмотры, как удержать подписчиков и что делать, если смотрят, но не подписываются",
      ],
      en: [
        "New guides on views and followers: why views drop, how to keep followers and what to do when people watch but don't follow",
      ],
    },
  },
  {
    version: "1.209",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В «Статьях» появились идеи Reels для бизнеса и для разных профессий: психолог, нутрициолог, риелтор, мастер маникюра, тренер, косметолог, юрист и кафе",
      ],
      en: [
        "New guides with Reels ideas for coaches and local businesses, plus ideas for people with nothing to film",
      ],
    },
  },
  {
    version: "1.208",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Помощник в чате теперь всегда отвечает: если что-то пошло не так, подсказывает первые шаги и даёт ссылку на нужный раздел",
      ],
      en: [
        "The chat assistant now always replies: if something goes wrong it suggests first steps and links to the right section",
      ],
    },
  },
  {
    version: "1.207",
    date: "2026-12-05",
    bullets: {
      ru: [
        "В разделе «Статьи» появились новые разборы: частота и время публикаций, пробные Reels, музыка, монтаж, охваты в TikTok и сценарии",
      ],
      en: [
        "New guides: posting frequency and timing, trial reels, music, editing, TikTok reach and scripts",
      ],
    },
  },
  {
    version: "1.206",
    date: "2026-12-05",
    bullets: {
      ru: ["В подвале главной появилась ссылка «Статьи»"],
      en: ["The homepage footer now has a «Guides» link"],
    },
  },
  {
    version: "1.205",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Появились статьи про охваты, подписчиков, Reels, Shorts и хуки, а ещё страница вопросов и ответов про xReels - их легко найти через поиск",
      ],
      en: [
        "New guides on reach, followers, Reels, Shorts and hooks, plus an xReels FAQ page - easy to find through search",
      ],
    },
  },
  {
    version: "1.203",
    date: "2026-12-05",
    bullets: {
      ru: ["Основной адрес сайта обновлён: ссылки, оферта и политика обновлены"],
      en: ["The main site address is updated: links, the offer and the privacy policy are updated"],
    },
  },
  {
    version: "1.202",
    date: "2026-12-05",
    bullets: {
      ru: ["Меню кабинета больше не прыгает, когда открываешь «Чат» и листаешь пункты вниз"],
      en: ["The cabinet menu no longer jumps when you open Chat and scroll the list down"],
    },
  },
  {
    version: "1.201",
    date: "2026-12-05",
    bullets: {
      ru: [
        "На главной в примере сборки карточки хуков больше не налезают друг на друга и не вылезают из плитки",
      ],
      en: [
        "On the homepage assembly demo, hook cards no longer overlap each other or spill out of their tile",
      ],
    },
  },
  {
    version: "1.200",
    date: "2026-12-05",
    bullets: {
      ru: ["На скриншотах кабинета на главной в шапке макета теперь xReels"],
      en: ["Cabinet screenshots on the homepage now show xReels in the mockup header"],
    },
  },
  {
    version: "1.199",
    date: "2026-12-05",
    bullets: {
      ru: ["У пункта «Чат» в меню кабинета появилась пометка «бета»"],
      en: ["The Chat item in the cabinet menu now has a «beta» label"],
    },
  },
  {
    version: "1.196",
    date: "2026-12-05",
    bullets: {
      ru: ["В английской версии кабинета везде xReels - старого названия Hitrye Reels больше нет"],
      en: ["The English dashboard now says xReels everywhere - the old name Hitrye Reels is gone"],
    },
  },
  {
    version: "1.195",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Сайт в поиске представляется как xReels: заголовок, описание и разметка для поисковиков",
        "Кабинет, вход и регистрация закрыты от индексации, у вкладок кабинета в названии есть xReels",
      ],
      en: [
        "Search engines now see the site as xReels: title, description and structured data",
        "The dashboard, sign-in and registration stay out of the index, and cabinet tab titles include xReels",
      ],
    },
  },
  {
    version: "1.194",
    date: "2026-12-05",
    bullets: {
      ru: [
        "На главной сборка рилс показывается живой схемой: 30 хуков и 30 подложек складываются в 900 готовых роликов",
      ],
      en: [
        "The homepage now shows assembly as a live diagram: 30 hooks and 30 clips come together into 900 ready Reels",
      ],
    },
  },
  {
    version: "1.193",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Подтвердить» больше не ставит ролик в план сам: он ждёт в «Библиотеке» как «Ещё не в плане». С «Автопилотом публикации» ролики встают на слоты сами, как раньше",
        "В «Медиаплане» новый блок «Ещё не в плане»: «В план» ставит ролик на ближайший свободный слот, «Выбрать время» - на нужный день и время",
        "В «Цехе» фильтр «Хуки-заголовки / Сценарные» в списке на проверку, а на карточке продукта видно, сколько роликов ждут проверки",
      ],
      en: [
        "«Approve» no longer puts a reel into the plan by itself: it waits in the Library as «Not in the plan yet». With «Publishing autopilot» reels still take slots by themselves",
        "New «Not in the plan yet» block in the Media plan: «Add to plan» takes the nearest free slot, «Pick a time» - the day and time you choose",
        "The Workshop review list has a «Hook titles / Scenario» filter, and the product card shows how many reels wait for review",
      ],
    },
  },
  {
    version: "1.191",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Подпись «Автопилот публикации» в боковом меню больше не обрезается - переносится на вторую строку",
      ],
      en: [
        "The «Publishing autopilot» label in the side menu is no longer cut off - it wraps to a second line",
      ],
    },
  },
  {
    version: "1.190",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Цех» - редактор: у готового ролика правишь описание и жмёшь «Подтвердить» - ролик уходит в «Библиотеку» без публикации. Есть «Автоподтверждение»",
        "«Библиотека» - витрина подтверждённых роликов с датой выхода, а без слота - «Ещё не в плане». Аккаунтов и автопилота там больше нет",
        "Публикация - в «Медиаплане»: аккаунты, «Автопилот публикации», режим выхода и музыка у каждого ролика",
      ],
      en: [
        "The Workshop is an editor: edit a finished reel's caption and press «Approve» - the reel moves to the Library without publishing. There is also «Auto-approve»",
        "The Library shows approved reels with their post date, or «Not in the plan yet». No accounts or autopilot there anymore",
        "Publishing lives in the Media plan: accounts, «Publishing autopilot», and each reel's post mode and music",
      ],
    },
  },
  {
    version: "1.188",
    date: "2026-12-05",
    bullets: {
      ru: ["Ссылка в «Цехе» теперь называется «Изменить нишу» и ведёт на страницу «Ниша»"],
      en: ["The link in the Workshop is now «Edit niche» and leads to the Niche page"],
    },
  },
  {
    version: "1.187",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Направление» стало «Нишей»: пункт в «Настройках» открывает страницу, а не окно",
        "Вместо выбора из списка - свободный профиль: имя, фамилия, сайт, соцсети, что продаёшь, аудитория, пара слов о себе и заметки; хуки и заголовки пишутся по нему",
        "Вверху «Ниши» кнопка «Распаковать», пока разбор аккаунта не пройдена; после неё ответы сами попадают в поля",
      ],
      en: [
        "“Focus” is now “Niche”: the item in Settings opens a page, not a popup",
        "Instead of picking from a list - a free-form profile: name, website, socials, what you sell, audience, a few words about you and notes; hooks and titles are written from it",
        "A “Unpack” button sits at the top of Niche until unpacking is done; afterwards your answers fill the fields themselves",
      ],
    },
  },
  {
    version: "1.186",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Режим и музыка теперь выбираются у каждого ролика в «Цехе»: «Reels», «Основная лента» или «Пробный», трендовая музыка или без неё",
        "Выбор можно поменять у готового ролика, пока он не подтверждён",
        "Раздела «Режимы» в меню больше нет - старые ссылки откроют «Цех»",
      ],
      en: [
        "Mode and music are now chosen for each reel in the Workshop: Reels, Main feed or Trial, trending music or none",
        "You can change the choice on a finished reel until it is approved",
        "The «Modes» section is gone from the menu - old links open the Workshop",
      ],
    },
  },
  {
    version: "1.184",
    date: "2026-12-05",
    bullets: {
      ru: ["Мелкие доводки кабинета - ничего менять не нужно"],
      en: ["Minor cabinet polish - nothing to change on your side"],
    },
  },
  {
    version: "1.183",
    date: "2026-12-05",
    bullets: {
      ru: ["Подсказка в «Чате» про готовые ролики теперь ведёт в «Цех» - к кнопке «Подтвердить»"],
      en: [
        "The Chat hint about finished reels now leads to the Workshop - to the «Approve» button",
      ],
    },
  },
  {
    version: "1.182",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Цех» стал проще: три шага - загрузи подложки, выбери тип роликов и нажми «Собрать»",
        "Каждый ролик в «Цехе» с понятным этапом: производится, готов к подтверждению или подтверждён",
        "Готовый ролик подтверждаешь одной кнопкой - он выйдет по расписанию; на телефоне все кнопки крупные",
      ],
      en: [
        "«Workshop» got simpler: three steps - upload clips, pick the reel type and tap «Build»",
        "Every reel in the Workshop shows a clear stage: in production, ready to approve or approved",
        "Approve a finished reel with one tap - it goes out on schedule; all buttons are large on phones",
      ],
    },
  },
  {
    version: "1.181",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Помощник в «Чате» сам подсказывает следующий шаг: подложки, направление, готовые ролики, соцсети или кодовые слова - одной кнопкой",
        "Подсказку можно скрыть, и она больше не появится; новые - не чаще раза в день",
        "На «Не понимаю, что делать» помощник коротко объясняет «Цех», «Библиотеку» и «Медиаплан» и с чего начать",
      ],
      en: [
        "The Chat assistant now suggests your next step itself: backings, focus, ready reels, socials or keywords - in one tap",
        "You can hide a hint and it won't come back; new ones appear at most once a day",
        "Ask «I don't know what to do» and the assistant briefly explains the Workshop, Library and Media plan and where to start",
      ],
    },
  },
  {
    version: "1.180",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Направление» и «Кодовые слова» стали отдельными пунктами в «Настройках»",
        "В «Режимах» остались переключатели роликов и музыки автопилота",
      ],
      en: [
        "«Focus» and «Keywords» are now separate items in «Settings»",
        "«Modes» now keeps only the reel mode and autopilot music switches",
      ],
    },
  },
  {
    version: "1.179",
    date: "2026-12-05",
    bullets: {
      ru: ["«Цех» теперь в группе «Производство» - первым пунктом, над «Библиотекой»"],
      en: ["«Workshop» is now in the «Production» group - first, above «Library»"],
    },
  },
  {
    version: "1.178",
    date: "2026-12-05",
    bullets: {
      ru: ["Мелкие доводки внешнего вида кабинета - ничего менять не нужно"],
      en: ["Minor visual polish of the cabinet - nothing to change on your side"],
    },
  },
  {
    version: "1.177",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Тексты роликов звучат живее: меньше шаблонных оборотов, а кавычки, тире и многоточия везде в одном виде",
        "В готовых роликах не остаётся служебных тегов исходного видео: названия, комментария и места съёмки",
      ],
      en: [
        "Reel texts sound more natural: fewer stock phrases, and quotes, dashes and ellipses look the same everywhere",
        "Finished reels no longer carry the source video's technical tags: title, comment and shooting location",
      ],
    },
  },
  {
    version: "1.176",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Карточка «Кодовые слова» появилась в «Режимах» - под «Направлением», оттуда же открываются боты",
      ],
      en: ["The «Keywords» card is now in «Modes» - under «Focus», and your bots open from there"],
    },
  },
  {
    version: "1.175",
    date: "2026-12-05",
    bullets: {
      ru: ["Небольшие внутренние доводки кабинета - ничего менять не нужно"],
      en: ["Small internal polish of the cabinet - nothing to change on your side"],
    },
  },
  {
    version: "1.174",
    date: "2026-12-05",
    bullets: {
      ru: ["Новое название - xReels: на сайте, в кабинете, в чате и в превью ссылок"],
      en: ["New name - xReels: on the site, in the dashboard, in the chat and in link previews"],
    },
  },
  {
    version: "1.173",
    date: "2026-12-05",
    bullets: {
      ru: ["В «Режимах» появилось «Направление» - оно открывает то же окно, что и в «Цеху»"],
      en: ["«Modes» now has «Your focus» - it opens the same window as in the workshop"],
    },
  },
  {
    version: "1.172",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Если сборка не получилась, полоса сверху «Цеха» так и говорит - без «Готово»",
        "Кнопка «Повторить» снова собирает заготовки, которые не собрались",
      ],
      en: [
        "If a build did not work, the strip on top of the workshop says so - no more «Done»",
        "The «Retry» button builds the drafts that did not work again",
      ],
    },
  },
  {
    version: "1.171",
    date: "2026-12-05",
    bullets: {
      ru: [
        "«Кодовые слова» переехали в «Режимы» - в «Соцсетях» осталось только подключение аккаунтов",
      ],
      en: ["«Keywords» moved to «Modes» - «Socials» now only connects your accounts"],
    },
  },
  {
    version: "1.170",
    date: "2026-12-05",
    bullets: {
      ru: [
        "Направление в «Профиле» правится в том же окне «Направление», что и в «Цеху» - данные везде одни и те же",
      ],
      en: [
        "Your focus in «Profile» is edited in the same «Your focus» window as in the workshop - the data is the same everywhere",
      ],
    },
  },
  {
    version: "1.169",
    date: "2026-12-05",
    bullets: {
      ru: [
        "После входа и регистрации сразу открывается «Цех» - без обязательных вопросов и разбора аккаунта, направление задаётся там же",
        "«Чат» стал отдельным помощником: спрашивай что угодно про платформу - подскажу, где что находится и что делать дальше",
        "Telegram-бот отвечает так же, как помощник в «Чате», а видео из бота сохраняются как подложки",
      ],
      en: [
        "After sign-in and sign-up the Workshop opens right away - no required questions or unpacking, you set your focus there",
        "Chat is now a standalone assistant: ask anything about the platform - it shows where things are and what to do next",
        "The Telegram bot answers like the Chat assistant, and videos sent to the bot are saved as backings",
      ],
    },
  },
  {
    version: "1.168",
    date: "2026-12-01",
    bullets: {
      ru: [
        "В «Цехе» под подложками появилась галочка «Сделать сценарные ролики»: на видео - история в трёх абзацах, развязка - в описании",
        "Сценарии пишутся по образцам удачных роликов и под твоё направление, без копирования чужих текстов",
        "В сценарный ролик сразу вшивается трендовый трек - публикация идёт как обычно",
      ],
      en: [
        "The workshop has a new «Make story reels» checkbox under your clips: a three-paragraph story on the video, the ending in the caption",
        "Stories follow proven reel examples and your focus, without copying anyone's text",
        "A trending track is built right into story reels - publishing works as usual",
      ],
    },
  },
  {
    version: "1.167",
    date: "2026-12-01",
    bullets: {
      ru: [
        "«Изменить направление» в «Цеху» открывает окно «Направление»: имя, фамилия, сайт, соцсети, аудитория и вся разбор аккаунта",
        "Любое поле можно поправить и сохранить - новые хуки сразу пишем по обновлённым данным",
        "На телефоне окно выезжает снизу и прокручивается внутри",
      ],
      en: [
        "«Change focus» in the workshop opens the «Your focus» window: name, website, socials, audience and the whole deep dive",
        "Edit any field and save - new hooks use the updated data right away",
        "On a phone the window slides up from the bottom and scrolls inside",
      ],
    },
  },
  {
    version: "1.166",
    date: "2026-12-01",
    bullets: {
      ru: [
        "«Цех» открывается выбором продукта: «Видео с подложкой» уже работает, остальные форматы скоро откроются",
        "Внутри продукта сверху переключатель и «Все продукты» - «Цех» помнит, где ты остановился",
        "«Чат» проще: короткое первое сообщение, без лишних подписей, и сообщения идут ровно в том порядке, как ты их отправил",
      ],
      en: [
        "The workshop opens with a product choice: «Video on your clip» works now, other formats open soon",
        "Inside a product there is a switcher and «All products» on top - the workshop remembers where you stopped",
        "A cleaner «Chat»: a short first message, fewer labels, and messages stay in the order you sent them",
      ],
    },
  },
  {
    version: "1.165",
    date: "2026-12-01",
    bullets: {
      ru: [
        "Загруженные подложки не пропадают после перезагрузки страницы",
        "Если загрузка видео оборвалась на середине, «Цех» скажет об этом - достаточно загрузить его ещё раз",
      ],
      en: [
        "Uploaded clips no longer disappear after a page reload",
        "If a video upload was cut off midway, the workshop tells you - just upload it again",
      ],
    },
  },
  {
    version: "1.164",
    date: "2026-12-01",
    bullets: {
      ru: [
        "«Цех» стал чище: в нём только заготовки и сборка, всё готовое - в «Библиотеке»",
        "Твоё направление теперь всегда видно в самом верху «Цеха», рядом ссылка «Изменить направление»",
      ],
      en: [
        "The workshop is cleaner: only drafts and building, everything finished is in the «Library»",
        "Your focus is always shown at the very top of the workshop, with «Change focus» next to it",
      ],
    },
  },
  {
    version: "1.163",
    date: "2026-12-01",
    bullets: {
      ru: [
        "«Цех» стал проще: 1 - выбери подложки, 2 - «Сделать заготовки автоматически», 3 - поправь и собери",
        "В заготовках сразу заполнены кодовое слово, что получит подписчик и описание с призывом написать слово в комментариях",
        "Пока ролик собирается, «Цехом» можно пользоваться: сверху полоска сборки и ссылка в «Библиотеку»",
      ],
      en: [
        "The workshop is simpler: 1 - pick clips, 2 - «Make drafts automatically», 3 - edit and build",
        "Drafts come with the keyword, the offer and a caption asking to comment the word already filled in",
        "While a reel builds you can keep working: a progress strip on top with a link to the «Library»",
      ],
    },
  },
  {
    version: "1.162",
    date: "2026-11-30",
    bullets: {
      ru: ["Подчистили формулировки в истории обновлений"],
      en: ["Tidied up the wording in the update history"],
    },
  },
  {
    version: "1.161",
    date: "2026-11-30",
    bullets: {
      ru: [
        "В «Цехе» появились заготовки: подложка, текст на видео, описание, кодовое слово и что получит подписчик - всё можно поправить до сборки",
        "Кнопка «Собрать ролик» (или «Собрать все») отправляет заготовку в сборку, готовый ролик сам появляется в «Библиотеке»",
        "Рядом видно, включена ли автосборка, а кодовое слово заготовки после сборки становится триггером бота «Кодовые слова»",
      ],
      en: [
        "The «Workshop» now has drafts: a clip, on-screen text, a caption, a keyword and what the follower gets - edit all of it before building",
        "«Build reel» (or «Build all») sends a draft to build, and the finished reel shows up in the «Library» by itself",
        "You also see whether auto-build is on, and after the build the draft keyword becomes a «Keywords» bot trigger",
      ],
    },
  },
  {
    version: "1.160",
    date: "2026-11-30",
    bullets: {
      ru: ["«Кодовые слова»: спокойные понятные подсказки, если бот пока не отвечает"],
      en: ["«Keywords»: calm, clear hints when a bot isn't replying yet"],
    },
  },
  {
    version: "1.159",
    date: "2026-11-30",
    bullets: {
      ru: [
        "«Кодовые слова»: точнее причина, если бот не запустился",
        "Бот, который не запустился, сам пробует снова, когда открываешь список ботов",
      ],
      en: [
        "«Keywords»: a clearer reason when a bot couldn't start",
        "A bot that didn't start retries on its own when you open the bot list",
      ],
    },
  },
  {
    version: "1.158",
    date: "2026-11-30",
    bullets: {
      ru: [
        "«Кодовые слова» в «Соцсетях»: бот присылает ссылку в директ тому, кто написал слово под роликом или в директ",
        "Мастер в 3 шага с живым превью телефона, проверкой подписки, автоответами в комментариях и напоминанием",
        "Аналитика бота: воронка «запустили - получили ссылку - открыли», клиенты по дням, а в «Календаре» метка «бот» у слов, на которые он отвечает",
      ],
      en: [
        "«Keywords» in «Socials»: a bot DMs a link to anyone who writes the word under your reel or in DMs",
        "A 3-step setup with a live phone preview, follow check, comment auto-replies and a reminder",
        "Bot analytics: started - got the link - opened, clients per day, and a «bot» badge in the calendar on words it answers",
      ],
    },
  },
  {
    version: "1.157",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Тёмная тема больше не слетает на светлую: «История обновлений» и окно «Мой аккаунт» остаются тёмными",
        "Предупреждающие плашки в кабинете тоже стали тёмными в тёмной теме",
      ],
      en: [
        "Dark theme no longer flips to light: the update history and «My account» stay dark",
        "Warning banners in the cabinet are now dark in the dark theme too",
      ],
    },
  },
  {
    version: "1.156",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Плашка «Подключить Telegram» стала компактной и закреплена сразу под шапкой, не наезжая на сообщения",
        "«Оформить подписку» - маленькая кнопка прямо над полем ввода, а «К новым сообщениям» выше неё",
      ],
      en: [
        "The «Connect Telegram» strip is compact and pinned right under the header, no longer overlapping messages",
        "«Subscribe» is a small button right above the input, with «To latest messages» above it",
      ],
    },
  },
  {
    version: "1.155",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Пустой чат на телефоне: вступление целиком видно над полем ввода и не обрезается сверху",
      ],
      en: [
        "Empty chat on a phone: the intro is fully visible above the input and is no longer cut off at the top",
      ],
    },
  },
  {
    version: "1.154",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Чат на телефоне: шапка сверху и поле ввода снизу закреплены на экране, прокручиваются только сообщения между ними",
      ],
      en: [
        "Chat on a phone: the header on top and the input at the bottom stay pinned, only the messages between them scroll",
      ],
    },
  },
  {
    version: "1.153",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Выбор языка переехал из меню профиля в окно «Мой аккаунт»: отдельный блок «Язык» под темой",
      ],
      en: [
        "Language choice moved from the profile menu into the «My account» window: a separate «Language» block under the theme",
      ],
    },
  },
  {
    version: "1.152",
    date: "2026-11-29",
    bullets: {
      ru: [
        "В меню профиля у «Поддержки» появилась стрелка и подменю: «Чат с поддержкой», «Документы» (оферта и политика) и «О программе · версия» - открывает историю обновлений",
        "Окно «Мой аккаунт» стало короче: учётная запись, почта для входа, пароль и тема. Язык, документы, поддержка и версия теперь в меню профиля",
      ],
      en: [
        "In the profile menu «Support» now has an arrow and a submenu: «Support chat», «Documents» (offer and privacy policy) and «About · version», which opens the update history",
        "The «My account» window is shorter: account, sign-in email, password and theme. Language, documents, support and version are now in the profile menu",
      ],
    },
  },
  {
    version: "1.151",
    date: "2026-11-29",
    bullets: {
      ru: [
        "«Режимы» - отдельный раздел только с режимом Reels и музыкой автопилота, окно настроек «Мой аккаунт» теперь без них",
      ],
      en: [
        "«Modes» is a separate section with only the Reels mode and autopilot music; the «My account» window no longer has them",
      ],
    },
  },
  {
    version: "1.150",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Окно «Куда опубликовать» больше не вылезает за край экрана на телефоне: карточки «Основная лента» и «Пробный», поиск музыки и кнопки «Выбрать» помещаются целиком, а длинные названия аккаунтов и треков обрезаются",
      ],
      en: [
        "The «Where to publish» window no longer runs off the edge of the screen on phones: the «Main feed» and «Trial» cards, music search and the «Select» buttons all fit, and long account and track names are shortened",
      ],
    },
  },
  {
    version: "1.149",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Готовый ролик в чате больше не сбрасывается на серую заглушку при каждом обновлении чата, а окно просмотра не закрывается само",
      ],
      en: [
        "A ready reel in the chat no longer drops back to the grey placeholder on every chat update, and the player window no longer closes by itself",
      ],
    },
  },
  {
    version: "1.148",
    date: "2026-11-29",
    bullets: {
      ru: [
        "«Мой аккаунт» и «Режимы» открываются окном по центру: одна страница с «Учётной записью», «Режимами» (режим Reels и музыка автопилота), соцсетями, языком и темой. На телефоне - на весь экран",
        "Пункт «Профиль» в боковом меню стал «Режимы», остальное из него переехало в «Мой аккаунт»",
      ],
      en: [
        "«My account» and «Modes» now open as a centered window: one page with Account, Modes (Reels mode and autopilot music), social networks, language and theme. Full screen on phones",
        "The «Profile» item in the side menu is now «Modes», everything else moved into «My account»",
      ],
    },
  },
  {
    version: "1.147",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Из бокового меню убрали пункт «Подписка»: тарифы и оплата теперь только в меню профиля, «Оплата и подписка»",
      ],
      en: [
        "The «Subscription» item is gone from the side menu: plans and billing are now only in the profile menu, «Billing and subscription»",
      ],
    },
  },
  {
    version: "1.146",
    date: "2026-11-29",
    bullets: {
      ru: [
        "До разбора аккаунта «Пригласить друга», «Оплата и подписка» и «Партнерская программа» тоже с замком - нажатие ведёт в чат с разбором аккаунта",
      ],
      en: [
        "Before the unpacking, Invite a friend, Billing and the Partner program are locked too - a tap leads to the unpacking chat",
      ],
    },
  },
  {
    version: "1.145",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Меню профиля на телефоне: выбор языка раскрывается прямо в меню и больше не уезжает за край экрана",
      ],
      en: [
        "Profile menu on phones: the language choice now opens inside the menu instead of running off the edge of the screen",
      ],
    },
  },
  {
    version: "1.144",
    date: "2026-11-29",
    bullets: {
      ru: ["Поле ввода в пустом чате встало точно по центру, вступление - над ним"],
      en: ["The input in an empty chat is now exactly centered, with the intro above it"],
    },
  },
  {
    version: "1.143",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Пустой чат на телефоне больше не прокручивается: вступление над полем, само поле по центру",
      ],
      en: [
        "The empty chat no longer scrolls on a phone: the intro sits above the input and the input is centered",
      ],
    },
  },
  {
    version: "1.142",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Готовый ролик в чате, «Цехе» и медиаплане показывается превью с кнопкой «Смотреть»; пока ролик собирается, рядом с часами написано «Ролик собирается…», и превью появляется само",
        "Кнопка «Сохранить» на готовом ролике сразу скачивает mp4 с понятным именем, а там, где так нельзя, открывает «Поделиться»",
        "В «Цехе» убраны «Охватные ролики» и «Экспертные ролики»: остаются только ролики из экспресс-разбора аккаунта",
      ],
      en: [
        'A ready reel in the chat, workshop and media plan shows a preview with a Watch button; while it is being built, the clock says "Your reel is being built…" and the preview appears by itself',
        "The Save button on a ready reel downloads a named mp4 right away, and opens Share where a direct download is not possible",
        "The workshop no longer has Reach reels and Expert reels: only express unpacking reels are left",
      ],
    },
  },
  {
    version: "1.141",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Вместо шестерёнки внизу меню - блок профиля: аватар, имя и почта. По нажатию открывается меню",
        "В меню: «Мой аккаунт» (бывшие настройки), «Оплата и подписка», «Партнерская программа», «Язык», «Поддержка» и «Выйти»",
      ],
      en: [
        "The gear at the bottom of the menu is replaced by a profile block with your avatar, name and email. Tap it to open the menu",
        "The menu has My account (the old settings), Billing and subscription, Partner program, Language, Support and Sign out",
      ],
    },
  },
  {
    version: "1.140",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Пока ты не закончил экспресс-разбор аккаунта, разделы кабинета закрыты замком - открыт только чат с разбором аккаунта",
        "Разбор аккаунта считается пройденной, когда есть направление, подложки, хуки и твой первый запущенный ролик",
        "Telegram-бот до конца разбора аккаунта отвечает «Сначала сделай разбор аккаунта» и напоминает текущий шаг",
      ],
      en: [
        "Until you finish the express unpacking, cabinet sections are locked - only the unpacking chat is open",
        "The unpacking counts as done once you have a focus, backing videos, hooks and your first launched reel",
        'Until then the Telegram bot replies "Do the unpacking first" and reminds you of the current step',
      ],
    },
  },
  {
    version: "1.139",
    date: "2026-11-29",
    bullets: {
      ru: ["Пока чат пустой, поле ввода стоит ровно по центру экрана, а вступление - над ним"],
      en: [
        "While the chat is empty, the input sits exactly in the middle of the screen with the intro above it",
      ],
    },
  },
  {
    version: "1.138",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Пока автопилот выключен, ролики с датой в медиаплане сами не публикуются, а рядом с датой стоит метка «Опубликуется после включения автопилота»",
        "Когда включишь автопилот, ролики начнут выходить в свои дни, а те, чьё время уже прошло, встанут на ближайшие свободные слоты",
      ],
      en: [
        "While Autopilot is off, reels with a date in the media plan are not published on their own, and a label next to the date says they will go out once Autopilot is on",
        "When you turn Autopilot on, reels start going out on their days, and those whose time has passed move to the nearest free slots",
      ],
    },
  },
  {
    version: "1.137",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Загрузка подложек видна в чате: карточка на каждое видео с процентом, «готово» или «Повторить», а кнопка показывает «Загружаю 1 из 3»",
        "После «Показать хуки» сразу видно, что я подбираю хуки под твои подложки, - и в чате, и в Telegram-боте",
        "Когда бесплатные ролики закончились, сообщение об этом одно, а кнопка «Оформить подписку» закреплена над полем ввода",
      ],
      en: [
        'Backing uploads are visible in the chat: a card for each video with a percentage, done or Retry, and the button shows "Uploading 1 of 3"',
        'After "Show hooks" you immediately see that hooks are being picked for your videos - in the chat and in the Telegram bot',
        "When the free reels run out there is a single message about it, and the Subscribe button is pinned above the input",
      ],
    },
  },
  {
    version: "1.136",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Новое поле ввода в чате: большое, со скруглёнными краями, «+» для подложек слева, микрофон и круглая кнопка отправки справа",
        "Пока ты ещё ничего не написал, поле стоит по центру экрана, а с первым сообщением плавно уезжает вниз",
      ],
      en: [
        "New chat input: large and rounded, a «+» for backing videos on the left, a microphone and a round send button on the right",
        "Until you write anything the input sits in the middle of the screen, then smoothly slides to the bottom with your first message",
      ],
    },
  },
  {
    version: "1.135",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Экспресс-разбор аккаунта в новом порядке: после ответа я называю твоё направление и прошу загрузить 1-3 подложки, а хуки показываю уже под эти видео",
        "После хуков - следующее задание по состоянию аккаунта: собрать ролик, подключить соцсети и так далее - в чате на сайте и в Telegram-боте",
        "Предложение подключить Telegram появляется сразу после твоего первого ответа",
      ],
      en: [
        "Express unpacking in a new order: after your answer I name your focus and ask for 1-3 backing videos, then show hooks for those videos",
        "After the hooks - the next task based on your account: build a reel, connect socials and so on - in the site chat and the Telegram bot",
        "The offer to connect Telegram appears right after your first answer",
      ],
    },
  },
  {
    version: "1.134",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Автопилот теперь выключен, пока ты не прошёл разбор аккаунта, не сделал первые ролики и не дошёл до выбора тарифа",
        "Когда автопилот закрыт, переключатель недоступен, а рядом подсказка, что нужно сделать",
      ],
      en: [
        "Autopilot now stays off until you finish unpacking, make your first reels and reach choosing a plan",
        "While Autopilot is locked, its switch is disabled and a hint tells you what to do next",
      ],
    },
  },
  {
    version: "1.133",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Новое вступление экспресс-разбора аккаунта: сразу просит написать, чем ты занимаешься, без лишнего «Привет!»",
        "Предложение подключить Telegram появляется в чате после твоего первого ответа, а не при первом входе",
      ],
      en: [
        "New express unpacking intro: it asks right away what you do, without an extra greeting",
        "The offer to connect Telegram appears in the chat after your first answer, not on the first visit",
      ],
    },
  },
  {
    version: "1.132",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Помощник сам ведёт по шагам: сразу начинает разбор аккаунта, а после каждого ответа даёт следующее задание",
        "В Telegram-бот можно отправить голосовое или кружок - я распознаю речь и отвечу как на обычное сообщение",
        "Видео, отправленное боту, сохраняется в твои подложки - как при загрузке в кабинете",
      ],
      en: [
        "The assistant leads you step by step: it starts the unpacking right away and gives the next task after every answer",
        "You can send the Telegram bot a voice message or a video note - I transcribe it and reply as to a normal message",
        "A video sent to the bot is saved to your backing videos - just like an upload in the cabinet",
      ],
    },
  },
  {
    version: "1.131",
    date: "2026-11-29",
    bullets: {
      ru: [
        "На телефоне полоска «Подключить Telegram» закреплена под шапкой чата и не уезжает вверх с историей",
      ],
      en: [
        'On phones the "Connect Telegram" bar stays pinned under the chat header instead of scrolling away with the history',
      ],
    },
  },
  {
    version: "1.130",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Кнопка «Подключить Telegram» теперь всегда видна над чатом, а не теряется в начале истории",
        "В меню у «Чата» появился значок Telegram с точкой: зелёная - бот подключён, серая - нет",
        "По значку открывается окно, где можно подключить или отключить бота",
      ],
      en: [
        'The "Connect Telegram" button now stays visible above the chat instead of hiding at the top of the history',
        "The Chat item in the menu has a Telegram icon with a dot: green - the bot is connected, grey - it is not",
        "Tap the icon to connect or disconnect the bot",
      ],
    },
  },
  {
    version: "1.129",
    date: "2026-11-29",
    bullets: {
      ru: ["В превью Цеха на главной больше нет вкладки нарезки"],
      en: ["The Workshop preview on the home page no longer shows the cuts tab"],
    },
  },
  {
    version: "1.128",
    date: "2026-11-29",
    bullets: {
      ru: ["В вопросах на главной появился ответ, безопасно ли подключать аккаунты"],
      en: ["The FAQ on the home page now answers whether connecting accounts is safe"],
    },
  },
  {
    version: "1.127",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Скрыл нарезку видео с YouTube: в цехе остались только ролики с заголовками",
        "Убрал упоминания нарезки с главной, из тарифа и подсказок",
        "Прямая ссылка на нарезку теперь открывает цех с роликами с заголовками",
      ],
      en: [
        "YouTube video cuts are hidden: the workshop now only has reels with titles",
        "Removed mentions of cuts from the home page, the plan and the hints",
        "A direct link to cuts now opens the workshop on reels with titles",
      ],
    },
  },
  {
    version: "1.126",
    date: "2026-11-29",
    bullets: {
      ru: ["У переключателя автопилота на главной подписи «ВЫКЛ» и «ВКЛ» по бокам"],
      en: ['The Autopilot switch on the home page now has "OFF" and "ON" labels on the sides'],
    },
  },
  {
    version: "1.125",
    date: "2026-11-29",
    bullets: {
      ru: ["На переключателе автопилота на главной теперь подпись «ВКЛ/ВЫКЛ»"],
      en: ['The Autopilot switch on the home page now says "ON/OFF"'],
    },
  },
  {
    version: "1.124",
    date: "2026-11-29",
    bullets: {
      ru: ["Уточнил пояснение про автопилот на первом экране главной"],
      en: ["The Autopilot explanation on the first screen of the home page is clearer"],
    },
  },
  {
    version: "1.123",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Подзаголовок про автопилот на первом экране теперь про охваты и подписчиков",
        "Убрал точку в конце пояснения про автопилот",
      ],
      en: [
        "The Autopilot subheading on the first screen now mentions reach and followers",
        "Removed the period at the end of the Autopilot explanation",
      ],
    },
  },
  {
    version: "1.122",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Заголовок на первом экране главной теперь «Просто - включи автопилот»",
        "Обновил пояснение про автопилот на первом экране",
        "Бегунок переключателя «Автопилот» покачивается, когда наводишь курсор",
      ],
      en: [
        'The heading on the first screen of the home page is now "Just - turn on Autopilot"',
        "The Autopilot explanation on the first screen is updated",
        "The Autopilot switch knob rocks when you hover over it",
      ],
    },
  },
  {
    version: "1.121",
    date: "2026-11-29",
    bullets: {
      ru: [
        "В блоке «Весь кабинет» телефон со скрином раздела снова всегда на месте - и на компьютере, и на телефоне",
      ],
      en: [
        'In the "The whole cabinet" block, the phone with the section screenshot is always visible again - on computer and on phone',
      ],
    },
  },
  {
    version: "1.120",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Уточнил текст про автопилот на первом экране главной",
        "Переключатель «Автопилот» на главной ведёт на вход",
      ],
      en: [
        "The Autopilot offer on the first screen of the home page now has clearer wording",
        "The Autopilot switch on the home page takes you to sign in",
      ],
    },
  },
  {
    version: "1.119",
    date: "2026-11-29",
    bullets: {
      ru: [
        "На первом экране главной теперь оффер про автопилот: включил - система сама ведёт контент",
      ],
      en: [
        "The first screen of the home page now offers Autopilot: turn it on, and the system runs your content for you",
      ],
    },
  },
  {
    version: "1.118",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Во вкладке браузера теперь слоган «xReels на проводе, беру на себя всё, что не хочется делать руками»",
        "Иконка вкладки - тот же логотип xReels, что в шапке сайта",
        "Этот заголовок теперь и в превью ссылки",
      ],
      en: [
        'The browser tab now shows the slogan "xReels on the line, I take on everything you don\'t want to do by hand"',
        'The tab icon is the same "xReels" logo as in the site header',
        "The same title now appears in the link preview",
      ],
    },
  },
  {
    version: "1.117",
    date: "2026-11-29",
    bullets: {
      ru: [
        "В разделе «Чат» появилась кнопка «Подключить Telegram» - бот привязывается к твоему аккаунту в одно касание",
        "Всё из чата приходит в Telegram, а отвечать можно прямо там - варианты ответа стали кнопками",
        "Готовые ролики тоже приходят в бот - видео или ссылкой на кабинет",
      ],
      en: [
        'The Chat section has a "Connect Telegram" button - the bot links to your account in one tap',
        "Everything from the chat arrives in Telegram, and you can reply right there - answer options are buttons",
        "Finished reels arrive in the bot too - as a video or a link to the cabinet",
      ],
    },
  },
  {
    version: "1.116",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Блок «Весь кабинет» на главной теперь целиком помещается на один экран",
        "Картинки разделов в этом блоке открываются сразу",
        "Кнопка «Начать бесплатно» стала компактнее",
      ],
      en: [
        'The "The whole cabinet" block on the home page now fits on one screen',
        "Section screenshots in that block appear right away",
        'The "Start free" button is more compact',
      ],
    },
  },
  {
    version: "1.115",
    date: "2026-11-29",
    bullets: {
      ru: [
        "Вход и регистрация теперь работают как обычная страница входа - Safari и Chrome на компьютере предлагают сохранить почту и пароль",
        "После входа кабинет открывается заново, и браузер подставляет сохранённые данные в следующий раз",
      ],
      en: [
        "Sign in and sign up now behave like a regular login page - desktop Safari and Chrome offer to save your email and password",
        "After signing in the cabinet opens fresh, so the browser can fill your saved details next time",
      ],
    },
  },
  {
    version: "1.114",
    date: "2026-11-29",
    bullets: {
      ru: [
        "В настройках кнопка «Выйти» стоит в самом низу, после версии",
        "Переключатель темы теперь сразу под выбором языка",
        "Номер версии в настройках написан меньшим шрифтом",
      ],
      en: [
        "In Settings, Sign out is at the very bottom, after the version",
        "The theme switch now sits right under the language choice",
        "The version number in Settings is set in a smaller type size",
      ],
    },
  },
  {
    version: "1.113",
    date: "2026-11-28",
    bullets: {
      ru: ["С главной страницы убрана ссылка «Как это работает» в шапке"],
      en: ['The "How it works" link is gone from the header on the home page'],
    },
  },
  {
    version: "1.112",
    date: "2026-11-28",
    bullets: {
      ru: [
        "У готового ролика в чате снова видна обложка, а не чёрный кадр",
        "Предложение подписки в чате целиком видно над полем ввода, кнопка больше не прячется под ним",
      ],
      en: [
        "A finished reel in the chat shows its cover again, not a black frame",
        "The subscription offer in the chat stays fully visible above the input, the button is no longer hidden under it",
      ],
    },
  },
  {
    version: "1.111",
    date: "2026-11-28",
    bullets: {
      ru: [
        "Подпись автопилота в меню («Автопилот: ждёт» и другие состояния) теперь выглядит как ссылка - с пунктиром и стрелкой",
      ],
      en: [
        "The Autopilot label in the menu (Autopilot: waiting and the other states) now looks like a link - with a dotted underline and an arrow",
      ],
    },
  },
  {
    version: "1.110",
    date: "2026-11-28",
    bullets: {
      ru: [
        "На экране входа телефон и браузер могут сохранить почту и пароль и подставить их в следующий раз",
      ],
      en: [
        "On the sign-in screen your phone or browser can save your email and password and fill them in next time",
      ],
    },
  },
  {
    version: "1.108",
    date: "2026-11-28",
    bullets: {
      ru: ["На iPhone в тёмной теме у крестика в меню больше нет синей обводки"],
      en: ["On iPhone in dark theme the menu close button no longer shows a blue outline"],
    },
  },
  {
    version: "1.107",
    date: "2026-11-28",
    bullets: {
      ru: ["Раздел «Студия» теперь называется «Цех»: в меню, в кабинете и на главной странице"],
      en: [
        "The Studio section is now called Workshop: in the menu, the cabinet and on the home page",
      ],
    },
  },
  {
    version: "1.106",
    date: "2026-11-28",
    bullets: {
      ru: [
        "В меню кабинета разделы собраны в группы: Чат с меткой «главное», Производство и Настройки",
      ],
      en: ['The cabinet menu is now grouped: Chat with a "main" mark, Production, and Settings'],
    },
  },
  {
    version: "1.105",
    date: "2026-11-28",
    bullets: {
      ru: [
        "На главной странице появился блок «Весь кабинет»: разделы кабинета со скриншотами, листаются вкладками и свайпом",
      ],
      en: [
        'The home page has a new "The whole cabinet" block: cabinet sections with screenshots, switched by tabs or a swipe',
      ],
    },
  },
  {
    version: "1.104",
    date: "2026-11-28",
    bullets: {
      ru: [
        "На iPhone чат стал обычной страницей: при открытии и закрытии клавиатуры больше нет пустых полос, поле ввода стоит над клавиатурой",
      ],
      en: [
        "On iPhone the chat is now a regular page: no more blank gaps when the keyboard opens or closes, the input stays above the keyboard",
      ],
    },
  },
  {
    version: "1.103",
    date: "2026-11-28",
    bullets: {
      ru: [
        "На iPhone чат больше не съезжает вниз, когда открывается клавиатура: шапка стоит вверху, поле ввода - сразу над клавиатурой",
      ],
      en: [
        "On iPhone the chat no longer slides down when the keyboard opens: the header stays on top, the input sits right above the keyboard",
      ],
    },
  },
  {
    version: "1.102",
    date: "2026-11-28",
    bullets: {
      ru: [
        "На iPhone чат больше не «плывёт» при нажатии на поле ввода: шапка стоит на месте, поле сразу над клавиатурой, двигается только лента сообщений",
      ],
      en: [
        "On iPhone the chat no longer drifts when you tap the input: the header stays put, the field sits right above the keyboard, only the message feed scrolls",
      ],
    },
  },
  {
    version: "1.101",
    date: "2026-11-28",
    bullets: {
      ru: [
        "Предложение подписки в чате появляется один раз - когда готовы все три ролика экспресс-разбора аккаунта",
      ],
      en: [
        "The subscription offer in the chat appears once - when all three express-unpacking reels are ready",
      ],
    },
  },
  {
    version: "1.100",
    date: "2026-11-28",
    bullets: {
      ru: [
        "Ролики в чате снова идут в общей ленте по порядку, а после трёх готовых роликов появляется предложение полного разбора аккаунта",
      ],
      en: [
        "Reels in the chat are back in the shared feed in order, and after three ready reels the full unpacking offer appears",
      ],
    },
  },
  {
    version: "1.99",
    date: "2026-11-28",
    bullets: {
      ru: [
        "Для первых роликов хватает бесплатного экспресс-разбора аккаунта в чате: напиши, чем занимаешься, - и собирай три ролика со своими хуками. Шильдик «Сделай разбор аккаунта» остался только у тех, кто её ещё не прошёл",
        "Полный разбор аккаунта из 5 шагов теперь доступна с подпиской",
        "Когда три ролика готовы, чат один раз предложит полноценный разбор аккаунта с подпиской",
      ],
      en: [
        'The free express unpacking in the chat is enough for your first reels: tell me what you do and build three reels with your own hooks. The "Do your unpacking" banner stays only for those who haven\'t done it yet',
        "The 5-step full unpacking is now available with a subscription",
        "When your three reels are ready, the chat offers the full unpacking with a subscription once",
      ],
    },
  },
  {
    version: "1.98",
    date: "2026-11-28",
    bullets: {
      ru: [
        "Полный разбор аккаунта: 5 шагов про тебя, аудиторию, её боли и язык, конкурентов и твой голос - пока её нет, в кабинете висит «Сделай разбор аккаунта», а новые сборки ждут её",
        "Хуки, заголовки, описания и сценарии строятся по разборе аккаунта и не повторяются между твоими роликами",
        "Автопилот ставит разную музыку: трек не повторяется подряд и среди последних роликов",
      ],
      en: [
        'Full unpacking: 5 steps about you, your audience, their pains and words, competitors and your voice - until it\'s done the dashboard shows "Do your unpacking" and new builds wait for it',
        "Hooks, headlines, captions and scripts are built on the unpacking and don't repeat across your reels",
        "Autopilot uses varied music: a track doesn't repeat back to back or among your recent reels",
      ],
    },
  },
  {
    version: "1.97",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В «Медиаплане» карточка «Вышло» открывает «Статистику» - нажать можно на всю карточку или на слово «Статистике»",
      ],
      en: [
        "In the media plan, the Published card opens Stats - you can tap the whole card or the word Stats",
      ],
    },
  },
  {
    version: "1.96",
    date: "2026-11-27",
    bullets: {
      ru: [
        "На главной фото и видео больше не выталкивают текст при загрузке - для них сразу зарезервировано место",
        "Первый экран на iPhone больше не меняет высоту, когда панель Safari прячется или появляется",
      ],
      en: [
        "Photos and videos on the homepage no longer push the text down while they load - their space is reserved from the start",
        "The first screen on iPhone no longer changes height when the Safari toolbar hides or shows",
      ],
    },
  },
  {
    version: "1.95",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Кнопка «Поделиться» в «Пригласи друга» сразу вставляет в сообщение короткое приглашение с твоей ссылкой",
        "Если поделиться нельзя (например, на компьютере), «Поделиться» копирует приглашение вместе со ссылкой, а «Скопировать» - только ссылку",
      ],
      en: [
        "The «Share» button in «Invite a friend» now adds a short invite with your link to the message",
        "Where sharing isn't available (e.g. on a computer), «Share» copies the invite with the link, and «Copy» copies just the link",
      ],
    },
  },
  {
    version: "1.94",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Поле «Напиши тут» теперь только в разделе «Чат» - в остальных разделах его нет, и контент занимает это место",
        "Когда помощник направляет тебя в раздел, в ответе появляется ссылка - по ней сразу открывается нужный пункт меню",
      ],
      en: [
        "The Type here field is only in Chat now - other sections no longer show it, and the content uses that space",
        "When the assistant points you to a section, the reply includes a link that opens that menu item",
      ],
    },
  },
  {
    version: "1.93",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В превью ссылки теперь новая картинка и текст: ролики из твоих подложек с хуками и автопубликация в Instagram и TikTok",
      ],
      en: [
        "The link preview now has a new image and text: hook reels from your clips and autoposting to Instagram and TikTok",
      ],
    },
  },
  {
    version: "1.92",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Во вкладках Instagram и TikTok число «в плане» снова только по этой площадке: один ролик в обеих сетях считается как 1, а не как 2",
      ],
      en: [
        "On the Instagram and TikTok tabs, the Planned count is only for that platform again: a reel going to both networks counts as 1, not 2",
      ],
    },
  },
  {
    version: "1.91",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В сетке «Выходы по дням» строка «Всего» - сумма публикаций по площадкам: один ролик в Instagram и TikTok считается как 2",
        "Так же считают вкладка «Все» и карточки «В плане» и «Вышло»: это число выходов, а не уникальных роликов",
      ],
      en: [
        "In the Posts by day grid, the Total row is the sum of posts across platforms: one reel on Instagram and TikTok counts as 2",
        "The All tab and the Planned and Published cards use the same logic: they count posts, not unique reels",
      ],
    },
  },
  {
    version: "1.90",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В «Медиаплане» экран дня на телефоне открывается сверху: кнопка «Назад» и дата не прячутся под шапкой",
      ],
      en: [
        "In the media plan, the day screen on a phone opens from the top: the Back button and the date no longer hide under the header",
      ],
    },
  },
  {
    version: "1.89",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Экран дня в «Медиаплане» больше не узкий: на компьютере ролики встают сеткой, а «Назад» - кнопка со стрелкой",
        "Статус площадки - аккуратный чип: иконка, аккаунт и «Запланировано · 09:00» или «Вышло», без лишней даты и серой кнопки",
      ],
      en: [
        "The media plan day screen is no longer a narrow column: on desktop the reels sit in a grid, and Back is a button with an arrow",
        "Each platform status is a tidy chip: icon, account and «Scheduled · 09:00» or «Published», without repeating the date or a grey button",
      ],
    },
  },
  {
    version: "1.88",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Когда демо закончилось, в Студии теперь написано, что подписка оформляется в разделе «Подписка» в меню, а кнопка ведёт прямо туда",
      ],
      en: [
        "When the demo is over, the Studio now says you subscribe in the «Subscription» section of the menu, and the button takes you straight there",
      ],
    },
  },
  {
    version: "1.87",
    date: "2026-11-27",
    bullets: {
      ru: [
        "На главной странице на iPhone снова можно пролистать вниз - жест больше не возвращает вверх",
      ],
      en: ["The homepage on iPhone scrolls down again - a swipe no longer jumps back to the top"],
    },
  },
  {
    version: "1.86",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Плашка «Оформить подписку» больше не наезжает на карточки: она стоит прямо над полем «Напиши тут», а пока открыта клавиатура, прячется",
        "В строке сборки теперь число роликов, а не подложек: одна подложка с тремя хуками - «3 ролика»",
      ],
      en: [
        "The «Subscribe» bar no longer covers cards: it sits right above the «Write here» field and hides while the keyboard is open",
        "The build line now shows the number of reels, not clips: one clip with three hooks is «3 reels»",
      ],
    },
  },
  {
    version: "1.85",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В «Пригласи друга» понятно, как потратить баланс: вывести его нельзя, но им можно оплатить свою подписку - для этого есть кнопка «Написать администратору»",
      ],
      en: [
        "«Invite a friend» now explains the balance: it can't be withdrawn, but you can pay for your own subscription with it - use the «Message the admin» button",
      ],
    },
  },
  {
    version: "1.84",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В «Пригласи друга» начисления читаются проще: первая оплата или продление и сумма, последняя строка не прячется под кнопкой подписки",
      ],
      en: [
        "Earnings in «Invite a friend» are easier to read: first payment or renewal with the amount, and the last row no longer hides under the subscribe button",
      ],
    },
  },
  {
    version: "1.83",
    date: "2026-11-27",
    bullets: {
      ru: [
        "«Календарь» стал «Медиапланом»: вкладки Instagram и TikTok, следующий выход с обратным отсчётом, сетка выходов по дням недели, список роликов в плане и превью ленты",
        "«Библиотека» - сетка всех роликов с обложками и фильтрами «Все», «В плане», «Вышли», «Охватные» и другими; по нажатию - плеер, дата выхода, описание и действия",
        "Вышедшие ролики теперь в фильтре «Вышли», отдельного архива больше нет. Просмотры берутся из «Статистики»",
      ],
      en: [
        "Calendar is now the Media plan: Instagram and TikTok tabs, the next post with a countdown, a week grid of posts, the planned reels list and a feed preview",
        "The Library is a grid of all your reels with covers and filters (All, Planned, Published, Reach and more); tap a reel for the player, post date, caption and actions",
        "Published reels now live in the Published filter, there is no separate archive. Views come from Stats",
      ],
    },
  },
  {
    version: "1.82",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Под тумблером автопилота появилась кнопка «Пригласить друга»: там твоя ссылка, переходы, регистрации, оплатившие и баланс",
        "С каждой оплаты друга - первой, продлений и доп. аккаунтов - тебе на баланс приходит 20%",
        "Настройки на телефоне открываются на всю ширину, без серой полосы слева",
      ],
      en: [
        "A new «Invite a friend» button under the autopilot switch: your link, visits, sign-ups, paying friends and balance",
        "You get 20% of every payment your friend makes - the first one, renewals and extra accounts",
        "Settings on phones now open full width, without the grey strip on the left",
      ],
    },
  },
  {
    version: "1.81",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Вопросы вроде «кто твой создатель» во время знакомства больше не принимаются за направление: помощник отвечает и снова задаёт свой вопрос",
        "В описаниях к хукам обращение к зрителю теперь на «ты»: «напиши в комментариях»",
      ],
      en: [
        "Questions like «who made you» during setup are no longer taken as your focus: the assistant answers and asks the step question again",
        "Hook captions now address the viewer informally: «comment below», not a formal «please write»",
      ],
    },
  },
  {
    version: "1.80",
    date: "2026-11-27",
    bullets: {
      ru: [
        "В нижней панели больше нет второй шестерёнки: настройки открываются из меню, на телефоне - из шторки",
        "Подсказка в поле ввода на всех экранах кабинета одна - «Напиши тут»",
      ],
      en: [
        "The bottom bar no longer has a second settings gear: settings open from the menu, and on a phone from the drawer",
        "The input hint is the same on every cabinet screen: «Type here»",
      ],
    },
  },
  {
    version: "1.79",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Подписка теперь отдельный раздел кабинета, а не карточка в ленте чата",
        "Пункт «Подписка» в меню и кнопка «Оформить подписку» в чате открывают этот раздел",
      ],
      en: [
        "Subscription is now a separate cabinet section, not a card in the chat feed",
        "The Subscription menu item and the Subscribe button in chat open this section",
      ],
    },
  },
  {
    version: "1.78",
    date: "2026-11-27",
    bullets: {
      ru: [
        "Больше не обещаем «42 ролика из 14 подложек»: такой сборки нет. На главной, в подписке и в превью ссылки пишем про ролики из подложек с хуками и автопубликацию",
        "В превью ссылки теперь название xReels, а не «Trygrowig»",
      ],
      en: [
        "We no longer promise «42 reels from 14 clips»: that build does not exist. The site, the subscription card and the link preview now talk about hook reels from your clips and autoposting",
        "The link preview now shows the name «xReels», not «Trygrowig»",
      ],
    },
  },
  {
    version: "1.77",
    date: "2026-11-26",
    bullets: {
      ru: [
        "В бесплатной версии чат сразу говорит, что сделает твой экспресс-разбор аккаунта, а после первых готовых роликов один раз предложит полную",
        "В полном разборе аккаунта сценарии теперь не теряются: если с первого раза не получилось, они собираются ещё раз",
        "В поле чата теперь подсказка «Напиши тут»",
      ],
      en: [
        "In the free version the chat says right away that it will make your express unpacking, and after your first ready videos it offers the full one once",
        "Scripts no longer go missing from the full unpacking: if the first try fails, they are generated again",
        "The chat field now says «Type here»",
      ],
    },
  },
  {
    version: "1.76",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Ответ помощника не теряется, даже если ты перезагрузил страницу, пока он думал - он появится сам",
        "После «Всё верно» твои сообщения и просьбы переписать хуки идут обычным чатом внизу, без повторного «Что поменять?»",
        "На iPhone поле «Написать в чат» стоит прямо над клавиатурой, а помощник больше не путает тебя служебными названиями",
      ],
      en: [
        "The assistant's reply is no longer lost if you reload while it is thinking - it shows up on its own",
        "After «Looks right» your messages and hook rewrite requests go to the normal chat at the bottom, without asking «What to change?» again",
        "On iPhone the «Message chat» field sits right above the keyboard, and the assistant no longer confuses you with technical names",
      ],
    },
  },
  {
    version: "1.75",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Твои сообщения в чате и ответы на них сохраняются после перезагрузки, короткие стоят в одну строку и слова не рвутся посередине",
        "В нижней панели «Написать в чат» нет отдельной кнопки чата: напиши сообщение и нажми стрелку - оно уйдёт в чат",
        "На iPhone кабинет больше не увеличивается при нажатии на поле и не уезжает вбок",
      ],
      en: [
        "Your chat messages and replies are saved across reloads, short ones stay on one line and words no longer break in the middle",
        "The «Message chat» bar has no separate chat button: type a message and tap the arrow to send it to the chat",
        "On iPhone the dashboard no longer zooms in when you tap a field and no longer shifts sideways",
      ],
    },
  },
  {
    version: "1.74",
    date: "2026-11-26",
    bullets: {
      ru: ["Подсказки в поле чата стали короче и на телефоне помещаются целиком в одну строку"],
      en: ["Chat field hints are shorter and fit fully on one line on phones"],
    },
  },
  {
    version: "1.73",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Экран загрузки держится, пока кабинет и чат не загрузятся целиком - без пустого белого экрана",
        "«Чат» снова первый в меню, а по логотипу «xReels.» ты сразу попадаешь в чат",
      ],
      en: [
        "The loading screen now stays until the dashboard and chat have fully loaded - no more blank white screen",
        "«Chat» is back as the first menu item, and the «xReels.» logo takes you straight to the chat",
      ],
    },
  },
  {
    version: "1.72",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Экран загрузки кабинета больше не сбрасывается при открытии страницы и остаётся по центру, пока данные не пришли",
      ],
      en: [
        "The dashboard loading screen no longer resets when the page opens and stays centered until the data has arrived",
      ],
    },
  },
  {
    version: "1.71",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Пока кабинет загружается, по центру экрана по очереди печатаются короткие строки о том, что умеет кабинет",
      ],
      en: [
        "While the dashboard is loading, short lines about what the product does type out in the center of the screen",
      ],
    },
  },
  {
    version: "1.70",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Если постановка ролика в публикацию не удалась, ошибка больше не пропадает: слот не остаётся пустым без следа, и автопилот повторит попытку",
        "Старый пост, который остался в очереди после смены ролика на слоте, снимается, чтобы в ту же минуту не ушли два ролика",
      ],
      en: [
        "If scheduling a reel for publication fails, the error is kept: the slot is not left empty without a trace, and autopilot will try again",
        "An old post that stayed in the queue after the reel on a slot was replaced is removed, so two reels do not go out at the same minute",
      ],
    },
  },
  {
    version: "1.69",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Поле чата снова всегда внизу экрана и чуть выше края: обёртка ленты больше не растягивает кабинет ниже окна",
      ],
      en: [
        "The chat field stays at the bottom of the screen again, a little above the edge: the thread wrapper no longer stretches the dashboard past the window",
      ],
    },
  },
  {
    version: "1.68",
    date: "2026-11-26",
    bullets: {
      ru: [
        "Автопилот снова ставит в публикацию ролики, которые уже стоят в календаре, но пост не создался - ближайшие слоты не будут пропущены из-за сбоя постановки",
        "Короткое знакомство без подписки называется «экспресс-разбор аккаунта», а полный разбор после оплаты - «полный разбор аккаунта»",
        "Поле чата чуть выше нижнего края, кнопка подписки держится в этой же панели, а новые сообщения и статусы сборки ролика появляются в самом низу ленты",
      ],
      en: [
        "Autopilot again schedules reels that already have a calendar slot but never got a post, so the next slots are not skipped after a scheduling glitch",
        "The short free intro is now called Express unpacking, and the full review after payment is Full unpacking",
        "The chat field sits a little higher, the subscribe button stays in that same bar, and new messages and video-build status appear at the very bottom of the thread",
      ],
    },
  },
  {
    version: "1.67",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Кабинет больше не растягивается ниже экрана: поле чата и нижняя панель «Написать в чат» остаются на виду, а длинные разделы вроде статистики крутятся внутри",
      ],
      en: [
        "The dashboard no longer grows taller than the screen: the chat field and the Message chat bar stay in view, and long sections like Statistics scroll inside",
      ],
    },
  },
  {
    version: "1.66",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Чат убран из бокового меню на компьютере и на телефоне. Из любого другого раздела в него можно вернуться полем и кнопкой в нижней панели, в том числе в режиме просмотра как пользователь",
        "Статистика на узком экране больше не уезжает вбок: карточки, периоды и длинные цифры влезают в ширину телефона",
        "В чате приветствия и «как дела» больше не сохраняются как ответы профиля, поле очищается после отправки, кнопка «К новым сообщениям» не перекрывает ролик",
      ],
      en: [
        "Chat is gone from the side menu on both the computer and the phone. From any other section you get back to it with the field and button in the bottom bar, including in view-as-user mode",
        "Statistics no longer overflow sideways on a narrow screen: cards, period chips and long numbers fit the phone width",
        "In chat, greetings and small talk are no longer saved as profile answers, the field clears after send, and Jump to latest no longer covers the reel",
      ],
    },
  },
  {
    version: "1.65",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Новое сообщение в чате сразу появляется в самом низу, под готовым роликом, и больше не всплывает над ним на мгновение",
        "На телефоне «Чат» убран из меню: открывается кнопкой в нижней панели. В меню снова есть «Профиль»: почта, подписка, соцсети, режим Reels, музыка и выход",
        "В карточке подписки - полный и точный список того, что входит в 1 590 ₽/мес, с лимитами как в кабинете",
      ],
      en: [
        "A new chat message now appears at the very bottom, under the ready reel, and no longer flashes above it first",
        "On the phone, Chat is gone from the menu: open it from the bottom bar. Profile is back: email, subscription, socials, Reels mode, music and sign out",
        "The subscription card lists everything included in 1,590 ₽/mo, with the same limits as in the dashboard",
      ],
    },
  },
  {
    version: "1.64",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Чат не перескакивает вверх: новые сообщения всегда внизу, поле ввода никогда не блокируется, можно ответить текстом или голосом. Из любого раздела можно написать помощнику - он знает, где ты, и по вопросам вроде «какие ролики выйдут завтра» показывает карточку из календаря",
        "Настройки открываются шестерёнкой, отдельного «Профиля» больше нет: режим Reels и музыка - в автопилоте. Внизу разделов - поле «Написать в чат». Знакомство только в чате, старый онбординг больше сам не всплывает",
        "Убрали лишние кнопки из чата и кнопки обновления в студии. Рядом с аккаунтом видны площадка и имя",
      ],
      en: [
        "Chat stays at the bottom: new messages always append there, the composer is never locked, and you can answer by typing or by voice. From any section you can message the helper - it knows where you are, and questions like “what reels go out tomorrow” show a card from the calendar",
        "Settings open from the gear, and Profile is gone: Reels mode and music live in Autopilot. Non-chat sections have a Message chat field at the bottom. Onboarding happens only in the chat - the old flow no longer pops up on its own",
        "Watermark mentions are gone, extra chat buttons are gone, and Studio no longer has Refresh or Upload more. Account handles now show the platform next to the name",
      ],
    },
  },
  {
    version: "1.63",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Ролики без водяного знака у всех, в том числе в демо. «Оформить подписку» снова ведёт на оплату, а в карточке подписки - точный список того, что она открывает",
        "В чате слева от поля - кнопка «Загрузить» со счётчиком подложек: лента миниатюр под полем, загрузка новых и выбор подложки для следующего видео. Готовый ролик закрепляется внизу чата",
        "Боковая панель проще: «Библиотека», «Календарь», «Соцсети» и «Профиль» - отдельные пункты без вкладок, архив - кнопкой в «Библиотеке», тема - в «Настройках», на телефоне аккаунт внизу шторки",
      ],
      en: [
        "No watermark on any reel, demo included. Subscribe takes you to payment again, and the subscription card lists exactly what it unlocks",
        "In the chat, an Upload button with a backgrounds counter sits left of the field: a thumbnail strip under it, new uploads and picking the background for the next video. A finished reel is pinned at the bottom of the chat",
        "A simpler sidebar: Library, Calendar, Socials and Profile are separate items without tabs, the archive is a button in Library, the theme lives in Settings, and on the phone the account sits at the bottom of the drawer",
      ],
    },
  },
  {
    version: "1.62",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Чат - главный экран кабинета: под каждым хуком кнопка «Создать видео», ролик собирается прямо в чате, готовые видео появляются карточками - выбери их и опубликуй или поставь в расписание. «Оформить подписку» - тоже здесь, без отдельной страницы тарифов",
        "Новая боковая панель: все разделы, автопилот, направление и тема слева, панель сворачивается в полосу иконок. На телефоне - шторка по кнопке в левом верхнем углу",
        "Поле ввода в чате видно всегда, а окна подтверждения (например, выключение автопилота) больше не прячутся под панелью",
      ],
      en: [
        "Chat is now the main screen: every hook has a Create video button, the reel is built right in the chat and finished videos show up as cards - select them and publish or schedule. Subscribe is here too, no separate plans page",
        "A new sidebar: all sections, Autopilot, focus and theme on the left, and it collapses into an icon rail. On the phone it is a drawer behind the top-left button",
        "The chat message field is always visible, and confirmation windows (like turning Autopilot off) no longer hide under the panel",
      ],
    },
  },
  {
    version: "1.61",
    date: "2026-11-25",
    bullets: {
      ru: [
        "В меню кабинета появилась вкладка «Чат»: продолжи знакомство с того места, где остановился, уточни ответы или пройди заново - «Пройти онбординг заново» теперь всегда начинает с первого вопроса",
        "Весь сайт в едином монохромном стиле, как чат: кабинет, соцсети, статистика, студия, библиотека, календарь, профиль, настройки, тарифы и главная. «Расписание публикаций» в меню чата открывает календарь",
        "Тёмная и светлая тема для всего сайта - по умолчанию как в системе, а в «Настройках» можно выбрать «Тёмная», «Светлая» или «Как в системе». Выбор общий для чата и кабинета",
      ],
      en: [
        "The dashboard menu now has a Chat tab: continue onboarding where you left off, refine your answers or start over - Restart onboarding now always begins with the first question",
        "The whole site now shares the chat's monochrome style: dashboard, social accounts, statistics, studio, library, calendar, profile, settings, plans and the home page. Posting schedule in the chat menu opens the calendar",
        "Dark and light themes for the whole site - System by default, and in Settings you can pick Dark, Light or System. One choice for the chat and the dashboard",
      ],
    },
  },
  {
    version: "1.60",
    date: "2026-11-25",
    bullets: {
      ru: [
        "С подпиской можно подключить сколько угодно аккаунтов Instagram и TikTok: в «Профиле» → «Соцсети» кнопка «Подключить ещё», у каждого аккаунта своё «Отключить»",
        "В окне «Опубликовать» отмечаешь нужные аккаунты, а автопилот выкладывает ролики во все аккаунты, где он включён - переключатель у каждого аккаунта",
        "В «Статистике» можно смотреть цифры по каждому аккаунту отдельно или по всем вместе",
      ],
      en: [
        "With a subscription you can connect as many Instagram and TikTok accounts as you like: «Connect another» in Profile → Social networks, and each account has its own Disconnect",
        "In the Publish window you pick the accounts, and Autopilot posts to every account where it is on - each account has its own switch",
        "Statistics shows numbers for each account separately or for all of them together",
      ],
    },
  },
  {
    version: "1.59",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Знакомство выглядит как живой чат: сообщения бота печатаются по буквам, пока он думает - видны три точки, а поле ввода всегда внизу",
        "Чат сам подстраивается под тёмную или светлую тему телефона. В настройках чата (шестерёнка внизу) можно выбрать тему вручную: «Тёмная», «Светлая» или «Как в системе»",
        "Кнопка слева сверху открывает «Боты и автоматизация»: автопилот, расписание публикаций и нарезку видео можно открыть прямо из чата",
      ],
      en: [
        "Onboarding now looks like a live chat: bot messages type out letter by letter, three dots show while it thinks, and the input stays at the bottom",
        "The chat follows your phone's dark or light theme. In chat settings (gear at the bottom) you can pick Dark, Light or System yourself",
        "The top-left button opens Bots and automation: Autopilot, the posting schedule and video cuts are one tap away from the chat",
      ],
    },
  },
  {
    version: "1.58",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Под каждым заголовком и хуком в знакомстве теперь есть короткое описание ролика для Instagram и TikTok - его можно скопировать, а автопилот подставит его к ролику",
        "Без подписки знакомство короткое: ты пишешь направление своими словами и сразу получаешь первые хуки, а полный разбор аккаунта и сборка роликов открываются с тарифом",
        "С подпиской чат идёт полностью: ссылки, уточнения, заголовки с описаниями и сборка трёх роликов. Если ты уже прошёл короткий чат, продолжим с твоих ответов, а не сначала",
      ],
      en: [
        "Each headline and hook in onboarding now has a short Instagram and TikTok caption you can copy, and Autopilot will use it on the reel",
        "Without a subscription, onboarding is short: you describe your focus in your own words and get the first hooks, and the full unpacking plus building reels opens with a plan",
        "With a subscription the chat is full: links, refinements, headlines with captions and a three-reel build. If you already did the short chat, we continue from your answers instead of starting over",
      ],
    },
  },
  {
    version: "1.57",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Знакомство теперь идёт как чат: вопросы по одному, ответ можно выбрать кнопкой или написать, а любой прошлый ответ - поправить",
        "Можно прислать ссылку на Telegram-канал, Instagram или сайт - посмотрим, что там, и подскажем, что подтянуть в шапке",
        "Направление определяется само, а в конце сразу готовит заголовки, хуки и сценарии под тебя. Пройти заново можно в «Профиле»",
      ],
      en: [
        "Onboarding is now a chat: one question at a time, answer with a button or your own words, and edit any previous answer",
        "Send a link to your Telegram channel, Instagram or website and we'll review it and suggest what to improve",
        "Your focus is detected automatically, and we prepare headlines, hooks and scripts for you. You can retake it in Profile",
      ],
    },
  },
  {
    version: "1.56",
    date: "2026-11-25",
    bullets: {
      ru: [
        "Вместо ниши теперь направление, и их три: недвижимость, МЛМ / сетевой бизнес и личный блог / эксперт",
        "Внутри направления можно уточнить, кто ты: риелтор или брокер, психолог, таролог или свой вариант",
        "Хуки и сценарные ролики пишутся с учётом этого уточнения, а для личного блога сценарии теперь про жизнь, а не про клиентов",
      ],
      en: [
        "Niches are now called focus, and there are three: real estate, MLM / network marketing and personal blog / expert",
        "Inside a focus you can say what exactly you do: realtor or broker, psychologist, tarot reader or your own option",
        "Hooks and scenario reels take this into account, and personal blog stories are now about life, not clients",
      ],
    },
  },
  {
    version: "1.55",
    date: "2026-11-25",
    bullets: {
      ru: [
        "В меню появился раздел «Статистика»: просмотры, кодовые слова и комментарии за 7, 30 или 90 дней со сравнением с прошлым периодом",
        "Цифры видно отдельно по Instagram и TikTok, а воронка показывает путь от просмотра до комментария",
        "Если соцсеть ещё не отдала цифры, честно пишем «Нет данных»",
      ],
      en: [
        "New Statistics section in the menu: views, code words and comments for 7, 30 or 90 days compared with the previous period",
        "Numbers are split by Instagram and TikTok, and a funnel shows the path from a view to a comment",
        "When a social network has not shared the numbers yet, we say No data",
      ],
    },
  },
  {
    version: "1.54",
    date: "2026-11-25",
    bullets: {
      ru: [
        "В шапке кабинета появился переключатель автопилота: видно, включён он или выключен, и его можно сразу переключить",
        "Если подписки нет, переключатель откроет выбор тарифа, а не включит автопилот",
      ],
      en: [
        "The cabinet header now has an Autopilot switch: you can see whether it is on or off and turn it right there",
        "If you have no subscription, the switch opens the plan picker instead of turning Autopilot on",
      ],
    },
  },
  {
    version: "1.53",
    date: "2026-11-24",
    bullets: {
      ru: [
        "Разделы «Трендовые ролики» (вкладка «Охватные ролики») и «Экспертные ролики» временно скрыты - откроем чуть позже",
      ],
      en: [
        "The Trending reels section (Reach reels tab) and Expert reels are temporarily hidden - we'll open them a bit later",
      ],
    },
  },
  {
    version: "1.52",
    date: "2026-11-24",
    bullets: {
      ru: [
        "Автопилот больше не собирает лишние ролики, если сегодняшний слот уже прошёл пустым - держит запас только на сегодня и завтра",
        "Ролики, которые стояли в календаре без публикации, после включения автопилота и переноса пропущенного слота снова уходят в соцсети сами",
      ],
      en: [
        "Autopilot no longer builds extra reels when today's slot has already passed empty - it keeps a buffer for today and tomorrow only",
        "Reels that sat in the calendar without a post now get published again after you turn autopilot back on or a missed slot moves",
      ],
    },
  },
  {
    version: "1.51",
    date: "2026-11-24",
    bullets: {
      ru: [
        "Подписку оплачиваешь картой РФ или зарубежной картой - СБП убрали, для подписки он не работает",
        "В «Соцсетях» видно, что подключить Instagram, TikTok и Facebook можно после подписки, и сразу есть кнопка «Выбрать тариф»",
        "Когда демо закончилось, автопилот честно пишет, что ждёт подписку, а не просит загрузить подложки",
      ],
      en: [
        "Pay for the subscription with a Russian or international card - SBP is gone, it doesn't work for subscriptions",
        "Social networks now say you can connect Instagram, TikTok and Facebook after subscribing, with a Choose a plan button",
        "When the demo is over, autopilot says it's waiting for a subscription instead of asking for new clips",
      ],
    },
  },
  {
    version: "1.50",
    date: "2026-11-24",
    bullets: {
      ru: [
        "Клипы из «Нарезки видео» можно поставить в календарь: на ближайший свободный слот или на выбранный день и время",
        "Там же можно сразу опубликовать клип в Instagram, TikTok или Facebook с твоей подписью",
        "Автопилот клипы из нарезки сам не выкладывает - только когда ты нажмёшь",
      ],
      en: [
        "Clips from Video cuts can go to the calendar: the nearest free slot or a day and time you pick",
        "You can also publish a clip right away to Instagram, TikTok or Facebook with your caption",
        "Autopilot never posts cut clips on its own - only when you press the button",
      ],
    },
  },
  {
    version: "1.49",
    date: "2026-11-24",
    bullets: {
      ru: [
        "При подключении Instagram и Facebook сразу открывается вход самой сети, без лишних экранов",
        "Если нужно выбрать страницу Facebook или аккаунт Instagram, выбор идёт на нашей странице, в том же стиле, что и кабинет",
      ],
      en: [
        "Connecting Instagram and Facebook now opens the network's own login, without extra screens",
        "If you need to pick a Facebook Page or Instagram account, the choice is on our page, styled like the cabinet",
      ],
    },
  },
  {
    version: "1.48",
    date: "2026-11-24",
    bullets: {
      ru: [
        "Автопилот собирает и сценарные ролики: в «Профиле» выбери «Простые», «Сценарные» или «Чередовать»",
        "По умолчанию автопилот чередует: то простые ролики, то сценарные",
      ],
      en: [
        "Autopilot now makes scenario reels too: pick Simple, Scenario or Alternate in Profile",
        "By default autopilot alternates: simple reels one time, scenario reels the next",
      ],
    },
  },
  {
    version: "1.47",
    date: "2026-11-24",
    bullets: {
      ru: ["«Нарезка видео» теперь входит в подписку: без неё вкладка видна, но нарезать нельзя"],
      en: ["Video cuts are now part of the subscription: without it the tab is visible but locked"],
    },
  },
  {
    version: "1.46",
    date: "2026-11-19",
    bullets: {
      ru: ["«Нарезка видео» открывается сразу с поля для ссылки, без блока подложек"],
      en: ["Video cuts now opens straight to the link field, without the backdrops block"],
    },
  },
  {
    version: "1.45",
    date: "2026-11-19",
    bullets: {
      ru: [
        "Новый раздел «Нарезка видео» в «Студии»: вставь ссылку на YouTube - нарежем 3-5 ярких моментов в вертикальные клипы со звуком",
        "К каждому клипу готова подпись с хэштегами: её можно поправить и скопировать",
        "Ничего не выкладываем сами: смотришь клипы, отмечаешь нужные и скачиваешь",
      ],
      en: [
        "New Video cuts section in Studio: paste a YouTube link and we cut 3-5 highlights into vertical clips with sound",
        "Each clip comes with a caption and hashtags you can edit and copy",
        "Nothing is posted for you: watch the clips, pick the ones you want and download them",
      ],
    },
  },
  {
    version: "1.44",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Публикация в соцсети - отдельная подписка на каждый аккаунт: 600 ₽/мес. Кнопка «Оплатить автопубликацию» - в «Профиле» → «Соцсети»",
        "Без неё ролики по-прежнему собираются и встают в календарь: их можно скачать и скопировать подпись",
        "Если ты уже подписан, публикация в подключённые аккаунты остаётся бесплатной до конца оплаченного периода",
      ],
      en: [
        "Posting to social networks is now a separate subscription per account: $7.32/mo. Pay for autoposting in Profile → Social networks",
        "Without it, reels are still built and placed in the calendar: you can download them and copy the caption",
        "If you already subscribe, posting to connected accounts stays free until the end of your paid period",
      ],
    },
  },
  {
    version: "1.43",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Настройки автопилота, режима Reels и музыки переехали в самый верх «Профиля»",
        "В «Библиотеке» строка «Автопилот включён» или «Автопилот выключен» открывает эти настройки",
        "В «Студии» вверху выбор: «Включить автопилот» или «Создать видео»",
      ],
      en: [
        "Autopilot, Reels mode and music settings moved to the top of Profile",
        "In Library, the Autopilot is on or Autopilot is off line opens those settings",
        "At the top of Studio you choose: Turn on Autopilot or Create video",
      ],
    },
  },
  {
    version: "1.42",
    date: "2026-11-18",
    bullets: {
      ru: [
        "По умолчанию автопилот включён, режим Reels - пробный с автопереносом в ленту, если зайдёт, музыка - трендовая, звук ролика не оставляем",
      ],
      en: [
        "By default Autopilot is on, Reels mode is Trial with auto-move to the main feed if it does well, music is trending, and the reel's own sound is not kept",
      ],
    },
  },
  {
    version: "1.41",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Музыка автопилота - один переключатель, как у «Автопилота» и режима Reels: «Без музыки» или «Трендовая музыка»",
      ],
      en: [
        "Autopilot music is now a single switch, like Autopilot and Reels mode: No music or Trending music",
      ],
    },
  },
  {
    version: "1.40",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Режим Reels (основная лента или пробные) теперь меняется только переключателем рядом с «Автопилотом», из «Профиля» блок убран",
      ],
      en: [
        "Reels mode (main feed or trial) is now changed only with the switch next to Autopilot, the block is gone from Profile",
      ],
    },
  },
  {
    version: "1.39",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Фоновая дозаправка автопилота больше не тратит демо-квоту: ролики сами собираются только при активной подписке",
      ],
      en: [
        "Background autopilot refill no longer uses the demo quota: reels are built on their own only with an active subscription",
      ],
    },
  },
  {
    version: "1.38",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В автопилоте можно выбрать музыку: трендовая автоматически, свой трек или без музыки",
        "Отложенная публикация по расписанию ставит выбранную музыку в Instagram (и трендовый коммерческий трек в TikTok, если аккаунт это умеет)",
        "Если Instagram подключён не через Facebook, ролики выйдут без музыки - покажем подсказку, как переподключить",
      ],
      en: [
        "Autopilot now has music: trending automatically, your own track, or no music",
        "Scheduled auto-publish applies the chosen music on Instagram (and a trending commercial track on TikTok if the account supports it)",
        "If Instagram isn't connected through Facebook, reels go out without music - we'll show how to reconnect",
      ],
    },
  },
  {
    version: "1.37",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Автопилот сам пополняет запас роликов на завтра, даже если кабинет не открывать",
        "Как только ролик собран, он встаёт в слот календаря и уходит в отложенную публикацию по расписанию",
      ],
      en: [
        "Autopilot now refills tomorrow's buffer of reels even if you never open the cabinet",
        "As soon as a reel is built, it gets a calendar slot and is scheduled to publish on time",
      ],
    },
  },
  {
    version: "1.36",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Во вкладке «Ролики с заголовками» перед сборкой можно выбрать «Простые ролики» или «Сценарные ролики»",
        "Сценарные ролики: на видео история клиента из твоей ниши на белой плашке, к ролику длинное цепляющее описание. Кодового слова в них нет",
        "У готовых сценарных роликов метка «Сценарный»",
      ],
      en: [
        "In Reels with hooks you can now choose Simple reels or Story reels before building",
        "Story reels show a client story from your niche on a white plate, with a long hooky caption. They have no code word",
        "Finished story reels are marked Story",
      ],
    },
  },
  {
    version: "1.35",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В «Библиотеке» появилась вкладка «Архив»: опубликованные ролики уходят туда сами и больше не занимают список готовых",
        "В «Роликах с заголовками» ролики за сегодня и вчера листаются в ряд, а более старые собраны в блок «Старше 2 дней»",
        "Убрали лишнюю подсказку, пока автопилот собирает ролик",
      ],
      en: [
        "The Library now has an Archive tab: published reels move there on their own and no longer stay in the ready list",
        "In Reels with hooks, today's and yesterday's reels scroll in a row, and older ones sit in an Older than 2 days block",
        "Removed the extra hint shown while Autopilot is building a reel",
      ],
    },
  },
  {
    version: "1.34",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Рядом с «Автопилотом» появился переключатель «Режим Reels»: основная лента или пробные Reels, сохраняется сразу",
        "У пробного режима там же можно включить автоперенос в основную ленту, если ролик зайдёт",
      ],
      en: [
        "A Reels mode switch next to Autopilot: main feed or trial reels, saved right away",
        "With trial mode on you can also turn on moving the reel to the main feed if it performs well",
      ],
    },
  },
  {
    version: "1.33",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Автопилот крутит подложки по кругу в порядке загрузки: одна и та же подложка снова попадает в ролик с новым хуком",
        "Новые загрузки встают в конец круга, битые файлы пропускаются",
        "Просим загрузить подложку, только если в библиотеке ни одной",
      ],
      en: [
        "Autopilot reuses clips in a circle in upload order: the same clip comes back in a new reel with a new hook",
        "New uploads join the end of the circle, and damaged files are skipped",
        "We'll only ask you to upload a clip when the library is empty",
      ],
    },
  },
  {
    version: "1.32",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В кабинете появился автопилот: свободные подложки сами собираются в ролики с хуками и встают в календарь",
        "На завтра всегда готовится запас роликов по числу слотов публикации, а если подложек мало - попросим загрузить ещё",
        "Если автопилот выключен, сборка и публикация ждут твоих кнопок «Наложить хуки» и «Опубликовать»",
      ],
      en: [
        "The cabinet now has Autopilot: free clips are built into reels with hooks and placed on the calendar on their own",
        "A one-day buffer of reels is kept ready for tomorrow, matching your posting slots, and we'll ask you to upload more clips if there aren't enough",
        "When Autopilot is off, building and publishing wait for your Apply hooks and Publish buttons",
      ],
    },
  },
  {
    version: "1.31",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Пробные Reels в Instagram: в «Профиле» можно выбрать, куда выкладывать ролики - в основную ленту или пробными, которые сначала видят те, кто на тебя не подписан",
        "У пробных роликов можно включить автоперенос в основную ленту, если ролик зайдёт",
        "В окне «Опубликовать» режим можно поменять для одного ролика",
      ],
      en: [
        "Instagram trial reels: in Profile you can choose to post reels to the main feed or as trials shown first to people who don't follow you",
        "Trial reels can move to the main feed automatically if they perform well",
        "In the Publish window you can change the mode for a single reel",
      ],
    },
  },
  {
    version: "1.30",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Вкладка «Ролики с заголовками»: готовые ролики показываются сеткой, а «Загрузить ещё» по-прежнему запускает новую сборку",
        "«Без кодового слова» стоит первым и выбирается сразу",
        "Надпись ниши в шапке открывает раздел «Ниша» в профиле",
      ],
      en: [
        "The Reels with hooks tab shows finished reels in a grid, and Upload more still starts a new build",
        "No code word is first in the list and is selected by default",
        "The niche label in the header opens the Niche section in Profile",
      ],
    },
  },
  {
    version: "1.29",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Кнопка «Загрузить ещё» в строке подложек того же цвета, что и «Оформить подписку»: лайм и тёмный текст в обеих темах",
      ],
      en: [
        "The Upload more button in the clips row uses the same lime and dark text as Subscribe, in both themes",
      ],
    },
  },
  {
    version: "1.28",
    date: "2026-11-18",
    bullets: {
      ru: [
        "На экране готовых роликов «Загрузить ещё» в строке подложек запускает новую сборку из галереи",
        "На телефоне название «Подложки для видео: N» больше не обрезается",
      ],
      en: [
        "On the finished reels screen, Upload more in the clips row starts a new gallery build",
        "On a phone, the Video backgrounds: N title no longer gets cut off",
      ],
    },
  },
  {
    version: "1.27",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Карточку «Аккаунт» убрал из «Профиля» - раздел открывается из меню в шапке",
        "Строка называется «Подложки для видео», а загрузить ещё можно прямо из неё",
        "Если превью ещё нет, в свёрнутой строке видна нейтральная иконка, а не чёрный квадрат",
      ],
      en: [
        "The Account card is gone from Profile - open it from the menu in the header",
        "The row is now called Video backgrounds, and you can upload more right from it",
        "If a preview is missing, the collapsed row shows a neutral icon instead of a black square",
      ],
    },
  },
  {
    version: "1.26",
    date: "2026-11-18",
    bullets: {
      ru: ["В раскрытом списке подложек заголовок больше не обрезается на телефоне"],
      en: ["The expanded clips heading no longer gets cut off on a phone"],
    },
  },
  {
    version: "1.25",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В «Соцсетях» можно подключить страницу Facebook и публиковать туда ролики",
        "Подключение соцсетей открывается в новой вкладке, кабинет остаётся на месте",
        "«Отключить» теперь отключает аккаунт полностью, после подтверждения",
      ],
      en: [
        "Connect a Facebook Page in Social networks and publish reels there",
        "Connecting a network opens in a new tab, your cabinet stays put",
        "Disconnect now fully removes the account, after you confirm",
      ],
    },
  },
  {
    version: "1.24",
    date: "2026-11-18",
    bullets: {
      ru: [
        "Строку «Твои подложки» можно нажать - откроется список всех подложек",
        "Нажми ещё раз, чтобы свернуть",
        "Если есть превью, оно видно уже в свёрнутой строке",
      ],
      en: [
        "Tap Your clips to open the full list of your clips",
        "Tap again to collapse it",
        "If a preview exists, it already shows in the collapsed row",
      ],
    },
  },
  {
    version: "1.23",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В «Соцсетях» видно, доступна ли музыка из каталога Instagram",
        "Если трек нельзя послушать в кабинете, его можно открыть в Instagram",
      ],
      en: [
        "Social networks now show whether Instagram catalog music is available",
        "If a track has no preview here, you can open it on Instagram",
      ],
    },
  },
  {
    version: "1.22",
    date: "2026-11-18",
    bullets: {
      ru: [
        "В «Аккаунте» теперь видна текущая версия сервиса",
        "По нажатию открывается история всех обновлений",
      ],
      en: ["Account now shows the current app version", "Tap it to open the full update history"],
    },
  },
  {
    version: "1.21",
    date: "2026-11-18",
    bullets: {
      ru: ["В полях пароля можно показать или скрыть введённые символы"],
      en: ["Password fields now have a button to show or hide what you typed"],
    },
  },
  {
    version: "1.20",
    date: "2026-11-17",
    bullets: {
      ru: [
        "В окне «Опубликовать» можно выбрать музыку из каталога Instagram",
        "Есть тренды и поиск по названию, звук ролика можно оставить",
        "Для музыки Instagram аккаунт нужно подключить через Facebook",
      ],
      en: [
        "In Publish you can pick a track from the Instagram catalog",
        "Trending tracks and search are available, and you can keep the reel's sound",
        "Instagram music needs the account connected through Facebook",
      ],
    },
  },
  {
    version: "1.19",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Кнопка «Опубликовать» отправляет ролик сразу во все подключённые сети",
        "Если не нажимать, ролик выйдет сам в своё время по календарю",
      ],
      en: [
        "Publish sends the reel now to every connected network",
        "If you don't tap it, the reel goes out on its own at the calendar time",
      ],
    },
  },
  {
    version: "1.18",
    date: "2026-11-17",
    bullets: {
      ru: ["У подложек сразу видно превью первого кадра, без пустой серой плитки"],
      en: ["Base videos now show a first-frame preview instead of an empty grey tile"],
    },
  },
  {
    version: "1.17",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Публиковать можно прямо из карточки ролика",
        "На карточке видно, в каких сетях ролик уже вышел",
        "Блок «Соцсети» в профиле стал компактнее",
      ],
      en: [
        "You can publish right from the reel card",
        "The card shows which networks the reel is already on",
        "The Social networks block in Profile is more compact",
      ],
    },
  },
  {
    version: "1.16",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Превью готовых роликов открывается сразу, без загрузки видео",
        "В «Профиле» видно подключённый аккаунт TikTok",
      ],
      en: [
        "Finished reel previews appear at once, without loading the video",
        "Profile shows the connected TikTok account",
      ],
    },
  },
  {
    version: "1.15",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Базу охватных роликов можно смотреть без подписки",
        "Собирать охватные ролики - в подписке",
        "Плашка «Оформить подписку» на телефоне стоит аккуратно над нижним меню",
      ],
      en: [
        "You can browse the reach-reel library without a subscription",
        "Building reach reels needs a subscription",
        "On a phone, the Subscribe bar sits neatly above the tab bar",
      ],
    },
  },
  {
    version: "1.14",
    date: "2026-11-17",
    bullets: {
      ru: [
        "В «Аккаунте» можно написать в поддержку в Telegram",
        "Можно подтвердить почту и восстановить пароль, если забыл",
      ],
      en: [
        "From Account you can message support on Telegram",
        "You can verify your email and reset a forgotten password",
      ],
    },
  },
  {
    version: "1.13",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Светлая тема включена по умолчанию",
        "«Подписка» теперь в меню аккаунта: там тариф и оплата",
        "Экран после сборки стал проще",
      ],
      en: [
        "Light theme is on by default",
        "Subscription is now in the account menu: plan and payment live there",
        "The screen after a build is simpler",
      ],
    },
  },
  {
    version: "1.12",
    date: "2026-11-17",
    bullets: {
      ru: [
        "Новых пользователей проводим от подложек до готовых роликов",
        "Подложки длиннее 10 секунд обрезаются до 10 секунд",
        "В кабинете обращаемся на «ты»",
      ],
      en: [
        "New users are walked from base videos to finished reels",
        "Base videos longer than 10 seconds are trimmed to 10 seconds",
        "The cabinet addresses you informally",
      ],
    },
  },
  {
    version: "1.11",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Если видео не получилось обработать, кабинет это показывает",
        "Тексты в календаре и библиотеке стали понятнее",
      ],
      en: [
        "If a video could not be processed, the cabinet tells you",
        "Calendar and library wording is clearer",
      ],
    },
  },
  {
    version: "1.10",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Нажатие на дату в календаре открывает экран этого дня",
        "Подложку в «Роликах из галереи» можно собрать снова",
      ],
      en: [
        "Tapping a date in the calendar opens that day's screen",
        "A base video in Gallery reels can be built again",
      ],
    },
  },
  {
    version: "1.9",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Общий блок «Ваши подложки» в Студии",
        "Можно загрузить несколько видео сразу, кнопка работает в Chrome и Safari",
        "Если файл не открылся, можно нажать «Повторить»",
      ],
      en: [
        "A shared Your base videos block in Studio",
        "You can upload several videos at once; the button works in Chrome and Safari",
        "If a file failed to open, you can tap Retry",
      ],
    },
  },
  {
    version: "1.8",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Готовые ролики сами встают в свободные слоты календаря",
        "На экране после сборки - одна строка и кнопка «Открыть календарь»",
      ],
      en: [
        "Finished reels take free calendar slots on their own",
        "After a build you see one line and an Open calendar button",
      ],
    },
  },
  {
    version: "1.7",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Отдельные разделы «Профиль» и «Аккаунт»",
        "Примеры подложек подгружаются заранее и не мерцают при прокрутке",
      ],
      en: [
        "Profile and Account are now separate sections",
        "Base-video examples preload and no longer flicker as you scroll",
      ],
    },
  },
  {
    version: "1.6",
    date: "2026-11-16",
    bullets: {
      ru: [
        "В Студии вкладки: охватные ролики, ролики из галереи и экспертные",
        "Раздел «Охватные ролики»: шаблоны, сборка и просмотр",
        "На роликах из галереи хук сам обходит лицо",
      ],
      en: [
        "Studio has tabs for reach reels, gallery reels and expert reels",
        "The Reach reels section: templates, a build and a preview",
        "On gallery reels the hook steers around the face",
      ],
    },
  },
  {
    version: "1.5",
    date: "2026-11-16",
    bullets: {
      ru: [
        "В описании к ролику хук не повторяется",
        "Если есть подписка, виден срок тарифа и кнопка «Продлить»",
      ],
      en: [
        "The reel caption no longer repeats the hook",
        "With a subscription you see the plan end date and a Renew button",
      ],
    },
  },
  {
    version: "1.4",
    date: "2026-11-16",
    bullets: {
      ru: [
        "Календарь с сеткой месяца и превью твоих роликов",
        "Время публикации: 09:00, 13:00, 18:00 или своё - прямо в календаре",
        "В карточке ролика есть описание и кодовое слово",
      ],
      en: [
        "A month-grid calendar with previews of your reels",
        "Posting times: 09:00, 13:00, 18:00 or your own - right in the calendar",
        "The reel card has a caption and a code word",
      ],
    },
  },
  {
    version: "1.3",
    date: "2026-11-15",
    bullets: {
      ru: [
        "Цены подписки видны до оплаты",
        "Хуки пишутся, пока загружаются подложки - ждать меньше",
      ],
      en: [
        "Subscription prices are visible before you pay",
        "Hooks are written while base videos upload, so you wait less",
      ],
    },
  },
  {
    version: "1.2",
    date: "2026-11-14",
    bullets: {
      ru: [
        "На карточках готовых роликов сразу видно первый кадр",
        "Готовые ролики на телефоне удобнее читать",
      ],
      en: [
        "Finished reel cards show the first frame right away",
        "Finished reels are easier to read on a phone",
      ],
    },
  },
  {
    version: "1.1",
    date: "2026-11-14",
    bullets: {
      ru: [
        "Кабинет на русском и английском",
        "Язык подстраивается под телефон",
        "На телефоне шапка остаётся сверху, пока листаешь",
      ],
      en: [
        "The cabinet is available in Russian and English",
        "The language follows your phone",
        "On a phone, the header stays at the top as you scroll",
      ],
    },
  },
  {
    version: "1.0",
    date: "2026-11-14",
    bullets: {
      ru: [
        "Личный кабинет: загружаешь подложки и получаешь готовые ролики с хуками",
        "Можно оформить подписку и забирать ролики без водяного знака",
        "Почта, пароль и документы - в разделе «Аккаунт»",
      ],
      en: [
        "Your cabinet: upload base videos and get finished reels with hooks",
        "Subscribe to get reels without a watermark",
        "Email, password and documents live in Account",
      ],
    },
  },
];

/** Текущая версия кабинета - всегда первая запись истории. */
export const CURRENT_VERSION: ChangelogEntry = CHANGELOG[0]!;

const MONTHS_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Дата выпуска для подписи: «18 ноября 2026» / «November 18, 2026». */
export function formatChangelogDate(iso: string, lang: Lang): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const monthName = (lang === "ru" ? MONTHS_RU : MONTHS_EN)[month - 1];
  if (!monthName) return iso;
  return lang === "ru" ? `${day} ${monthName} ${year}` : `${monthName} ${day}, ${year}`;
}
