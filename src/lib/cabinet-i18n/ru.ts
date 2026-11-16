/** Тексты кабинета по-русски. Ключи — источник истины: en.ts обязан повторить их все
 *  (тип CabinetDict), иначе tsc упадёт. */
import type { NicheId, PeriodId } from "../cabinet-content";

/** Русские склонения: 1 ролик, 2 ролика, 5 роликов. */
export function pluralRu(n: number, one: string, few: string, many: string) {
  const mod100 = Math.abs(n) % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  const mod10 = mod100 % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

const reelWord = (n: number) => pluralRu(n, "ролик", "ролика", "роликов");

/**
 * Название обычных роликов (ролик на видео клиента) — одно место на весь кабинет:
 * вкладка «Студии», метка и легенда «Календаря». Поменять название — только здесь.
 */
const REGULAR_KIND = "Ролики из галереи";
const REGULAR_KIND_ONE = "Ролик из галереи";
/** Короткое название для метки и легенды «Календаря», где мало места. */
const REGULAR_KIND_SHORT = "Из галереи";
const backingWord = (n: number) => pluralRu(n, "подложка", "подложки", "подложек");

export const ru = {
  locale: "ru-RU",
  mb: "МБ",
  words: {
    reel: reelWord,
    backing: backingWord,
    /** «Сборка от … · 3 подложки» — родительный после числа. */
    backingGen: (n: number) => pluralRu(n, "подложки", "подложек", "подложек"),
  },
  meta: {
    title: "Хитрые Reels - личный кабинет",
  },
  niches: {
    expert: {
      label: "Эксперт / консультант",
      sampleHook: "Клиенты платят не за час консультации. Вот за что",
      placeholders: ["Консультации по…", "Предпринимателям, которые…"],
    },
    beauty: {
      label: "Бьюти и уход",
      sampleHook: "Эта ошибка в уходе старит на пять лет",
      placeholders: ["Уход и процедуры", "Женщинам 30-45, которые…"],
    },
    realty: {
      label: "Недвижимость",
      sampleHook: "Эту квартиру смотрели сорок раз и не купили. Почему",
      placeholders: ["Подбор квартир", "Семьям, которые переезжают"],
    },
    auto: {
      label: "Авто",
      sampleHook: "Не бери этот пробег, даже если дёшево",
      placeholders: ["Подбор авто с пробегом", "Тем, кто боится купить битую"],
    },
    fitness: {
      label: "Фитнес и питание",
      sampleHook: "Ты не толстеешь от еды после шести. Причина в другом",
      placeholders: ["Программы питания", "Тем, кто сбрасывал и возвращал"],
    },
    food: {
      label: "Кафе и еда",
      sampleHook: "Почему дома кофе никогда не будет как в кафе",
      placeholders: ["Кофейня у метро", "Тем, кто работает рядом"],
    },
  } satisfies Record<
    NicheId,
    { label: string; sampleHook: string; placeholders: [string, string] }
  >,
  defaultPlaceholders: ["Например: консультации по питанию", "Например: женщинам 30-45"] as [
    string,
    string,
  ],
  periods: {
    week: { label: "на неделю", short: "неделю" },
    two: { label: "на 2 недели", short: "2 недели" },
    month: { label: "на месяц", short: "месяц" },
  } satisfies Record<PeriodId, { label: string; short: string }>,

  page: {
    nicheHeader: (label: string) => `Ниша: ${label}`,
    nicheNone: "не выбрана",
    loading: "Загружаем кабинет…",
    loadErrorTitle: "Не удалось загрузить данные кабинета.",
    loadErrorText: "Проверь соединение и попробуй ещё раз.",
    retry: "Повторить",
    lastFailed: "Последние ролики не собрались. Загрузи видео ещё раз.",
    inWork: (n: number) => `В работе: ${n}`,
    toReady: "← К готовым роликам",
    stillInWork: (n: number) =>
      `Ещё в работе: ${n}. Когда ролики соберутся, они сами встанут в календарь.`,
    look: "Посмотреть",
    emptyQueueTitle: "Очередь пуста",
    uploadVideo: "Загрузить видео",
    subscribeEyebrow: "Подписка",
    subscribeTitle: (price: string) => `Полный доступ за ${price} в месяц`,
  },

  nav: {
    sections: "Разделы кабинета",
    reels: "Студия",
    calendar: "Календарь",
    profile: "Профиль",
    inWorkTitle: "Сейчас в работе",
    loading: "Загружаем…",
    queueEmpty: "Очередь пуста.",
    readyCount: (n: number) => ` Готово: ${n} ${pluralRu(n, "сборка", "сборки", "сборок")}.`,
    batchesInWork: (n: number) => `${pluralRu(n, "сборка", "сборки", "сборок")} в работе`,
    queued: (n: number) => `В очереди: ${n}`,
    processing: (n: number) => `Монтируются: ${n}`,
    ready: (n: number) => `Готово: ${n}`,
  },

  studio: {
    aria: "Тип роликов",
    reach: "Охватные ролики",
    regular: REGULAR_KIND,
    regularOne: REGULAR_KIND_ONE,
    expert: "Экспертные ролики",
    soon: "Скоро",
    reachLead: "Берём трендовый ролик, ставим в него вашу подложку и тот же заголовок. Концовка и музыка остаются.",
    regularLead: "Ролик из вашего видео из галереи: ваша подложка, заголовок и описание того, что получает зритель.",
    expertLead: "Вы в кадре рассказываете как эксперт. Озвучку и аватар добавим позже.",
    expertTitle: "Экспертные ролики",
    expertBody:
      "Это ролик, где вы говорите в камеру как эксперт. Сборку с голосом и аватаром скоро добавим - раздел уже готовим.",
  },

  account: {
    trigger: "Аккаунт",
    loading: "Загружаем…",
    settings: "Аккаунт",
    signOut: "Выйти",
  },

  onboard: {
    eyebrow: "Шаг 1 из 3",
    title: "О чём твой блог?",
    subtitle: "Выбери один способ - или пропусти этот шаг.",
    igConnect: "Подключить Instagram",
    igOpening: "Открываем Instagram…",
    igReading: "Смотрим профиль…",
    igError: "Не получилось подключить. Попробуй ещё раз или выбери другой способ.",
    shotTitle: "Загрузить скриншот",
    aboutTitle: "Написать пару слов",
    or: "или",
    back: "Назад",
    aboutPlaceholder: "Например: учу женщин 30+ готовить без сахара",
    sitePlaceholder: "Сайт, если есть",
    next: "Дальше",
    thinking: "Разбираемся…",
    skip: "Пропустить",
    errAbout: "Напиши хотя бы пару слов",
    errSite: "Ссылка не похожа на сайт - проверь или оставь поле пустым",
    instaLink: "Ссылку на Instagram не прочитать - подключи Instagram или загрузи скриншот",
  },

  scan: {
    aria: "Скриншот профиля",
    shotAlt: (i: number) => `Скриншот ${i}`,
    removeShot: (i: number) => `Убрать скриншот ${i}`,
    reading: "Читаем профиль…",
    retry: "Попробовать ещё раз",
    errNone: "Добавь хотя бы один скриншот",
    errTooMany: (max: number) => `Больше ${max} скриншотов за раз не берём`,
    errNotImage: "Нужны картинки: скриншот профиля или статистики",
    errTooBig: "Слишком большой файл, до 10 МБ",
    errSend: "Не получилось отправить скриншоты. Попробуй ещё раз.",
  },

  niche: {
    aria: "Ниша",
    sectionTitle: "Настройки ниши",
    sectionLead: "Ниша для следующих роликов и аккаунт Instagram для публикации.",
    title: "Ниша",
    none: "Не выбрана",
    saved: "Сохранили. Следующие ролики соберём под эту нишу.",
    reconfigure: "Перенастроить нишу",
    product: "Что продаёшь",
    productPlaceholder: "Например: консультации по питанию",
    save: "Сохранить",
    cancel: "Отмена",
  },

  igAccount: {
    title: "Instagram-аккаунт",
    connected: "Подключён",
    notConnected: "Не подключён",
    connectedNote: "Автопубликация идёт в этот аккаунт. В подписку входит один аккаунт Instagram.",
  },

  codeWords: {
    title: "Кодовое слово",
    single: "Одно на все",
    perReel: "Своё на каждый",
    none: "Без кодового слова",
    placeholder: "ГАЙД",
    forReel: (i: number) => `Кодовое слово ролика ${i}`,
    sameAsAll: (w: string) => `Пусто - ${w}`,
    rewardLabel: "Что получит подписчик",
    rewardPlaceholder: "прайс-лист",
    rewardHelp: "Попадёт в подпись: Напиши «слово» в комментарии - пришлю …",
    rewardForReel: (i: number) => `Что получит подписчик за ролик ${i}`,
    rewardNotReady: "Это поле скоро можно будет сохранить.",
  },

  upload: {
    examplesTitle: "Примеры подложек",
    examplesHint:
      "Вертикальное видео 5-15 секунд, вы в кадре, без текста, сверху и снизу свободное место для заголовка.",
    examples: [
      "В машине, жест в камеру",
      "За рулём",
      "У машины на природе",
      "Эмоции в кадре",
      "Вечером, взгляд в камеру",
    ],
    demoEyebrow: "Шаг 2 из 3",
    demoTitle: "Загрузи подложки",
    demoTitleMore: (n: number) => (n === 1 ? "Добавь ещё одну подложку" : `Добавь ещё ${n} подложки`),
    title: "Новые Reels",
    /** Единственная подпись на зоне загрузки — по ТЗ, без пояснений. */
    caption: "Загрузите вертикальное видео, где вы в кадре",
    pickFiles: "Выбрать файлы",
    count: (n: number, max: number) => `${n} из ${max}`,
    errNotSupported: "Нужны фото (JPG, PNG, WebP) или видео (MP4, MOV)",
    errTooLarge: "Один файл может весить до 500 МБ.",
    errSession: "Сессия закончилась. Войди в кабинет ещё раз и повтори загрузку.",
    errCreate: "Не удалось начать сборку. Проверь соединение и попробуй ещё раз.",
    bytesOf: (loaded: string, total: string) => `${loaded} из ${total} МБ`,
    errorsCount: (n: number) => ` · ошибок: ${n}`,
    addMore: "Добавить ещё",
    overall: (p: number) => `Общий прогресс: ${p}%`,
    retry: "Повторить",
    replace: "Заменить",
    replaceFile: (name: string) => `Заменить ${name}`,
    remove: (name: string) => `Убрать ${name}`,
    fileProgress: (name: string) => `Прогресс загрузки ${name}`,
    fileUploaded: (mb: string) => `Загружено · ${mb} МБ`,
    fileError: "Ошибка",
    fileQueued: (mb: string) => `В очереди · ${mb} МБ`,
    notAllUploaded: "Не все файлы загрузились. Нажми «Повторить» у файлов с ошибкой или убери их.",
    creating: "Запускаем сборку…",
    uploading: (done: number, total: number) => `Загружаем ${done}/${total}…`,
    makeHooks: "Сделать хуки",
    build: "Собрать видео",
    limitMax: (n: number) => `Не больше ${n} файлов за раз`,
  },

  hooks: {
    eyebrow: "Шаг 3 из 3 · хуки",
    title: "Хуки для твоих подложек",
    regenerateAll: "Перегенерировать все",
    templates: "Генерация сейчас недоступна - подставили проверенные заготовки под нишу.",
    writing: "Пишем хук…",
    clipLabel: (i: number, name: string) => `Подложка ${i} · ${name}`,
    captionHint: (call: string) => `В подписи к ролику: ${call}`,
    another: "Другой вариант",
    confirm: (n: number) => `Всё верно, собрать ${n} ${reelWord(n)}`,
    replace: "Заменить подложки",
    errGenerate: "Не получилось написать хуки. Попробуй ещё раз.",
    errStart: "Не удалось запустить сборку. Проверь соединение и попробуй ещё раз.",
  },

  queue: {
    building: "Собираем ролики",
    queued: "Ролики в очереди",
    batchFrom: (time: string, n: number) =>
      `Сборка от ${time} · ${n} ${pluralRu(n, "подложки", "подложек", "подложек")}`,
    montage: "Монтаж",
    inQueue: (pos: number) => `В очереди${pos > 1 ? ` · ${pos}-я` : ""}`,
    refresh: "Обновить",
    uploadMore: "Загрузить ещё видео",
  },

  magic: {
    title: "Собираем ролики",
    aria: "Готовность роликов",
    sorting: "Сортируем подложки",
    sortingNote: (n: number) => `отобрано ${n} ${backingWord(n)} из 47 файлов`,
    writing: "Пишем хуки под нишу",
    writingNote: (d: number, t: number) => `готово ${d} из ${t}`,
    editing: "Монтируем ролики",
    editingNote: (d: number, t: number) => `собрано ${d} из ${t}`,
    done: "готово",
    now: "идёт",
    wait: "ждёт",
  },

  ready: {
    eyebrowDemo: "Демо-ролики",
    title: "Готовые ролики",
    scheduleFor: "Расписание на:",
    publishAll: "Опубликовать все по расписанию",
    pickFile: "Выбрать файл",
    addMoreDemo: (n: number) => (n === 1 ? "Добавить ещё одну подложку" : `Добавить ещё ${n} подложки`),
    failedSome: (n: number) => `Не получилось отправить ${n} ${reelWord(n)}. Попробуй ещё раз.`,
    scheduled: (period: string) => `Разложили по расписанию на ${period}.`,
    errSend: "Не получилось отправить. Попробуй ещё раз.",
    noOutputs: "Ролики собраны, но не загрузились. Нажми «Обновить» или обнови страницу.",
    noPreview: "Превью не загрузилось. Обнови страницу.",
    download: "Скачать",
    needInstagram: "Ролики уже в календаре. Чтобы они выходили в Instagram, подключите его во вкладке «Профиль».",
    addedToCalendar: (n: number) =>
      `${n} ${reelWord(n)} ${pluralRu(n, "добавлен", "добавлено", "добавлено")} в календарь`,
    noSlot: (n: number) =>
      `${n} ${reelWord(n)} пока без даты: календарь занят на 90 роликов вперёд. Как только место освободится, ${n === 1 ? "ролик встанет в календарь сам" : "ролики встанут в календарь сами"}. Скачать можно уже сейчас.`,
    openCalendar: "Открыть календарь",
    calendarHint: "Посмотреть, скачать или удалить ролик можно в календаре.",
  },

  memes: {
    cardButton: "Собрать охватный ролик",
    back: "К Студии",
    eyebrow: "Формат, который залетает",
    title: "Охватные ролики",
    shotTitle: "Кадр, где ты смотришь в камеру",
    shot: (i: number) => `кадр ${i}`,
    lineTitle: "Фраза на первом кадре",
    lines: [
      "Когда клиент пишет «а можно скидку»",
      "Когда пообещал выложить рилс каждый день",
      "Когда открыл монтаж в одиннадцать вечера",
      "Когда снял сторис, а звук не записался",
    ],
    ownLine: "Или напиши свою",
    clipTitle: "Ролик для второго кадра",
    clips: {
      door: { title: "Хлопок дверью", mood: "резкий финал" },
      sigh: { title: "Тяжёлый вздох", mood: "«ну опять»" },
      spill: { title: "Разлитый кофе", mood: "всё пошло не так" },
      fridge: { title: "Поиск в холодильнике", mood: "пустота" },
      phone: { title: "Залипание в телефон", mood: "прокрастинация" },
      joy: { title: "Внезапный восторг", mood: "получилось" },
    } as Record<string, { title: string; mood: string }>,
    uploadOwn: "Загрузить свой ролик",
    build: (n: number) => `Собрать ${n} ${reelWord(n)}`,
    demoNote: "В демо собирается один ролик с водяным знаком.",
  },

  reach: {
    title: "Охватные ролики",
    templatesTitle: "1. Трендовые ролики",
    templatesHint: "Заголовок остаётся как в оригинале: на него и идёт охват. Выберите один или несколько роликов.",
    auto: "Подобрать автоматически",
    autoHint: (n: number) => `Возьмём ${n} ${pluralRu(n, "ролик", "ролика", "роликов")}, которые вы ещё не собирали`,
    selected: (n: number) => `Выбрано: ${n}`,
    selectTemplate: (hook: string) => `Выбрать ролик «${hook}»`,
    person: "Человек в кадре",
    insertStart: "Подложка в начале",
    insertMiddle: "Подложка в середине",
    used: "Уже собирали",
    own: "Ваш",
    noPreview: "Без превью",
    emptyTitle: "Шаблонов пока нет",
    emptyText: "Библиотеку трендовых роликов мы ещё наполняем. А пока можно загрузить свой трендовый ролик: разберём его и сделаем шаблон только для вас.",
    backingTitle: "2. Ваша подложка",
    backingHint: "Вертикальное видео, где вы в кадре. Оно встанет в начало или в середину трендового ролика.",
    backingNone: "Подложек пока нет. Загрузите видео, примеры ниже.",
    backingUse: (name: string) => `Подложка ${name}`,
    uploadNew: "Загрузить видео",
    uploading: (p: number) => `Загружаем видео… ${p}%`,
    uploadError: "Не получилось загрузить видео. Попробуйте ещё раз.",
    uploadVideoOnly: "Нужно видео: MP4 или MOV.",
    codeTitle: "3. Кодовое слово",
    codeNone: "Без кодового слова",
    codeWith: "Со словом",
    build: (n: number) => `Собрать ${n} ${pluralRu(n, "охватный ролик", "охватных ролика", "охватных роликов")}`,
    needTemplate: "Выберите хотя бы один ролик или «Подобрать автоматически».",
    needBacking: "Сначала выберите или загрузите подложку.",
    demoLeft: (n: number) => `В демо можно собрать ещё ${n}`,
    limit: (n: number) => `За раз можно выбрать не больше ${n}`,
    queued: (n: number) => `${n} ${pluralRu(n, "охватный ролик", "охватных ролика", "охватных роликов")} в работе. Готовые появятся в «Готовых роликах» и в «Календаре» с меткой «Охватный».`,
    inWork: (n: number) => `Охватных в работе: ${n}`,
    readyTitle: "Готовые охватные ролики",
    toCalendar: "Открыть календарь",
    ownTitle: "Свой трендовый ролик",
    ownHint: "Загрузите залетевший ролик и перепишите его заголовок один в один. Мы разберём ролик и сделаем из него шаблон только для вас.",
    ownOpen: "Загрузить свой трендовый ролик",
    ownFile: "Видео ролика (MP4 или MOV, до 200 МБ)",
    ownPick: "Выбрать видео",
    ownHook: "Заголовок с ролика",
    ownHookPlaceholder: "Например: 3 ошибки, из-за которых нет клиентов",
    ownPerson: "В начале ролика человек в кадре",
    ownRights: "Ролик мой или у меня есть право его использовать",
    ownSubmit: "Загрузить и разобрать",
    ownDone: "Ролик загружен. Разбор займёт несколько минут.",
    ownStatusTitle: "Ваши ролики в разборе",
    ownStatus: {
      pending: "Ждёт разбора",
      analyzing: "Разбираем",
      ready: "Готов",
      needs_review: "Нужна проверка",
      failed: "Не получилось",
      rejected: "Отклонён",
    } as Record<string, string>,
    libraryToggle: "В общую библиотеку (только владелец)",
    librarySource: "Ссылка на оригинал (необязательно)",
    libraryRights: "Права на ролик есть: свой ролик или лицензия. Чужие ролики из Instagram в библиотеку не добавляем.",
    unavailable: "Раздел охватных роликов пока недоступен. Попробуйте позже.",
    loadError: "Не удалось загрузить шаблоны.",
    retry: "Повторить",
  },

  autopost: {
    title: "Автопубликация",
    connectNeeded: "Подключите Instagram, чтобы автопубликация заработала",
    requirement: "Нужен профессиональный аккаунт Instagram (Автор или Бизнес)",
    connect: "Подключить Instagram",
    error: "Не получилось открыть Instagram. Попробуй ещё раз.",
    paidUntil: (date: string) => `Тариф действует до ${date}`,
    daysLeft: (n: number) => (n > 0 ? `Осталось ${n} ${pluralRu(n, "день", "дня", "дней")}` : "Срок истекает сегодня"),
    renew: "Продлить",
  },

  calendar: {
    title: "Календарь",
    slotsNote: (times: string) => `${times} по Москве`,
    slotsAnd: "и",
    changeSlots: "Изменить время",
    slotsTitle: "Время публикации",
    slotsHelp:
      "Новые ролики встают на эти слоты сами. Будущие ролики, которые ещё не ушли в Instagram, переедут на новое время в тот же день.",
    slotLabel: (n: number) => `${n}-й слот`,
    slotsSave: "Сохранить время",
    slotsReset: (times: string) => `Вернуть ${times}`,
    slotsSaved: (moved: number) =>
      moved ? `Время сохранено. Перенесли ${moved} ${reelWord(moved)} на новое время.` : "Время сохранено.",
    slotsErrorFormat: "Укажи время в формате ЧЧ:ММ.",
    slotsErrorDuplicate: "Время слотов не должно повторяться.",
    slotsErrorSave: "Не получилось сохранить время. Попробуй ещё раз.",
    slotsNotReady: "Своё время публикации скоро можно будет задать. Пока слоты по умолчанию.",
    slotsClose: "Закрыть",
    slotsDay: (times: string) => `Слоты: ${times}`,
    empty: "Пока нет готовых роликов - они появятся здесь сами.",
    emptyAction: "Собрать ролики",
    autopostHint: "Автопубликация входит в подписку 1 590 ₽ · один аккаунт Instagram",
    autopilot: "автопилот включён",
    disconnect: "Отключить Instagram",
    disconnectError: "Не получилось отключить Instagram. Попробуй ещё раз.",
    published: "опубликован",
    scheduled: "запланирован",
    captionLabel: "Описание",
    captionShowMore: "Показать полностью",
    captionShowLess: "Свернуть",
    codeWordLabel: "Кодовое слово",
    codeWordNone: "без кодового слова",
    rewardLabel: "Что получит подписчик",
    captionSave: "Сохранить",
    captionSaving: "Сохраняем…",
    captionSaved: "Сохранили.",
    captionError: "Не получилось сохранить. Попробуй ещё раз.",
    captionNotReady: "Своё описание скоро можно будет сохранить. Пока меняется только кодовое слово.",
    captionLockedPublished: "Ролик уже опубликован - описание и кодовое слово изменить нельзя.",
    captionLockedScheduled: "Ролик уже стоит в очереди Instagram - описание и кодовое слово изменить нельзя.",
    captionLockedPast: "Время публикации уже прошло - описание и кодовое слово изменить нельзя.",
    weekdays: ["П", "В", "С", "Ч", "П", "С", "В"],
    dayEmpty: "В этот день роликов нет.",
    dayAdd: "Добавить ролики",
    prevMonth: "Предыдущий месяц",
    nextMonth: "Следующий месяц",
    dayLabel: (day: number, count: number) =>
      count ? `${day}, ${count} ${reelWord(count)}` : String(day),
    typeLegend: "Тип ролика",
    typeReach: "Охватный",
    typeRegular: REGULAR_KIND_SHORT,
    typeExpert: "Экспертный",
    watch: "Смотреть",
    download: "Скачать",
    delete: "Удалить",
    deleteConfirm: "Удалить ролик из календаря? Вернуть его будет нельзя.",
    deleteYes: "Да, удалить",
    deleteNo: "Отмена",
    deleteError: "Не получилось удалить. Попробуй ещё раз.",
    deleteLockedScheduled: "Ролик уже стоит в очереди Instagram, удалить его нельзя.",
  },

  paywall: {
    aria: "Полный доступ",
    title: "Открыть полный доступ",
    subscriptionLabel: "Подписка",
    includes: (n: number) => [
      "Ролики из ваших подложек с хуками под нишу",
      `${n} ${reelWord(n)} за одну сборку без водяного знака`,
      "Загрузка новых подложек без ограничений",
      "Календарь публикаций в кабинете",
      "Автопубликация в Instagram · один аккаунт",
    ],
    perMonth: "в месяц",
    agree: (price: string) =>
      `Согласен с ежемесячным списанием ${price}. Отменить можно в любой момент.`,
    errAgree: "Подтверди согласие с ежемесячным списанием",
    errEmail: "Не видим почту аккаунта. Обнови страницу и попробуй ещё раз.",
    customer: "Клиент",
    opening: "Открываем оплату…",
    subscribe: "Оформить подписку",
    subscribeFor: (price: string) => `Оформить подписку за ${price}`,
    seller: "Продавец:",
  },

  demoEnded: {
    eyebrow: "Демо закончилось",
    title: "Следующие ролики - по подписке",
  },

  subscribeBar: {
    aria: "Подписка",
    title: "Полный доступ",
    perMonth: "/мес",
    noWatermark: "без водяного знака",
    button: "Оформить подписку",
  },

  payment: {
    checking: "Оплата получена. Открываем доступ - это занимает несколько секунд.",
    ok: "Оплата прошла, подписка активна. Можно собирать новые ролики - все целиком и без водяного знака.",
    next: "Собрать новые ролики",
    failed:
      "Оплата не прошла - деньги не списаны. Можно попробовать ещё раз или выбрать другой способ.",
    stuck: (email: string | null) =>
      `Оплата прошла, но доступ пока не открылся. Чаще всего это значит, что платили с другой почты, а вошли под ${email ?? "этой"}. Войдите под той почтой, которой платили`,
    support: (contact: string) => `, или напишите нам: ${contact}`,
  },

  profile: {
    title: "Профиль",
    lead: "Ниша, Instagram, тариф и приглашения.",
    planTitle: "Тариф",
    planActive: "Полный доступ",
    planDemo: "Демо",
    demoLeft: (n: number) =>
      n > 0 ? `В демо осталось ${n} ${reelWord(n)} с водяным знаком.` : "Демо израсходовано.",
    referralTitle: "Реферальная ссылка",
    referralSoon: "Скоро здесь появится ваша ссылка для приглашения друзей.",
    accountTitle: "Аккаунт",
    toInstagram: "Подключить Instagram",
    toPlan: "Выбрать тариф",
    instagramGate: "Instagram подключается во вкладке «Профиль».",
    planGate: "Тарифы и оплата во вкладке «Профиль».",
    renewGate: (n: number) =>
      n > 0 ? `Тариф заканчивается через ${n} ${pluralRu(n, "день", "дня", "дней")}.` : "Тариф заканчивается сегодня.",
  },

  settings: {
    title: "Аккаунт",
    lead: "Язык, почта для входа, пароль и документы.",
    back: "Профиль",
    language: "Язык / Language",
    languageNote: "Применяется ко всему кабинету и сохраняется в аккаунте.",
    russian: "Русский",
    english: "English",
    emailTitle: "Почта для входа",
    current: "Сейчас:",
    pending: "Ждёт подтверждения:",
    newEmail: "Новая почта",
    changeEmail: "Сменить почту",
    emailSent: (target: string, current: string | null) =>
      `Отправили письмо со ссылкой на ${target}. Почта сменится, когда ты перейдёшь по ссылке. Если письмо пришло и на текущий адрес${current ? ` (${current})` : ""}, подтверди в обоих письмах.`,
    passwordTitle: "Пароль",
    setPasswordTitle: "Задать пароль",
    noPassword: "Ты входишь без пароля. Задай его, чтобы входить по почте и паролю.",
    fromReset: "Ты пришёл по ссылке из письма - придумай новый пароль.",
    currentPassword: "Текущий пароль",
    newPassword: "Новый пароль",
    passwordPlaceholder: (n: number) => `От ${n} символов`,
    repeatPassword: "Повтори новый пароль",
    changePassword: "Сменить пароль",
    savePassword: "Сохранить пароль",
    forgot: "Не помню пароль или не задавал его",
    passwordSaved: "Пароль сохранён. Теперь входи с почтой и новым паролем.",
    resetSent: (email: string | null) =>
      `Отправили ссылку на ${email ?? "твою почту"}. Перейди по ней - откроются настройки, и новый пароль можно будет задать без текущего.`,
    documents: "Документы",
    offer: "Публичная оферта",
    privacy: "Политика конфиденциальности",
  },

  validation: {
    emailTypo: "Похоже, в адресе почты опечатка",
    emailSame: "Это твоя текущая почта",
    currentRequired: "Введи текущий пароль",
    passwordMin: (n: number) => `Пароль от ${n} символов`,
    passwordSame: "Новый пароль совпадает с текущим",
    passwordMismatch: "Пароли не совпадают",
  },

  auth: {
    invalidLogin: "Неверная почта или пароль",
    notConfirmed: "Подтверди почту - ссылка пришла в письме",
    alreadyRegistered: "Аккаунт с этой почтой уже есть - войди",
    rateLimit: "Слишком много попыток, попробуй через минуту",
    weak: "Пароль слишком простой, придумай другой",
    emailTaken: "Эта почта уже занята другим аккаунтом",
    samePassword: "Новый пароль должен отличаться от старого",
    reauth: "Для смены пароля войди в кабинет заново и повтори",
    generic: "Не получилось, попробуй ещё раз",
    confirmEmail: "Почти готово: открой письмо и подтверди почту, потом войди.",
    sessionExpired: "Сессия закончилась, войди ещё раз",
    wrongCurrent:
      "Текущий пароль не подходит. Если пароля не было или ты его забыл, сбрось его по почте.",
  },

  ownerTest: {
    label: "Тест · видно только владельцу",
    reset: "Режим теста",
    resetTitle: "Сбросить кабинет?",
    resetText:
      "Удалятся все подложки и готовые ролики, ниша и кодовое слово, а подписка выключится. Кабинет откроется с онбординга. Отменить нельзя.",
    resetConfirm: "Сбросить",
    cancel: "Отмена",
    processingTitle: "Идёт монтаж",
    processingText: (n: number) =>
      `Сборок в монтаже: ${n}. Если сбросить сейчас, воркер не сможет их завершить, а его файлы удалит следующий сброс.`,
    forceConfirm: "Всё равно сбросить",
    subOn: "Активировать подписку",
    subOff: "Отключить подписку",
    failed: "Не получилось, попробуй ещё раз.",
    forbidden: "Нет доступа.",
  },

  /** Ответы сервера пишутся по-русски; здесь — как показать их пользователю. */
  serverError: (message: string) => message,
};

export type CabinetDict = typeof ru;
