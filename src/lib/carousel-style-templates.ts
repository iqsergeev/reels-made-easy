import type { AngleId, FontId, PaletteId } from "./carousel";

export type CarouselStyleKey = "editorial" | "swiss" | "minimal" | "noir" | "ocean" | "poster";

export type CarouselStyleTemplate = {
  id: string;
  styleKey: CarouselStyleKey;
  title: { ru: string; en: string };
  lead: { ru: string; en: string };
  badge: { ru: string; en: string };
  angle: AngleId;
  palette: PaletteId;
  font: FontId;
  slidesCount: number;
  aspect: "4:5";
  sampleTag: { ru: string; en: string };
  sampleHeading: { ru: string; en: string };
  sampleBody: { ru: string; en: string };
  prompt: { ru: string; en: string };
};

/** 6 курируемых стилей каруселей для экрана «Что создаём?» (без фиолетового и жёлтого). */
export const CAROUSEL_STYLE_TEMPLATES: readonly CarouselStyleTemplate[] = [
  {
    id: "carousel-editorial",
    styleKey: "editorial",
    title: { ru: "Журнал", en: "Editorial" },
    lead: { ru: "Редакционная вёрстка с засечками и чистой сеткой", en: "Editorial serif typography with clean spacing" },
    badge: { ru: "4:5 · 7 слайдов", en: "4:5 · 7 slides" },
    angle: "story",
    palette: "snow",
    font: "serif",
    slidesCount: 7,
    aspect: "4:5",
    sampleTag: { ru: "РАЗБОР · 01/07", en: "ISSUE · 01/07" },
    sampleHeading: { ru: "Почему один сильный кадр продаёт лучше десяти слов", en: "Why one strong frame sells better than ten lines" },
    sampleBody: { ru: "Личная история и 5 выводов для блога", en: "Personal story and 5 takeaways for your feed" },
    prompt: {
      ru: "Собери журнальную карусель-историю: как я перестроил подачу в блоге и вырос в охватах за 30 дней - с крупными заголовками и чётким выводом на каждом слайде",
      en: "Create an editorial story carousel: how I rebuilt my content format and grew reach in 30 days, with bold headings and a clear takeaway on every slide",
    },
  },
  {
    id: "carousel-swiss",
    styleKey: "swiss",
    title: { ru: "Швейцарская сетка", en: "Swiss grid" },
    lead: { ru: "Строгие линии, номера шагов и коралловый акцент", en: "Crisp grid lines, step numbers and coral accent" },
    badge: { ru: "4:5 · 7 слайдов", en: "4:5 · 7 slides" },
    angle: "steps",
    palette: "snow",
    font: "inter",
    slidesCount: 7,
    aspect: "4:5",
    sampleTag: { ru: "СИСТЕМА / 01", en: "SYSTEM / 01" },
    sampleHeading: { ru: "5 шагов к стабильному потоку заявок из Reels", en: "5 steps to steady inbound leads from Reels" },
    sampleBody: { ru: "Пошаговый план без воды и лишних терминов", en: "Step-by-step plan with zero fluff" },
    prompt: {
      ru: "Сделай пошаговую карусель в стиле швейцарской сетки: 5 конкретных шагов, как выстроить регулярный контент и получать заявки каждую неделю",
      en: "Create a step-by-step Swiss grid carousel: 5 concrete steps to build a consistent content engine and get weekly inbound leads",
    },
  },
  {
    id: "carousel-minimal",
    styleKey: "minimal",
    title: { ru: "Светлый минимализм", en: "Light minimal" },
    lead: { ru: "Много воздуха, спокойный ритм и чёткие чек-листы", en: "Generous whitespace, calm rhythm and crisp checklists" },
    badge: { ru: "4:5 · 6 слайдов", en: "4:5 · 6 slides" },
    angle: "checklist",
    palette: "snow",
    font: "inter",
    slidesCount: 6,
    aspect: "4:5",
    sampleTag: { ru: "ЧЕК-ЛИСТ", en: "CHECKLIST" },
    sampleHeading: { ru: "Проверь ролик перед публикацией за 60 секунд", en: "Check your reel in 60 seconds before posting" },
    sampleBody: { ru: "Первые 2 секунды, ритм, титры и финал", en: "First 2 seconds, pacing, captions and ending" },
    prompt: {
      ru: "Собери минималистичную карусель-чек-лист: 6 вещей, которые нужно проверить перед публикацией Reels, чтобы его досматривали до конца",
      en: "Create a light minimal checklist carousel: 6 things to check before publishing a Reel so viewers watch until the end",
    },
  },
  {
    id: "carousel-noir",
    styleKey: "noir",
    title: { ru: "Нуар", en: "Noir" },
    lead: { ru: "Глубокий графит и мятный акцент для экспертных разборов", en: "Deep charcoal with mint accent for expert breakdowns" },
    badge: { ru: "4:5 · 7 слайдов", en: "4:5 · 7 slides" },
    angle: "mistakes",
    palette: "night",
    font: "inter",
    slidesCount: 7,
    aspect: "4:5",
    sampleTag: { ru: "ОШИБКИ · 01", en: "MISTAKES · 01" },
    sampleHeading: { ru: "5 ошибок в начале ролика, из-за которых его пролистывают", en: "5 opening mistakes that make viewers scroll past" },
    sampleBody: { ru: "Что убрать и чем заменить уже сегодня", en: "What to cut and what to use instead today" },
    prompt: {
      ru: "Сделай тёмную экспертную карусель про 5 частых ошибок в начале коротких роликов и покажи, как исправить каждую за пару минут",
      en: "Create a dark noir expert carousel covering 5 common mistakes in the first seconds of short videos and how to fix each one",
    },
  },
  {
    id: "carousel-ocean",
    styleKey: "ocean",
    title: { ru: "Океан-градиент", en: "Ocean gradient" },
    lead: { ru: "Глубокий сине-бирюзовый градиент и мягкое свечение", en: "Deep blue-teal gradient with soft atmosphere" },
    badge: { ru: "4:5 · 7 слайдов", en: "4:5 · 7 slides" },
    angle: "myths",
    palette: "ocean",
    font: "inter",
    slidesCount: 7,
    aspect: "4:5",
    sampleTag: { ru: "МИФ / ФАКТ", en: "MYTH / FACT" },
    sampleHeading: { ru: "Алгоритмы не режут охваты - вот что реально мешает росту", en: "Algorithms are not hiding your posts - here is what really blocks growth" },
    sampleBody: { ru: "Разбираем 5 популярных мифов на цифрах", en: "Breaking down 5 common myths with real numbers" },
    prompt: {
      ru: "Собери карусель «Миф или факт» о продвижении через короткие видео: развенчай 5 популярных заблуждений простым языком",
      en: "Create a Myth vs Fact carousel about short-form video growth: debunk 5 common misconceptions in plain language",
    },
  },
  {
    id: "carousel-poster",
    styleKey: "poster",
    title: { ru: "Крупный плакат", en: "Bold poster" },
    lead: { ru: "Узкий крупный шрифт и контрастные сравнения", en: "Tall condensed display type for punchy comparisons" },
    badge: { ru: "4:5 · 6 слайдов", en: "4:5 · 6 slides" },
    angle: "compare",
    palette: "graphite",
    font: "narrow",
    slidesCount: 6,
    aspect: "4:5",
    sampleTag: { ru: "ДО / ПОСЛЕ", en: "BEFORE / AFTER" },
    sampleHeading: { ru: "Скучная подача vs цепляющий сценарий", en: "Flat delivery vs scroll-stopping script" },
    sampleBody: { ru: "Сравниваем формулировки на живых примерах", en: "Comparing hooks side by side on real examples" },
    prompt: {
      ru: "Сделай плакатную карусель-сравнение «Было - стало»: покажи на 5 примерах, как переписать скучный заголовок в цепляющий хук",
      en: "Create a bold poster comparison carousel: show 5 real before-and-after examples turning flat titles into scroll-stopping hooks",
    },
  },
];
