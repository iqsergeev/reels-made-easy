import type { Lang } from "./i18n";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

const ru = {
  tagline: "/ контент на автомате",
  sellerLabel: "Продавец",
  signIn: "Войти",
  signUp: "Регистрация",
  heroAlt: "Сервис превращает видео из галереи в готовые Reels",
  eyebrow: "Для тех, кто устал сидеть без клиентов",
  titleA: "Хитрые",
  subtitle: "Просто - включи автопилот",
  heroToggleOffLabel: "ВЫКЛ",
  heroToggleOnLabel: "ВКЛ",
  heroToggleOn: "Автопилот включён",
  heroToggleOff: "Автопилот выключен",
  heroToggleGo: "Войти, чтобы включить автопилот",
  heroLead: "Система создаёт контент за тебя, который увеличивает охваты и подписчиков",
  heroText:
    "Распакует твою экспертность, напишет заголовки-хуки, создаёт контент пачками, публикует их автоматически в социальные сети",
  heroAfter: "Беру на себя всё, что не хочется делать руками",
  grabMagic: "Начать бесплатно",
  codeWord: "Кодовое слово:",
  codeValue: "РИЛС",
  galleryEyebrow: "Смотри на свои кадры по-новому",
  galleryTitle: "Твои старые кадры и есть новый контент.",
  galleryText: "Кадры из твоей галереи становятся подложками для новых рилс.",
  forWhoEyebrow: "Для кого это",
  forWhoTitle: "Идеально для тех, кто…",
  forWho: [
    ["Устал снимать", "говорящую голову."],
    ["Устал тратить вечера на", "монтаж и CapCut."],
    ["Устал нанимать монтажёра и", "платить за каждый Reels."],
    ["Устал вместо работы с клиентами", "плясать вокруг Instagram."],
    ["Но хочет регулярно выпускать Reels из кадров, которые", "уже есть на телефоне."],
  ],
  stepsEyebrow: "Всего три шага",
  stepsTitle: "Как это работает?",
  steps: [
    {
      t: "Берёшь видео из галереи",
      d: "Прогулки, путешествия, рабочие моменты - всё, что уже лежит в телефоне, становится подложкой.",
    },
    {
      t: "Сервис пишет хуки",
      d: "Берёт механики хуков из роликов-миллионников и адаптирует их под твоё направление.",
    },
    {
      t: "Сервис собирает ролики",
      d: "Соединяет подложки с хуками, ставит текст в безопасную зону и собирает из них готовые Reels.",
    },
  ],
  needPc: "Работает в браузере - с компьютера и с телефона.",
  afterEyebrow: "Если включишь автопубликацию",
  afterTitle: "Ролики выходят пробными Reels",
  afterText:
    "Их видят те, кто на тебя ещё не подписан, поэтому хуки можно тестировать без риска для ленты. Сервис сам показывает, где досматривают дольше, и собирает следующие ролики вокруг победителя.",
  tourEyebrow: "Весь кабинет",
  tourTitle: ["Один кабинет, где есть ", "всё для твоих роликов"],
  tourAria: "Разделы кабинета",
  tourPrev: "Предыдущий раздел",
  tourNext: "Следующий раздел",
  tourShotAlt: (name: string) => `Раздел «${name}» в кабинете на телефоне`,
  tourSlides: [
    {
      tab: "Чат",
      text: "Напиши одной фразой, чем занимаешься - ассистент предложит **направление и хуки**, а кнопка «Создать видео» запустит сборку. Можно **надиктовать голосом**.",
    },
    {
      tab: "Распаковка",
      text: "**Экспресс-распаковка** проходит прямо в чате и бесплатна. **Полная распаковка** - пять шагов про тебя, аудиторию и конкурентов, с подпиской. По ней хуки и заголовки не повторяются.",
    },
    {
      tab: "Цех",
      text: "Загружай видео из галереи - сервис напишет **хуки под твоё направление** и соберёт **готовые ролики**. Ещё можно нарезать яркие моменты из YouTube-видео.",
    },
    {
      tab: "Библиотека",
      text: "Все твои ролики в одном месте: **в плане и уже вышли** - с обложкой, заголовком и датой выхода.",
    },
    {
      tab: "Медиаплан",
      text: "Календарь выходов по дням для Instagram и TikTok. **Автопилот сам публикует** ролики по расписанию и подбирает музыку.",
    },
    {
      tab: "Статистика",
      text: "**Просмотры, кодовые слова и комментарии** за 7, 30 или 90 дней - со сравнением с прошлым периодом и разбивкой по Instagram и TikTok.",
    },
    {
      tab: "Соцсети",
      text: "Подключи Instagram, TikTok и Facebook. **Аккаунтов можно подключить сколько нужно** - ролики выходят в каждый.",
    },
    {
      tab: "Друзья",
      text: "Делись своей ссылкой: когда друг оплачивает подписку, тебе на баланс приходит **20% от суммы** с каждой его оплаты. Баланс идёт на твою подписку.",
    },
  ],
  mathEyebrow: "Как собираются ролики",
  mathTitle: "Из твоих подложек - готовые Reels с хуками.",
  mathLabels: ["твои видео", "под направление", "готовы к публикации"],
  mathNumbers: ["подложки", "хуки", "Reels"],
  mathText: [
    "Сервис пишет хуки и собирает ролики ",
    "за пару минут",
    ". Автопилот публикует их в Instagram и TikTok по календарю.",
  ],
  activityEyebrow: "Живой аккаунт",
  activityTitle: "Активность на аккаунте - каждую минуту.",
  activityText: [
    "Пачка Reels выходит регулярно, поэтому лайки, репосты и новые подписчики приходят ",
    "постоянно",
    " - а не раз в месяц после удачного ролика.",
  ],
  activityNote: "Это реальная лента уведомлений после запуска пробных Reels.",
  statsAlt: "Статистика Instagram за 10 дней: 1 305 058 просмотров Reels",
  statsEyebrow: "Результат за 10 дней",
  statsTitle: "1,3 млн просмотров с нулевого аккаунта.",
  statsText: "Никакой рекламы и говорящей головы - только пачки Reels из старых кадров.",
  statViews: ["1 305 058", "просмотров Reels"],
  statReach: ["889 837", "охваченных аккаунтов"],
  statsBest: "Лучший ролик - 361 тыс. просмотров.",
  resultsEyebrow: "Что происходит после публикации",
  resultsTitle: "Пробные Reels работают на тебя.",
  results: [
    { t: "Новые подписки", d: "Пробные Reels приводят новых людей в профиль." },
    { t: "Кодовые слова в комментариях", d: "Зрители пишут кодовое слово и попадают в воронку." },
    { t: "Запросы в директ", d: "После публикаций приходят вопросы о цене и записи." },
  ],
  zeroCost: ["0", "съёмок: всё из галереи"],
  zeroTokens: ["0", "программ на компьютере"],
  getEyebrow: "Что внутри",
  getTitle: "Кабинет, который делает всё сам.",
  getText:
    "Загружаешь видео из галереи - дальше сервис работает без тебя. Ничего ставить не нужно, всё в браузере.",
  getItems: [
    {
      t: "Сортировка подложек",
      d: "Разбирает твои видео по сюжетам и убирает дубли, тёмное и размытое.",
    },
    {
      t: "Хуки под твоё направление",
      d: "Один раз спрашивает, про что твой блог, и дальше пишет хуки по механикам роликов-миллионников.",
    },
    {
      t: "Готовые ролики за пару минут",
      d: "Сам собирает столько роликов, сколько нужно на неделю, две или месяц.",
    },
  ],
  bonusEyebrow: "Дальше по желанию",
  bonusTitle: "Календарь автопубликации",
  bonusText: [
    "Подключаешь Instagram - и ролики выходят ",
    "сама по расписанию",
    ", пробными Reels. Их видят те, кто на тебя ещё не подписан, поэтому хуки можно тестировать без риска для ленты.",
  ],
  memesEyebrow: "Отдельный раздел",
  memesTitle: "Охватные ролики, которые залетают.",
  memesText: [
    "Кадр, где ты просто смотришь в камеру, фраза поверх - и резкий переход на второй кадр. ",
    "Этот стык и держит досмотры",
    ". В кабинете такие ролики собираются сами.",
  ],
  memesDemoNote: "Примеры из нашей базы охватных роликов - сняты и собраны нами.",
  memesItems: [
    {
      t: "Своя база охватных роликов",
      d: "Подборки роликов, снятых и собранных нами. Их можно выкладывать без спроса и без претензий.",
    },
    { t: "Твой кадр", d: "Берём из галереи кадр, где ты смотришь в камеру. Говорить не нужно." },
    { t: "Фраза под направление", d: "Сервис пишет строку, в которой зритель узнаёт себя." },
  ],
  faqEyebrow: "Перед тем как забрать",
  faqTitle: "Остались вопросы?",
  faq: [
    [
      "Нужно показывать лицо или записывать голос?",
      "Нет. Достаточно видео из галереи. Хук появляется текстом на экране - без говорящей головы и озвучки.",
    ],
    [
      "У меня нет красивых видео. Что делать?",
      "Загляни в галерею: поездки, закаты, дорога, кофе, природа. Если ничего нет - выйди на прогулку и сними пару коротких видео.",
    ],
    [
      "Сколько это стоит?",
      "Первые ролики бесплатно: регистрируешься и забираешь три готовых ролика. Дальше подписка 1 590 ₽ в месяц, отменить можно в любой момент. Своя подписка на ИИ не нужна - хуки пишутся на нашей стороне.",
    ],
    [
      "Нужно что-то устанавливать?",
      "Нет. Всё работает в браузере, в том числе с телефона: открываешь личный кабинет и загружаешь видео.",
    ],
    [
      "Это просто промпты?",
      "Нет. Это сервис: он сам разбирает твои видео по сюжетам, пишет хуки под твоё направление и собирает из них готовые ролики.",
    ],
    [
      "Это безопасно для моих аккаунтов?",
      "Аккаунты вообще не привязываются - не нужен ни логин, ни пароль. Подключение идёт по API напрямую к соцсетям, поэтому это полностью безопасно",
    ],
  ],
  buyTitle: "Собери первые ролики бесплатно",
  buyText:
    "Регистрируешься, загружаешь видео из галереи - и забираешь готовые ролики. Карта не нужна.",
  priceEyebrow: "Сколько стоит",
  oldPrice: "3 590 ₽",
  price: "1 590 ₽",
  discountEnds: "Скидка сгорит через",
  freePrice: "Бесплатно",
  freeAfter: "дальше 1 590 ₽ в месяц, отменить можно в любой момент",
  freeFormTitle: "Готов попробовать?",
  freeCta: "Собрать первые ролики",
  freeConsent: [
    "Регистрируясь, ты соглашаешься с ",
    "офертой",
    " и ",
    "политикой конфиденциальности",
    ".",
  ],
  freeNote: "Три готовых ролика бесплатно. Без карты и без установки.",
  haveAccount: "Уже есть аккаунт?",
  signInLink: "Войти",
  bonusItem: "Календарь автопубликации",
  disclaimer:
    "Instagram - продукт компании Meta, деятельность которой признана экстремистской и запрещена на территории РФ. Доступ к Instagram на территории России ограничен.",
  brand: "Хитрые Reels",
  sticky: "Начать бесплатно",
  themeDark: "Включить тёмную тему",
  themeLight: "Включить светлую тему",
  // Order form
  name: "Имя",
  namePh: "Как к тебе обращаться",
  emailHint: ["Доступ придёт на этот ящик - ", "проверь правильность почты", " и папку «Спам»."],
  payMethod: "Способ оплаты",
  pay: "Оплатить",
  redirecting: "Переходим в lava.top…",
  dialogTitle: "Переходим к оплате в lava.top",
  dialogText: "Подождите, открываем страницу платёжной системы. Не закрывайте эту вкладку.",
  consentMissing: "Подтверди согласие с условиями использования и обработкой данных",
  checkInput: "Проверь имя и почту и попробуй ещё раз",
  paySuccess: "Оплата прошла! Доступ придёт на почту.",
  payFailed: "Оплата не прошла. Попробуй ещё раз.",
  terms: ["Я согласен с ", "условиями использования", ""],
  privacy: [
    "Я согласен на обработку персональных данных в соответствии с ",
    "Политикой конфиденциальности",
    "",
  ],
  news: "Даю согласие на получение информационных рассылок",
  // Purchase notice
  justPaid: (female: boolean) => `только что оформил${female ? "а" : ""} подписку`,
  hide: "Скрыть",
  // Demo
  demoHeading: "Видео из галереи создаются на автопилоте",
  // В примере 10 хуков накладываются на 3 подложки: каждая пара даёт один ролик, всего 30.
  demoLead:
    "Смотри пример: ты загрузил 3 подложки и 10 хуков - и у тебя уже 30 готовых рилс к выкладке.",
  demoHooks: "10 хуков",
  demoHooksSub: "тексты, которые цепляют",
  demoBacks: "3 подложки",
  demoBacksSub: "кадры из жизни",
  demoBacksNote: "Загрузи видео, которые уже есть у тебя в телефоне",
  demoTitle: "МАГИЯ",
  demoBy: "от Sergeev",
  demoDone: "Готово!",
  demoWorking: "Монтирую рилс…",
  demoCount: ["готовых рилс", "из твоих хуков и подложек"],
  demoNote: "Демонстрация сборки: 10 хуков × 3 подложки = 30 готовых рилс.",
  hooks: [
    "Ты всё ещё снимаешь каждый день?",
    "Один кадр. Десять разных рилс.",
    "Секрет - в первых двух секундах",
    "Сколько времени съедает твой монтаж?",
    "Сохрани, чтобы не потерять",
    "Контент, пока ты пьёшь кофе",
    "Мои подложки работают за меня",
    "Почему эти кадры я не удаляю",
    "Ты монтируешь часами?",
    "Пока ты спишь, рилс выходят сами",
  ],
  buyers: [
    ["Лилия Романова", "личный блог", true],
    ["Анна", "нутрициолог", true],
    ["Марина", "психолог", true],
    ["Дмитрий", "брокер", false],
    ["Екатерина", "сетевой бизнес", true],
    ["Ольга", "МЛМ", true],
    ["Игорь", "риелтор", false],
    ["Светлана", "таролог", true],
  ] as [string, string, boolean][],
  errors: {} as Record<string, string>,
};

export type Content = typeof ru;

const en: Content = {
  tagline: "/ content on autopilot",
  sellerLabel: "Seller",
  signIn: "Log in",
  signUp: "Sign up",
  heroAlt: "The service turns videos from your camera roll into ready-made Reels",
  eyebrow: "For those tired of sitting without clients",
  titleA: "Clever",
  subtitle: "Just - turn on Autopilot",
  heroToggleOffLabel: "OFF",
  heroToggleOnLabel: "ON",
  heroToggleOn: "Autopilot is on",
  heroToggleOff: "Autopilot is off",
  heroToggleGo: "Sign in to turn on Autopilot",
  heroLead: "The system creates content for you that grows your reach and followers",
  heroText:
    "It unpacks your expertise, writes hook headlines, creates content in batches and publishes it automatically to social networks",
  heroAfter: "I take on everything you don't want to do by hand",
  grabMagic: "Start free",
  codeWord: "Code word:",
  codeValue: "REELS",
  galleryEyebrow: "See your footage in a new way",
  galleryTitle: "Your old footage is your new content.",
  galleryText: "Clips from your camera roll become backgrounds for new Reels.",
  forWhoEyebrow: "Who it's for",
  forWhoTitle: "Perfect for those who…",
  forWho: [
    ["Are tired of filming", "a talking head."],
    ["Are tired of spending evenings on", "editing and CapCut."],
    ["Are tired of hiring an editor and", "paying for every Reel."],
    ["Are tired of dancing around Instagram", "instead of working with clients."],
    ["But want to post Reels regularly from footage that's", "already on their phone."],
  ],
  stepsEyebrow: "Just three steps",
  stepsTitle: "How does it work?",
  steps: [
    {
      t: "Pick videos from your camera roll",
      d: "Walks, trips, work moments - everything already on your phone becomes background footage.",
    },
    {
      t: "The agent writes hooks and captions",
      d: "It takes hook mechanics from million-view videos and adapts them to your focus.",
    },
    {
      t: "The service builds the reels",
      d: "It combines videos and hooks, adds titles and assembles a batch of ready Reels.",
    },
  ],
  needPc: "Runs in the browser - on a computer and on a phone.",
  afterEyebrow: "With scheduled publishing on",
  afterTitle: "The batch goes out as trial Reels",
  afterText:
    "Only people who don't follow you see them, so hooks can be tested without touching your feed. The service shows where people watch longest and builds the next batch around the winner.",
  tourEyebrow: "The whole cabinet",
  tourTitle: ["One cabinet with ", "everything for your reels"],
  tourAria: "Cabinet sections",
  tourPrev: "Previous section",
  tourNext: "Next section",
  tourShotAlt: (name: string) => `The "${name}" section of the cabinet on a phone`,
  tourSlides: [
    {
      tab: "Chat",
      text: 'Describe what you do in one sentence - the assistant suggests your **focus and hooks**, and the "Create video" button starts the build. You can **dictate by voice**.',
    },
    {
      tab: "Unpacking",
      text: "**Express unpacking** happens right in the chat and is free. **Full unpacking** is five steps about you, your audience and competitors, with a subscription. Hooks and titles built from it don't repeat.",
    },
    {
      tab: "Workshop",
      text: "Upload videos from your camera roll - the service writes **hooks for your focus** and builds **ready reels**. You can also cut bright moments out of a YouTube video.",
    },
    {
      tab: "Library",
      text: "All your reels in one place: **planned and already published** - with a cover, a title and a release date.",
    },
    {
      tab: "Media plan",
      text: "A day-by-day calendar for Instagram and TikTok. **Autopilot publishes** your reels on schedule and picks the music.",
    },
    {
      tab: "Stats",
      text: "**Views, code words and comments** for 7, 30 or 90 days - compared with the previous period and split by Instagram and TikTok.",
    },
    {
      tab: "Socials",
      text: "Connect Instagram, TikTok and Facebook. **Connect as many accounts as you need** - reels go out to each one.",
    },
    {
      tab: "Friends",
      text: "Share your link: when a friend pays for a subscription, **20% of the amount** lands on your balance with every payment. The balance goes toward your own subscription.",
    },
  ],
  mathEyebrow: "How reels are built",
  mathTitle: "From your clips - ready Reels with hooks.",
  mathLabels: ["your videos", "for your focus", "ready to post"],
  mathNumbers: ["clips", "hooks", "Reels"],
  mathText: [
    "The service writes hooks and builds reels ",
    "in a couple of minutes",
    ". Autopilot posts them to Instagram and TikTok on your calendar.",
  ],
  activityEyebrow: "A living account",
  activityTitle: "Account activity - every minute.",
  activityText: [
    "Reels go out in regular batches, so likes, shares and new followers come in ",
    "constantly",
    " - not once a month after one lucky video.",
  ],
  activityNote: "This is a real notification feed after launching trial Reels.",
  statsAlt: "Instagram stats for 10 days: 1,305,058 Reels views",
  statsEyebrow: "Results in 10 days",
  statsTitle: "1.3M views from a brand-new account.",
  statsText: "No ads and no talking head - just batches of Reels made from old footage.",
  statViews: ["1,305,058", "Reels views"],
  statReach: ["889,837", "accounts reached"],
  statsBest: "Best video - 361K views.",
  resultsEyebrow: "What happens after posting",
  resultsTitle: "Trial Reels work for you.",
  results: [
    { t: "New followers", d: "Trial Reels bring new people to your profile." },
    { t: "Code words in comments", d: "Viewers comment the code word and enter your funnel." },
    { t: "DM requests", d: "After posting, questions about prices and bookings start coming in." },
  ],
  zeroCost: ["0", "filming: it is all in your gallery"],
  zeroTokens: ["0", "apps to install"],
  getEyebrow: "What's inside",
  getTitle: "An account that does the work.",
  getText:
    "Upload videos from your gallery and the service takes it from there. Nothing to install - it all runs in the browser.",
  getItems: [
    {
      t: "Footage sorting",
      d: "Sorts your videos by subject and drops duplicates, dark and blurry takes.",
    },
    {
      t: "Hooks for your focus",
      d: "Asks once what your blog is about, then writes hooks using mechanics from million-view reels.",
    },
    {
      t: "A batch in a couple of minutes",
      d: "Builds as many reels as you need for a week, two weeks or a month.",
    },
  ],
  bonusEyebrow: "Optional next step",
  bonusTitle: "Scheduled publishing",
  bonusText: [
    "Connect Instagram and the batch goes out ",
    "on its own schedule",
    ", as trial reels. Only people who don't follow you see them, so hooks can be tested without touching your followers' feed.",
  ],
  memesEyebrow: "A section of its own",
  memesTitle: "Reach reels that take off.",
  memesText: [
    "A clip where you just look at the camera, a line over it - then a hard cut to the second shot. ",
    "That cut is what keeps people watching",
    ". The cabinet builds these on its own.",
  ],
  memesDemoNote: "Examples from our own reach-reel library - filmed and cut by us.",
  memesItems: [
    {
      t: "Our own reach-reel library",
      d: "Clips we filmed and put together ourselves. You can post them without asking anyone.",
    },
    {
      t: "Your own shot",
      d: "We take a clip from your gallery where you look at the camera. No talking.",
    },
    {
      t: "A line for your focus",
      d: "The service writes the line your viewer recognises themselves in.",
    },
  ],
  faqEyebrow: "Before you buy",
  faqTitle: "Still have questions?",
  faq: [
    [
      "Do I need to show my face or record my voice?",
      "No. Videos from your camera roll are enough. The hook appears as on-screen text - no talking head, no voiceover.",
    ],
    [
      "I don't have nice videos. What should I do?",
      "Check your camera roll: trips, sunsets, the road, coffee, nature. If there's nothing - go for a walk and film a few short clips.",
    ],
    [
      "What does it cost?",
      "The first reels are free: sign up and take three finished reels. After that it is 1,590 ₽ a month, cancel anytime. You don't need your own AI subscription - the hooks are written on our side.",
    ],
    [
      "Do I need to install anything?",
      "No. Everything runs in the browser, on a phone too: open your account and upload the videos.",
    ],
    [
      "Is it just prompts?",
      "No. It is a service: it sorts your footage by subject, writes hooks for your focus and builds a batch of reels from them.",
    ],
    [
      "Is it safe for my accounts?",
      "Your accounts aren't linked at all - no login or password needed. We connect via API directly to the social networks, so it's completely secure",
    ],
  ],
  buyTitle: "Make your first batch free",
  buyText: "Sign up, drop in videos from your gallery and take the finished reels. No card needed.",
  priceEyebrow: "Pricing",
  oldPrice: "$43.80",
  price: "$19.40",
  freePrice: "Free",
  freeAfter: "then 1,590 ₽ a month, cancel anytime",
  freeFormTitle: "Ready to try?",
  freeCta: "Make my first reels",
  freeConsent: ["By signing up you agree to the ", "offer", " and the ", "privacy policy", "."],
  freeNote: "Three finished reels for free. No card, nothing to install.",
  haveAccount: "Already have an account?",
  signInLink: "Log in",
  discountEnds: "Discount ends in",
  bonusItem: "Scheduled publishing",
  disclaimer:
    "Instagram is a product of Meta, whose activities are recognized as extremist and banned in the Russian Federation. Access to Instagram in Russia is restricted.",
  brand: "Clever Reels",
  sticky: "Start free",
  themeDark: "Switch to dark theme",
  themeLight: "Switch to light theme",
  name: "Name",
  namePh: "What should we call you",
  emailHint: [
    "Access will be sent to this inbox - ",
    "double-check your email",
    " and your spam folder.",
  ],
  payMethod: "Payment method",
  pay: "Pay",
  redirecting: "Redirecting to lava.top…",
  dialogTitle: "Redirecting to lava.top checkout",
  dialogText: "Please wait, we're opening the payment page. Don't close this tab.",
  consentMissing: "Please accept the terms of use and data processing",
  checkInput: "Check your name and email and try again",
  paySuccess: "Payment successful! Access will arrive by email.",
  payFailed: "Payment failed. Please try again.",
  terms: ["I agree to the ", "terms of use", ""],
  privacy: [
    "I consent to the processing of personal data in accordance with the ",
    "Privacy Policy",
    "",
  ],
  news: "I agree to receive newsletters",
  justPaid: () => "just subscribed",
  hide: "Hide",
  demoHeading: "Videos from your gallery are created on autopilot",
  demoLead:
    "See an example: you uploaded 3 clips and 10 hooks - and you already have 30 ready Reels to post.",
  demoHooks: "10 hooks",
  demoHooksSub: "texts that grab attention",
  demoBacks: "3 clips",
  demoBacksSub: "moments from life",
  demoBacksNote: "Upload videos you already have on your phone",
  demoTitle: "MAGIC",
  demoBy: "by Sergeev",
  demoDone: "Done!",
  demoWorking: "Editing Reels…",
  demoCount: ["ready Reels", "from your hooks and footage"],
  demoNote: "Assembly demo: 10 hooks × 3 clips = 30 ready Reels.",
  hooks: [
    "Still filming every single day?",
    "One shot. Ten different Reels.",
    "The secret is in the first two seconds",
    "How much time does editing eat?",
    "Save this so you don't lose it",
    "Content while you drink coffee",
    "My footage works for me",
    "Why I never delete these clips",
    "Still editing for hours?",
    "Reels go out while you sleep",
  ],
  buyers: [
    ["Emily", "personal blog", true],
    ["Anna", "nutritionist", true],
    ["Maria", "psychologist", true],
    ["Daniel", "broker", false],
    ["Kate", "network marketing", true],
    ["Olivia", "MLM", true],
    ["Michael", "realtor", false],
    ["Sophie", "tarot reader", true],
  ],
  errors: {
    "Оплата временно недоступна": "Payment is temporarily unavailable",
    "Оплата скоро откроется": "Payment will open soon",
    "С этой почтой оплатить нельзя. Укажи другую почту.":
      "This email can't be used for payment. Please use another email.",
    "Не удалось создать оплату, попробуй ещё раз": "Couldn't create the payment, please try again",
  },
};

export const CONTENT: Record<Lang, Content> = { ru, en };

/** Хвостовая фраза про нарезку с YouTube в слайде «Цех» / «Workshop». Код не удаляем. */
export const WORKSHOP_TOUR_CUTS_SUFFIX: Record<Lang, string> = {
  ru: " Ещё можно нарезать яркие моменты из YouTube-видео.",
  en: " You can also cut bright moments out of a YouTube video.",
};

/** Слайды тура: пока нарезка скрыта, убираем упоминание YouTube из описания Цеха. */
export function visibleTourSlides(
  c: Content,
  youtubeCutsEnabled = YOUTUBE_CUTS_ENABLED,
): Content["tourSlides"] {
  if (youtubeCutsEnabled) return c.tourSlides;
  const suffixes = Object.values(WORKSHOP_TOUR_CUTS_SUFFIX);
  return c.tourSlides.map((slide) => {
    const suffix = suffixes.find((s) => slide.text.endsWith(s));
    return suffix ? { ...slide, text: slide.text.slice(0, -suffix.length) } : slide;
  });
}


import { useLang } from "./i18n";
export function useContent(): Content {
  return CONTENT[useLang().lang];
}
