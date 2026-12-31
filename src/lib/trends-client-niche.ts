/**
 * Ниша клиента -> ниша ленты «В тренде».
 * Источники: profiles.niche / niche_subtype (старое направление) и описание из настроек «Ниша»
 * (brief_product, about, brief_audience, brief_notes). Если ничего не подходит, возвращаем null.
 */

export type ClientNicheSource = {
  niche?: string | null | undefined;
  nicheSubtype?: string | null | undefined;
  product?: string | null | undefined;
  about?: string | null | undefined;
  audience?: string | null | undefined;
  notes?: readonly string[] | null | undefined;
};

export const TREND_NICHE_IDS = [
  "real_estate",
  "beauty_health",
  "business_marketing",
  "experts_education",
  "ai_tech",
  "finance_investing",
  "mlm_network",
  "psychology_relationships",
  "fitness_nutrition",
  "ecommerce_products",
  "personal_lifestyle",
  "auto",
  "food_cooking",
  "humor_entertainment",
] as const;

export type TrendNicheId = (typeof TREND_NICHE_IDS)[number];

/** Порядок важен: более узкие ниши проверяются раньше общих («бизнес»). */
const KEYWORDS: Array<[TrendNicheId, RegExp]> = [
  [
    "real_estate",
    /недвижим|риелт|риэлт|новострой|застройщик|ипотек|квартир|апартамент|real\s?estate|realtor/i,
  ],
  [
    "mlm_network",
    /сетев(ой|ом|ого)\s+(бизнес|маркетинг)|\bмлм\b|\bmlm\b|network\s+marketing|партн[её]рск\w*\s+программ|herbalife|greenway|nl\s+international|faberlic|oriflame|сибирск\w*\s+здоров/i,
  ],
  [
    "ai_tech",
    /нейросет|искусственн\w*\s+интеллект|\bии\b|\bai\b|chatgpt|автоматизац|\bcrm\b|разработк\w*\s+(сайт|приложен)|программист|it[-\s]?(компан|услуг)|digital/i,
  ],
  [
    "psychology_relationships",
    /психолог|психотерап|отношени|таро|астролог|самооценк|коуч\w*\s+по\s+отношен|расстановк/i,
  ],
  [
    "finance_investing",
    /инвестиц|финанс|трейдинг|трейдер|крипт|бухгалтер|налог|накоплени|капитал/i,
  ],
  [
    "fitness_nutrition",
    /фитнес|трениров|тренер|спорт|похуден|нутрицио|питани[ея]\b|йог[аи]\b|бодибилд/i,
  ],
  [
    "beauty_health",
    /косметолог|косметик|макияж|визаж|бров|ресниц|маникюр|ногт|парикмахер|стилист|барбер|массаж|красот|уход\w*\s+за\s+(кож|лиц|волос)|здоров|врач|стоматолог|медицин|нутрициолог/i,
  ],
  [
    "food_cooking",
    /рецепт|кулинар|кондитер|выпечк|торт|повар|ресторан|кафе|кофейн|еда|готов(лю|ка|ить)/i,
  ],
  [
    "auto",
    /автомобил|автосервис|автоподбор|автосалон|авто\b|машин[аы]\b|детейлинг|шиномонтаж|водител/i,
  ],
  [
    "ecommerce_products",
    /маркетплейс|wildberries|вайлдберриз|\bozon\b|озон|интернет[-\s]?магазин|товар|распаковк|магазин|селлер|поставщик/i,
  ],
  ["humor_entertainment", /юмор|смешн|скетч|стендап|развлечен|мем|пранк|комеди/i],
  [
    "experts_education",
    /обучен|онлайн[-\s]?школ|курс|репетитор|преподавател|учител|образован|наставни|ментор|эксперт|консультант|юрист|адвокат/i,
  ],
  [
    "business_marketing",
    /маркетинг|маркетолог|продаж|продвижен|\bsmm\b|смм|таргет|бизнес|предприним|стартап|франшиз|реклам|агентств/i,
  ],
  [
    "personal_lifestyle",
    /личн\w*\s+(бренд|блог)|лайфстайл|lifestyle|блог\w*\s+о\s+(жизн|себе)|путешеств|мам[аы]\b|материнств|семь/i,
  ],
];

function fromText(text: string): TrendNicheId | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  for (const [id, re] of KEYWORDS) if (re.test(t)) return id;
  return null;
}

const LEGACY: Record<string, TrendNicheId> = {
  beauty: "beauty_health",
  auto: "auto",
  fitness: "fitness_nutrition",
  food: "food_cooking",
  expert: "experts_education",
};

export function clientNicheToTrendNiche(src: ClientNicheSource): TrendNicheId | null {
  const niche = typeof src.niche === "string" ? src.niche.trim().toLowerCase() : "";
  const subtype = typeof src.nicheSubtype === "string" ? src.nicheSubtype.trim() : "";
  if (niche === "realty") return "real_estate";
  if (niche === "mlm") return "mlm_network";

  // Свой подтип («Другое») и описание из настроек «Ниша» уточняют общее направление.
  const subtypeText =
    subtype && !["personal", "psychologist", "tarot", "realtor", "broker"].includes(subtype)
      ? subtype
      : "";
  const described = [
    subtypeText,
    src.product ?? "",
    src.about ?? "",
    src.audience ?? "",
    ...(src.notes ?? []),
  ]
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .join(" . ");
  const byText = fromText(described);
  if (byText) return byText;

  if (subtype === "psychologist" || subtype === "tarot") return "psychology_relationships";
  if (LEGACY[niche]) return LEGACY[niche]!;
  if (niche === "blog") return "personal_lifestyle";
  if ((TREND_NICHE_IDS as readonly string[]).includes(niche)) return niche as TrendNicheId;
  return null;
}

/** Сколько роликов в нише считаем достаточным, чтобы не расширять период. */
export const TRENDS_MIN_NICHE_ITEMS = 6;

/** Следующий более широкий период или null, если шире уже некуда. */
export function widerTrendPeriod(period: string): "30d" | "90d" | null {
  if (period === "7d" || period === "24h") return "30d";
  if (period === "30d") return "90d";
  return null;
}
