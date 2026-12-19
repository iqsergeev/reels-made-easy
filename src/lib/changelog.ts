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
      ru: ["В «Картинках» слот «Референс» теперь по центру карточки, а поле промпта растёт по тексту - ничего не подрезается"],
      en: ["In «Images» the «Reference» slot is now centered in the card, and the prompt field grows with the text - nothing gets cut off"],
    },
  },
  {
    version: "1.538",
    date: "2026-12-19",
    bullets: {
      ru: ["В «Картинках» у стоимости генерации теперь единая иконка монетки - как везде в кабинете"],
      en: ["«Images» now shows the same coin icon next to the generation cost - as everywhere else in the cabinet"],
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
      ru: ["Обновили описания подписок «Базовый» и «Полный доступ», на «Базовом» появилась метка «Хит продаж»"],
      en: ["Refreshed the Basic and Full Access subscription descriptions and added a Best Seller badge to Basic"],
    },
  },
  {
    version: "1.533",
    date: "2026-12-19",
    bullets: {
      ru: ["Раздел разбора аккаунта до прохождения называется «Разобрать аккаунт», а после - «Моя память»"],
      en: ["The account audit section is called «Audit Account» before the audit and «My Memory» after it"],
    },
  },
  {
    version: "1.532",
    date: "2026-12-19",
    bullets: {
      ru: ["Подсказки в видео-студии теперь подставляют промпт в поле ввода без автоотправки"],
      en: ["Video studio suggestions now fill the prompt into the input without sending it automatically"],
    },
  },
  {
    version: "1.531",
    date: "2026-12-19",
    bullets: {
      ru: ["Добавил 10 новых видео-шаблонов с мужчинами и машинами и 8 трендовых шаблонов 2026 для картинок"],
      en: ["Added 10 new video templates with men and cars and 8 trending 2026 image templates"],
    },
  },
  {
    version: "1.530",
    date: "2026-12-19",
    bullets: {
      ru: ["Обновил галерею видео-шаблонов: 8 популярных вертикальных сцен 9:16, отсортированных по рейтингу - самые залетающие сверху"],
      en: ["Refreshed the video template gallery: 8 popular vertical 9:16 scenes sorted by rating - the hottest ones on top"],
    },
  },
  {
    version: "1.529",
    date: "2026-12-19",
    bullets: {
      ru: ["Ускорил разбор аккаунта и убрал лишние технические подписи из интерфейса", "Чаты из «Видео с нейросетями» теперь сохраняются в общем списке «Твои чаты» - можно вернуться и продолжить любой диалог"],
      en: ["Sped up the account audit and removed extra technical labels from the interface", "Chats from «Neural videos» are now saved in your chats list - come back and continue any conversation"],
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
      ru: ["Исправил вёрстку карточек в разделе «Модули» - названия и описания теперь видны полностью"],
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
      ru: ["Обновили текстовый чат OKI - ответы на простые и сложные вопросы теперь подбираются быстрее и точнее."],
      en: ["Updated OKI text chat - simple and complex questions are now routed for faster, sharper replies."],
    },
  },
  {version:"1.517",date:"2026-12-18",bullets:{
    ru:["В разделе «Подписка» выбери тариф и проверь условия. Доступ подключаем вручную после проверки оплаты."],
    en:["Review plan details in Subscription. Access is activated manually after payment verification."],
  }},
  {
    version: "1.516",
    date: "2026-12-18",
    bullets: {
      ru: ["В кабинете показана подписка «Базовый» за 1 690 ₽: подложки и Яппинг. «Полный доступ» за 4 990 ₽ закрыт. Продажи «Базового» пока не открыты."],
      en: ["The cabinet now shows the Basic plan with backing videos and Yapping. Full Access stays locked and Basic checkout is not yet open."],
    },
  },
  {
    version: "1.515",
    date: "2026-12-18",
    bullets: {
      ru: ["Кнопка в новом письме открывает вход на xreels.one. Подтверди вход на странице или введи код вручную."],
      en: ["New sign-in emails open xreels.one. Confirm on the page or enter the code manually."],
    },
  },
  {
    version: "1.514",
    date: "2026-12-17",
    bullets: {
      ru: ["В мобильном мастере подложек главная кнопка остаётся над нижним меню. Кадры подложек видны без нажатия Play."],
      en: ["The main action stays above the bottom menu on mobile. Backing video thumbnails show a frame without pressing Play."],
    },
  },
  {
    version: "1.513",
    date: "2026-12-17",
    bullets: {
      ru: ["Если запрос кода входа не отвечает, форма подсказывает, что делать дальше, вместо бесконечного ожидания."],
      en: ["If the sign-in code request stalls, the form now tells you what to do next."],
    },
  },
  {
    version: "1.512",
    date: "2026-12-17",
    bullets: {
      ru: ["Продукты полного тарифа закрыты для базовой подписки, в том числе при открытии по старой ссылке."],
      en: ["Full-plan tools stay locked on the basic plan, including when opened through an old link."],
    },
  },
  {
    version: "1.511",
    date: "2026-12-17",
    bullets: {
      ru: ["В карточке подписки «Подложки» теперь указан Яппинг: сценарий, телесуфлёр и запись видео. Подключение новой подписки пока закрыто."],
      en: ["The Backing Videos plan now lists Yapping: a script, teleprompter and video recording. The new subscription is not open for purchase yet."],
    },
  },
  {
    version: "1.510",
    date: "2026-12-17",
    bullets: {
      ru: ["В «Моём контенте» полный кадр видео виден в карточке и при выборе ролика, без запуска."],
      en: ["In My Content, see an uncropped video preview in the card and details without pressing Play."],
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
      ru: ["В «Подложке»: выбери видео, проверь текст, затем отредактируй описание и призыв перед сборкой."],
      en: ["In Backing Video, choose a clip, review the text, then edit the caption and call to action before rendering."],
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
      ru: ["На телефоне «Мой контент», OKI и «Производство» доступны в нижнем меню. Кнопка OKI возвращает в текущий чат."],
      en: ["On mobile, My content, OKI and Production are now in the bottom bar. The OKI button returns you to your current chat."],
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
      ru: ["Если свежий разбор недоступен, OKI показывает прошлый или предлагает три черновых хука по описанию продукта."],
      en: ["If a fresh analysis is unavailable, OKI shows the previous one or suggests three draft hooks based on your product description."],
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
      ru: ["Главная загружается легче: демонстрационные ролики подгружаются, когда ты до них прокручиваешь."],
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
      ru: ["В чате с OKI больше нет отдельной полосы с логотипом над перепиской: плашка OKI висит прямо над лентой, сообщений на экране помещается больше."],
      en: ["The OKI chat no longer has a separate strip with the logo above the messages: the OKI badge floats right over the feed, so more messages fit on screen."],
    },
  },
  {
    version: "1.487",
    date: "2026-12-15",
    bullets: {
      ru: ["На главной в блоке «Видео из галереи создаются на автопилоте» картинки подложек догружаются сами, если связь оборвалась - серые карточки больше не остаются."],
      en: ["On the home page, in the «Videos from your gallery are created on autopilot» block, clip images now load again by themselves if the connection drops - grey cards no longer stay."],
    },
  },
  {
    version: "1.486",
    date: "2026-12-15",
    bullets: {
      ru: ["Если сайт обновился, пока вкладка была открыта, раздел больше не падает на «Страница не загрузилась»: страница сама обновится один раз."],
      en: ["If the site updates while your tab is open, a section no longer fails with «This page didn't load»: the page reloads once by itself."],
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
        "OKI chat: the \"Hi! What shall we make today?\" hint no longer appears while typing or deleting text.",
        "\"xReels features\" now come right below the new chat start screen: the top of the block is visible on the first screen, so it is clear the page can be scrolled.",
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
      ru: ["В «Мой контент» → «Производство» карточка «Экспертное видео» перенесена в конец списка «Что создаём?»."],
      en: ["In «My content» → «Production», the «Expert video» card moved to the end of the «What are we creating?» list."],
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
      ru: ["Статус подписки в меню стал компактнее: «Без подписки» и «Оформить» помещаются в одну строку без обрезки."],
      en: ["The subscription status in the menu is more compact: «No subscription» and «Subscribe» now fit on one line without truncation."],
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
      ru: ["Новый чат: первое предложение текста под логотипом OKI помещается в одну строку и на телефоне."],
      en: ["New chat: the first sentence of the text under the OKI logo fits on one line on phones too."],
    },
  },
  {
    version: "1.453",
    date: "2026-12-14",
    bullets: {
      ru: ["Новый чат: текст под логотипом OKI показан в две строки - каждое предложение на своей строке."],
      en: ["New chat: the text under the OKI logo is shown on two lines - one sentence per line."],
    },
  },
  {
    version: "1.452",
    date: "2026-12-13",
    bullets: {
      ru: ["Новый чат: в тексте под логотипом OKI убрано первое предложение, осталось описание того, что можно сделать."],
      en: ["New chat: the first sentence of the text under the OKI logo is removed; the description of what you can make stays."],