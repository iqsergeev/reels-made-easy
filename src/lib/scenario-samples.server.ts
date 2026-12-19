import { accountAnalysisPrompt, ACCOUNT_ANALYSIS_DATA_RULE } from "./production-text-source";
/**
 * «Сценарные ролики» по образцам (1.168): база образцов, обновление из таблицы владельца,
 * распознавание текста с кадра, генерация 3 абзацев + описания и выбор трека для воркера.
 * Только сервер (админ-клиент): клиенты таблицы образцов и треков не читают.
 */
import { findStockPhrases, liveStyleRules, styleVariant, type StyleVariant } from "./humanize-style";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResponsesModels } from "@lovable.dev/ai-gateway";
import type { HookLang } from "./cabinet-content";
import { nicheForPrompt } from "./niche-profile";
import { unpackPromptBlock, type UnpackProfile } from "./unpack";
import { hasIllustrativeScenarioStart, ILLUSTRATIVE_SCENARIO_RULE } from "./scenario-example";
import { ScenarioWriteError, shouldStopWorkshopScenarioProvider } from "./workshop-scenario-failure";
import {
  SCENARIO_COLLECT_ATTEMPTS,
  SCENARIO_COPY_RUN,
  SCENARIO_PARAGRAPH_LIMITS,
  SCENARIO_SAMPLES_MIN,
  SCENARIO_SHEET_ID,
  SCENARIO_SHEET_NAME,
  SCENARIO_SYNC_EVERY_MS,
  cleanScenarioCaption,
  collectedStatus,
  copiedRun,
  fitParagraph,
  hasBannedWords,
  looksLikeCsv,
  normalizeScenarioParagraphs,
  pickScenarioSamples,
  planSheetSync,
  sampleFromRow,
  sampleTags,
  samplesRuns,
  scenarioCaptionProblems,
  scenarioParagraphProblems,
  sheetReelCodes,
  splitCaption,
  usableSample,
  type ScenarioSample,
  type ScenarioSampleRow,
} from "./scenario-samples";

export const SCENARIO_SAMPLES_TABLE = "scenario_samples";
export const SCENARIO_MUSIC_TABLE = "scenario_music_tracks";
export const SCENARIO_MUSIC_BUCKET = "scenario-music";
const SETTINGS_KEY = "scenario_samples";
/** Та же модель с распознаванием изображений, что разбирает скриншоты профиля. */
export const SCENARIO_VISION_MODEL = "openai/gpt-6-astra" as const;
export const SCENARIO_TEXT_MODEL = "openai/gpt-6-astra" as const;

type Db = SupabaseClient;

export async function adminDb(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

const SAMPLE_COLUMNS = "reel_code, paragraphs, caption, tags, status, collected_at";

/** Активные образцы, годные для генерации (3 абзаца и описание). Сбой - пустой список. */
export async function loadUsableSamples(db?: Db): Promise<ScenarioSample[]> {
  try {
    const client = db ?? (await adminDb());
    const { data, error } = await client
      .from(SCENARIO_SAMPLES_TABLE)
      .select(SAMPLE_COLUMNS)
      .eq("status", "active")
      .order("collected_at", { ascending: false })
      .limit(500);
    if (error) return [];
    return ((data ?? []) as ScenarioSampleRow[]).map(sampleFromRow).filter(usableSample);
  } catch {
    return [];
  }
}

/** Хватает ли образцов, чтобы показывать галочку. */
export async function scenarioSamplesAvailable(db?: Db): Promise<boolean> {
  return (await loadUsableSamples(db)).length >= SCENARIO_SAMPLES_MIN;
}

// ---------- генерация ----------

export type SampleScenarioBrief = {
  niche: string | null;
  nicheSubtype?: string | null;
  product: string;
  audience: string;
  tone: "ty" | "vy";
  notes: string[];
  about?: string;
  lang: HookLang;
  handle?: string | null;
  unpack?: UnpackProfile | null;
  promptContext?: string;
  /** Workshop UI only: text must read as an example, not the author’s case. */
  productionExample?: boolean;
  /** Уже написанные тексты: не повторяем сюжеты. */
  avoid?: string[];
};

export type SampleScenarioItem = { paragraphs: string[]; caption: string };

export type SampleScenarioOptions = {
  model?: ResponsesModels;
  attempts?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  /** Для тестов: свой вызов модели. */
  ask?: (instructions: string, input: string) => Promise<string>;
};

const INSTRUCTIONS = [
  "Ты пишешь текст для сценарного ролика: короткая история от первого лица, наложенная на видео-подложку тремя отдельными текстовыми блоками, и подпись к ролику, которая раскрывает историю до конца.",
  "Пиши по-русски. Только короткое тире «-», длинное и среднее не используй.",
  "Не называй сторонние сервисы, площадки, бренды и модели ИИ. Говори «направление», не «ниша».",
  "Образцы - только пример структуры и ритма: ничего из них не копируй, ни одного предложения и ни одной цепочки из 4 и больше слов подряд.",
  liveStyleRules("ru"),
  "Ответ строго JSON.",
].join(" ");

function examplesBlock(samples: readonly ScenarioSample[]): string {
  return samples
    .map((s, i) => {
      const caption = s.caption.length > 1600 ? `${s.caption.slice(0, 1600)}…` : s.caption;
      return `Образец ${i + 1}\nАбзац 1: ${s.paragraphs[0]}\nАбзац 2: ${s.paragraphs[1]}\nАбзац 3: ${s.paragraphs[2]}\nОписание:\n${caption}`;
    })
    .join("\n\n---\n\n");
}

export function sampleScenarioPrompt(
  brief: SampleScenarioBrief,
  samples: readonly ScenarioSample[],
  variant?: StyleVariant,
): string {
  const { label, personal } = nicheForPrompt(brief.niche, brief.nicheSubtype, brief);
  const handle = (brief.handle ?? "").replace(/^@+/, "").trim();
  const [p1, p2, p3] = SCENARIO_PARAGRAPH_LIMITS;
  const unpack = [
    brief.about && `Автор о себе: ${brief.about}.`,
    brief.product && `Что продаёт автор: ${brief.product}.`,
    brief.audience && `Для кого: ${brief.audience}.`,
    brief.notes.length ? `Наблюдения по профилю: ${brief.notes.join("; ")}.` : "",
    personal
      ? brief.productionExample
        ? "Это личный блог: условная повседневная ситуация, а не случай автора; без клиентов и продаж."
        : "Это личный блог: история из жизни автора, без клиентов, договоров и продаж."
      : "",
    unpackPromptBlock(brief.unpack, brief.lang),
    accountAnalysisPrompt(brief.promptContext),
    handle ? `Ник для призыва подписаться: @${handle}.` : "Ника нет: призыв подписаться без @.",
  ]
    .filter(Boolean)
    .join("\n");
  const avoid = (brief.avoid ?? []).filter(Boolean).slice(0, 12);
  return [
    "ВХОД",
    `- Направление автора: ${label}.`,
    `- База знаний о тебе:\n${unpack || "нет данных - моделируй типичную ситуацию направления"}`,
    `- Образцы (${samples.length} шт., только как пример структуры и ритма, содержание брать нельзя):\n\n${examplesBlock(samples)}`,
    "",
    "НА ПОДЛОЖКЕ - РОВНО 3 АБЗАЦА",
    brief.productionExample
      ? `Абзац 1 - завязка и конфликт. ${p1.target[0]}-${p1.target[1]} символов, максимум ${p1.max}. Начни с «Представь:» или «Допустим,». Условный герой, узнаваемая ситуация и простая деталь; не пиши от первого лица автора и не придумывай точные суммы, годы, цитаты или результаты.`
      : `Абзац 1 - завязка и конфликт. ${p1.target[0]}-${p1.target[1]} символов, максимум ${p1.max}. 2-3 предложения, прошедшее время, первое лицо, род как у автора. Место и свидетели (при всех, за столом, на планёрке, при клиентах), близкий человек или долгие отношения с числом лет, факт против обвинения или ожидания, резкая реплика героя прямой речью в «ёлочках».`,
    brief.productionExample
      ? `Абзац 2 - действие и последствие. ${p2.target[0]}-${p2.target[1]} символов, максимум ${p2.max}, 1 предложение. Герой делает конкретный выбор, пробует привычный способ или замечает ошибку. Это меняет ситуацию, а не повторяет заголовок.`
      : `Абзац 2 - молчаливая реакция другой стороны. ${p2.target[0]}-${p2.target[1]} символов, максимум ${p2.max}, 1 предложение: действие вместо слов, без объяснений.`,
    brief.productionExample
      ? `Абзац 3 - конкретный поворот. ${p3.target[0]}-${p3.target[1]} символов, максимум ${p3.max}, 1 предложение, кончается тремя точками «...». Покажи новую деталь, выбор или неожиданное последствие, связанное с действием из абзаца 2. Зритель уже понимает, что именно изменилось; объяснение и решение будут в описании. Не заменяй поворот фразой «случилось кое-что важное».`
      : `Абзац 3 - обрыв. ${p3.target[0]}-${p3.target[1]} символов, максимум ${p3.max}, 1 предложение, кончается тремя точками «...»: маркер времени (а через неделю, а утром), новый человек или деталь, намёк, что герой ошибся. Ответа не давать.`,
    "",
    "ОПИСАНИЕ (ПОДПИСЬ) - 1200-1900 символов, ориентир 1500",
    brief.productionExample
      ? "1. ЗАГОЛОВОК КАПСОМ: начни с «ПРЕДСТАВЬ:» или «ДОПУСТИМ,» и сохрани условный характер ситуации. До 200 символов."
      : "1. ЗАГОЛОВОК КАПСОМ: 1-2 предложения до 200 символов, пересказ зацепки другими словами.",
    brief.productionExample
      ? "2. Пять блоков 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ по 1-3 предложения: продолжи именно этот пример, покажи причину поворота, доведи историю до развязки и дай один выполнимый шаг для указанной аудитории. Не пересказывай зацепку и не выдавай пример за реальный случай автора или клиента."
      : "2. Пять блоков 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣, короткие абзацы по 1-3 предложения, реплики отдельными строками в «ёлочках»: 1️⃣ сцена подробно; 2️⃣ эскалация, фраза с подложки, молчание другой стороны; 3️⃣ сдвиг, новая информация; 4️⃣ раскрытие, что было на самом деле; 5️⃣ итог.",
    "3. МОРАЛЬ КАПСОМ: 1 предложение до 150 символов - позиция автора в его направлении.",
    "4. Вопрос к зрителю на «ты»: «А у тебя было такое?», «А ты бы так смог?» (свои слова, не копируй).",
    `5. Призыв подписаться на «ты»${handle ? ` с ником @${handle}` : ""} и одной фразой, о чём блог.`,
    "",
    "ПРАВИЛА",
    "- Обращение к зрителю только на «ты». Хэштеги не ставь.",
    variant ? `- ${variant.line}` : "",
    "- Капсом только заголовок и мораль. На подложке капс не используй, кроме одного слова-усилителя.",
    brief.productionExample
      ? "- Данные разбора и брифа задают тему и аудиторию, а не подтверждают опыт. Возьми одну узнаваемую задачу или сомнение этой аудитории и сделай его важным для выбора героя; не ограничивайся названием темы. Если фактов мало, покажи типичную задачу и полезный шаг без точных чисел и цитат."
      : "- История принадлежит направлению автора: его клиенты, коллеги, команда, семья, ситуации из памяти.",
    "- Не выдумывай регалии, дипломы, количество клиентов, доходы и результаты, которых нет в памяти. Не обещай результат зрителю.",
    brief.productionExample
      ? "- Не добавляй реальные имена, места и деньги. Без оскорблений, насилия и интимных подробностей."
      : "- Новые люди, места, суммы, реплики и развязка. Без оскорблений, насилия, интимных подробностей и реальных публичных людей.",
    avoid.length ? `- Не повторяй эти сюжеты: ${avoid.join(" | ")}` : "",
    "",
    'ВЫХОД - строго JSON: {"paragraphs": ["абзац 1", "абзац 2", "абзац 3"], "caption": "описание целиком с переносами строк"}',
  ]
    .filter((line) => line !== null)
    .join("\n");
}

async function askModel(
  instructions: string,
  input: string,
  options?: SampleScenarioOptions,
): Promise<string> {
  if (options?.ask) return options.ask(instructions, input);
  const { generateResponse } = await import("./ai-gateway.server");
  const res = await generateResponse({
    model: options?.model ?? SCENARIO_TEXT_MODEL,
    instructions,
    input,
    text: {
      format: {
        type: "json_schema",
        name: "scenario_sample_reel",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["paragraphs", "caption"],
          properties: {
            paragraphs: { type: "array", items: { type: "string" } },
            caption: { type: "string" },
          },
        },
      },
    },
    ...(options?.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  const r = res as unknown as {
    output_text?: string;
    output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
  };
  return (
    r.output_text ??
    r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
    ""
  );
}

export class ScenarioCopyError extends Error {}

// Mechanical guard for obvious placeholders only. It doesn't judge creative
// quality or semantic relevance, and never rechecks customer edits at render.
function workshopStoryDevelopmentProblem(paragraphs: readonly string[], caption: string): string | null {
  const key = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (new Set(paragraphs.map(key)).size !== paragraphs.length)
    return "текст на подложке повторяет тот же абзац вместо развития";
  const turn = key(paragraphs[2] ?? "");
  const emptyTeaser = /(?:^| )(?:кое что|что то) (?:важное|неожиданное|необычное|странное|интересное)$|(?:^| )(?:дальше стало (?:интереснее|неожиданно)|вс[её] (?:изменилось|пошло не по плану)|таких поворотов никто не ожидал|этого никто не ожидал)$/u;
  if (emptyTeaser.test(turn))
    return "в третьем абзаце безликий обрыв; покажи конкретную новую деталь или последствие";
  const numbered = caption.split(/\n\s*\n/u)
    .filter((block) => /^\s*[1-5]\uFE0F?\u20E3/u.test(block))
    .map((block) => key(block.replace(/^\s*[1-5]\uFE0F?\u20E3\s*/u, "")));
  if (numbered.length >= 3 && new Set(numbered).size === 1)
    return "описание повторяет один абзац вместо развязки";
  return null;
}

/**
 * Один сценарный текст по образцам. Проверки: 3 абзаца в лимитах, описание с блоками,
 * без «ниши» и сторонних названий, без совпадения с образцами в 4 слова подряд -
 * иначе пишем заново. Бросает ошибку, если за attempts попыток не вышло.
 */
export async function generateSampleScenario(
  brief: SampleScenarioBrief,
  samples: readonly ScenarioSample[],
  allRuns: ReadonlySet<string>,
  options?: SampleScenarioOptions,
): Promise<SampleScenarioItem> {
  const attempts = Math.max(1, options?.attempts ?? 4);
  // Вариант стиля свой у каждого текста: ритм и лексика не сходятся в один шаблон.
  const input = sampleScenarioPrompt(brief, samples, styleVariant("ru"));
  const instructions = brief.productionExample
    ? INSTRUCTIONS.replace("короткая история от первого лица", "явно условная ситуация, не от лица автора") + " " + ILLUSTRATIVE_SCENARIO_RULE
    : INSTRUCTIONS;
  let lastProblem = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const extra = lastProblem ? `\n\nПрошлый вариант отклонён: ${lastProblem}. Напиши заново.` : "";
    let text = "";
    try {
      const system = brief.promptContext ? instructions + " " + ACCOUNT_ANALYSIS_DATA_RULE : instructions;
      text = await askModel(system, input + extra, options);
    } catch (e) {
      if (options?.signal?.aborted) throw e;
      if (brief.productionExample && (shouldStopWorkshopScenarioProvider(e) || attempt === attempts - 1))
        throw new ScenarioWriteError("provider_unavailable");
      if (attempt === attempts - 1) throw e;
      continue;
    }
    let parsed: { paragraphs?: unknown; caption?: unknown };
    try {
      const decoded: unknown = JSON.parse(text);
      if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) throw new Error("Expected a scenario object");
      parsed = decoded as typeof parsed;
    } catch {
      lastProblem = "ответ не JSON";
      continue;
    }
    const paragraphs = normalizeScenarioParagraphs(parsed.paragraphs).map((p, i) =>
      fitParagraph(p, SCENARIO_PARAGRAPH_LIMITS[i]!.max),
    );
    const caption = cleanScenarioCaption(parsed.caption);
    // The sample writer currently returns Russian in both locales. Validate the text it actually writes.
    if (brief.productionExample &&
        (!hasIllustrativeScenarioStart(paragraphs[0] ?? "", "ru") || !hasIllustrativeScenarioStart(caption, "ru"))) {
      lastProblem = "в начале подложки и описания должно быть «Представь:» или «Допустим,»";
      continue;
    }
    const problems = [
      ...scenarioParagraphProblems(paragraphs),
      ...scenarioCaptionProblems(caption),
    ];
    // Короткое описание или лишний символ - не повод выбрасывать историю, длину абзацев проверяем строго.
    const hard = problems.filter(
      (p) => !["caption_blocks", "caption_short"].includes(p) || caption.length < 600,
    );
    if (hard.length) {
      const lens = paragraphs.map((p) => p.length).join("/");
      lastProblem = `нарушены лимиты (${hard.join(", ")}); длины абзацев ${lens}, максимум ${SCENARIO_PARAGRAPH_LIMITS.map((l) => l.max).join("/")}`;
      continue;
    }
    if (brief.productionExample) {
      const developmentProblem = workshopStoryDevelopmentProblem(paragraphs, caption);
      if (developmentProblem) {
        lastProblem = developmentProblem;
        continue; // Existing attempt budget, no added quality/grading request.
      }
    }
    const all = [...paragraphs, caption].join("\n");
    if (hasBannedWords(all)) {
      lastProblem = "есть запрещённые слова (ниша или названия сервисов)";
      continue;
    }
    const run = copiedRun(all, allRuns, SCENARIO_COPY_RUN);
    if (run) {
      lastProblem = `совпадение с образцом «${run}»`;
      continue;
    }
    // Штампы вроде «в мире, где…» - мягкая проверка: переписываем, но на последней попытке берём как есть.
    const stock = findStockPhrases(all);
    if (stock.length && attempt < attempts - 1) {
      lastProblem = `штампы: «${stock.slice(0, 3).join("», «")}», пиши проще и живее`;
      continue;
    }
    return { paragraphs, caption };
  }
  if (brief.productionExample) throw new ScenarioWriteError("invalid_text");
  throw new ScenarioCopyError(`Scenario generation failed: ${lastProblem || "no answer"}`);
}

/** Контекст клиента для подбора близких образцов. */
export function briefContext(brief: SampleScenarioBrief): string {
  const { label } = nicheForPrompt(brief.niche, brief.nicheSubtype, brief);
  return [
    label,
    brief.about ?? "",
    brief.product,
    brief.audience,
    ...brief.notes,
    unpackPromptBlock(brief.unpack, brief.lang),
    brief.promptContext ?? "",
  ].join(" ");
}

/** Тексты на несколько подложек: свои 5-8 образцов на каждую, разные сюжеты. */
export async function generateSampleScenarios(
  brief: SampleScenarioBrief,
  count: number,
  options?: SampleScenarioOptions & { samples?: ScenarioSample[] },
): Promise<SampleScenarioItem[]> {
  const samples = options?.samples ?? (await loadUsableSamples());
  if (samples.length < SCENARIO_SAMPLES_MIN) {
    if (brief.productionExample) throw new ScenarioWriteError("samples_unavailable");
    throw new Error("Not enough scenario samples");
  }
  const runs = samplesRuns(samples);
  const context = briefContext(brief);
  const write = (i: number) =>
    generateSampleScenario(brief, pickScenarioSamples(samples, context, 6 + (i % 3)), runs, options);
  // A manual bulk request verifies its first generation before fanning out.
  // A provider rejection stops the batch without paying for the remaining drafts.
  if (brief.productionExample && count > 1) {
    const first = await write(0);
    return [first, ...await Promise.all(Array.from({ length: count - 1 }, (_, i) => write(i + 1)))];
  }
  return Promise.all(Array.from({ length: count }, (_, i) => write(i)));
}

// ---------- обновление из таблицы ----------

type SyncState = {
  lastSyncAt?: string;
  lastError?: string | null;
  total?: number;
  requestedAt?: string | null;
};

async function readState(db: Db): Promise<SyncState> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", SETTINGS_KEY)
    .maybeSingle();
  const value = (data as { value?: unknown } | null)?.value;
  return value && typeof value === "object" ? (value as SyncState) : {};
}

async function writeState(db: Db, patch: SyncState): Promise<void> {
  const current = await readState(db);
  await db.from("app_settings").upsert(
    {
      key: SETTINGS_KEY,
      value: { ...current, ...patch },
      updated_at: new Date().toISOString(),
    } as never,
    { onConflict: "key" },
  );
}

export type SheetSyncResult =
  | { ok: true; total: number; added: number; reactivated: number; deactivated: number }
  | { ok: false; error: "no_access" | "fetch" | "db"; message: string };

const SHEET_URLS = [
  `https://docs.google.com/spreadsheets/d/${SCENARIO_SHEET_ID}/gviz/tq?tqx=out:csv&headers=0&sheet=${encodeURIComponent(SCENARIO_SHEET_NAME)}`,
  `https://docs.google.com/spreadsheets/d/${SCENARIO_SHEET_ID}/export?format=csv&gid=0`,
];

/** CSV таблицы без входа (таблица открыта по ссылке). Нет доступа - no_access. */
export async function fetchSheetCsv(
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; csv: string } | { ok: false; error: "no_access" | "fetch" }> {
  let sawLogin = false;
  for (const url of SHEET_URLS) {
    try {
      const res = await fetcher(url, { redirect: "follow", headers: { Accept: "text/csv" } });
      const body = await res.text();
      if (res.status === 401 || res.status === 403 || /accounts\.google\.com/.test(res.url ?? "")) {
        sawLogin = true;
        continue;
      }
      if (!res.ok) continue;
      if (!looksLikeCsv(res.headers.get("content-type"), body)) {
        sawLogin = true;
        continue;
      }
      return { ok: true, csv: body };
    } catch {
      // следующий адрес
    }
  }
  return { ok: false, error: sawLogin ? "no_access" : "fetch" };
}

/** Перечитывает таблицу: новые ссылки - pending, удалённые - inactive, вернувшиеся - снова в работе. */
export async function syncScenarioSheet(
  db: Db,
  fetcher: typeof fetch = fetch,
): Promise<SheetSyncResult> {
  const sheet = await fetchSheetCsv(fetcher);
  const now = new Date().toISOString();
  if (!sheet.ok) {
    const message =
      sheet.error === "no_access"
        ? "Таблица не открывается без входа: владельцу нужно включить доступ «Все, у кого есть ссылка - читатель»."
        : "Не удалось скачать таблицу, попробуем позже.";
    await writeState(db, { lastSyncAt: now, lastError: message, requestedAt: null });
    return { ok: false, error: sheet.error, message };
  }
  const rows = sheetReelCodes(sheet.csv);
  const { data: existing, error } = await db
    .from(SCENARIO_SAMPLES_TABLE)
    .select("reel_code, status, paragraphs");
  if (error) return { ok: false, error: "db", message: "База образцов недоступна." };
  const plan = planSheetSync(
    rows,
    (existing ?? []) as { reel_code: string; status: string; paragraphs: string[] | null }[],
  );
  const position = new Map(rows.map((r, i) => [r.code, i + 1]));
  if (plan.add.length) {
    const { error: insertError } = await db.from(SCENARIO_SAMPLES_TABLE).insert(
      plan.add.map((r) => ({
        reel_code: r.code,
        url: r.url,
        status: "pending",
        sheet_position: position.get(r.code) ?? null,
      })),
    );
    if (insertError)
      return { ok: false, error: "db", message: "Не удалось записать новые ссылки." };
  }
  for (const r of plan.reactivate) {
    await db
      .from(SCENARIO_SAMPLES_TABLE)
      .update({ status: r.status, attempts: 0, updated_at: now })
      .eq("reel_code", r.code);
  }
  if (plan.deactivate.length) {
    await db
      .from(SCENARIO_SAMPLES_TABLE)
      .update({ status: "inactive", updated_at: now })
      .in("reel_code", plan.deactivate);
  }
  for (const r of rows) {
    await db
      .from(SCENARIO_SAMPLES_TABLE)
      .update({ sheet_position: position.get(r.code) })
      .eq("reel_code", r.code)
      .neq("sheet_position", position.get(r.code) ?? 0);
  }
  await writeState(db, { lastSyncAt: now, lastError: null, total: rows.length, requestedAt: null });
  return {
    ok: true,
    total: rows.length,
    added: plan.add.length,
    reactivated: plan.reactivate.length,
    deactivated: plan.deactivate.length,
  };
}

/** Кнопка «Обновить сейчас»: таблица читается сразу, кадры соберёт воркер при следующем заходе. */
export async function requestScenarioSync(db: Db): Promise<SheetSyncResult> {
  return syncScenarioSheet(db);
}

/** Воркеру: раз в сутки перечитать таблицу и выдать ссылки, которые ещё не собраны. */
export async function nextScenarioCollectJobs(
  db: Db,
  limit = 5,
): Promise<{ sync: SheetSyncResult | null; items: { code: string; url: string }[] }> {
  const state = await readState(db);
  const due =
    !state.lastSyncAt ||
    Date.now() - Date.parse(state.lastSyncAt) >= SCENARIO_SYNC_EVERY_MS ||
    Boolean(state.requestedAt);
  const sync = due ? await syncScenarioSheet(db) : null;
  const { data } = await db
    .from(SCENARIO_SAMPLES_TABLE)
    .select("reel_code, url")
    .eq("status", "pending")
    .lt("attempts", SCENARIO_COLLECT_ATTEMPTS)
    .order("sheet_position", { ascending: true, nullsFirst: false })
    .limit(limit);
  return {
    sync,
    items: ((data ?? []) as { reel_code: string; url: string }[]).map((r) => ({
      code: r.reel_code,
      url: r.url,
    })),
  };
}

/** Текст с кадра по абзацам (модель с распознаванием изображений). */
export async function readFrameParagraphs(
  frameDataUrl: string,
  ask?: (dataUrl: string) => Promise<string>,
): Promise<string[]> {
  let text: string;
  if (ask) text = await ask(frameDataUrl);
  else {
    const { generateResponse } = await import("./ai-gateway.server");
    const res = await generateResponse({
      model: SCENARIO_VISION_MODEL,
      instructions:
        "Ты считываешь текст, наложенный на кадр короткого вертикального видео. Переписывай дословно, с той же орфографией, регистром и знаками. Ничего не добавляй и не исправляй.",
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: "Перепиши текст, наложенный поверх видео. Каждый отдельный текстовый блок (абзац, отделённый отступом или своей плашкой) - отдельный элемент массива paragraphs, по порядку сверху вниз. Переносы строк внутри блока замени пробелами. Не включай ник, интерфейс, водяные знаки и надписи на предметах в кадре. Если текста нет - пустой массив. Ответь JSON.",
            },
            { type: "input_image" as const, image_url: frameDataUrl, detail: "high" as const },
          ],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "frame_text",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["paragraphs"],
            properties: { paragraphs: { type: "array", items: { type: "string" } } },
          },
        },
      },
    });
    const r = res as unknown as {
      output_text?: string;
      output?: Array<{ content?: Array<{ type: string; text?: string }> }>;
    };
    text =
      r.output_text ??
      r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
      "";
  }
  const parsed = JSON.parse(text) as { paragraphs?: unknown };
  return (Array.isArray(parsed.paragraphs) ? parsed.paragraphs : [])
    .map((p) =>
      String(p ?? "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .slice(0, 8);
}

export type CollectInput = {
  code: string;
  frame?: string | null | undefined;
  caption?: string | null | undefined;
  error?: string | null | undefined;
};

/** Воркер прислал кадр и подпись: распознаём текст и решаем статус. Сбой - «нужна проверка». */
export async function saveCollectedSample(
  db: Db,
  input: CollectInput,
  ocr: (dataUrl: string) => Promise<string[]> = (u) => readFrameParagraphs(u),
): Promise<{ ok: boolean; status: string }> {
  const now = new Date().toISOString();
  const { data: row } = await db
    .from(SCENARIO_SAMPLES_TABLE)
    .select("reel_code, attempts, status")
    .eq("reel_code", input.code)
    .maybeSingle();
  if (!row) return { ok: false, status: "missing" };
  const attempts = Number((row as { attempts?: number }).attempts ?? 0) + 1;
  let paragraphs: string[] = [];
  let error = (input.error ?? "").slice(0, 200);
  if (input.frame) {
    try {
      paragraphs = await ocr(input.frame);
    } catch {
      error = error || "Не удалось распознать текст на кадре";
    }
  } else if (!error) error = "Нет кадра";
  const { caption, hashtags } = splitCaption(input.caption ?? "");
  const status = collectedStatus(paragraphs, caption);
  if (
    status === "review" &&
    !paragraphs.length &&
    !caption &&
    attempts < SCENARIO_COLLECT_ATTEMPTS &&
    input.error
  ) {
    // Сеть или площадка не ответили - попробуем ещё раз при следующем заходе.
    await db
      .from(SCENARIO_SAMPLES_TABLE)
      .update({ attempts, last_error: error || null, updated_at: now })
      .eq("reel_code", input.code);
    return { ok: true, status: "pending" };
  }
  if (status === "review" && !error)
    error = !paragraphs.length ? "На кадре не нашли текст" : "Нет описания";
  await db
    .from(SCENARIO_SAMPLES_TABLE)
    .update({
      paragraphs,
      caption: caption.slice(0, 4000),
      hashtags,
      tags: sampleTags(paragraphs, caption),
      status,
      attempts,
      last_error: status === "active" ? null : error || null,
      collected_at: now,
      updated_at: now,
    })
    .eq("reel_code", input.code);
  return { ok: true, status };
}

// ---------- треки ----------

export type MusicTrackRow = {
  id: string;
  title: string;
  object_path: string;
  content_type: string;
  file_size: number;
  actual_from: string;
  actual_until: string | null;
  enabled: boolean;
  created_at: string;
};

/** Дата по Москве (YYYY-MM-DD): актуальность трека считаем в часовом поясе сервиса. */
export function moscowDate(now = new Date()): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function trackIsCurrent(
  t: Pick<MusicTrackRow, "enabled" | "actual_from" | "actual_until">,
  today: string,
): boolean {
  return t.enabled && t.actual_from <= today && (!t.actual_until || t.actual_until >= today);
}

/** Актуальный трек для сценарного ролика (случайный из актуальных) или null. */
export async function pickCurrentTrack(
  db: Db,
  random: () => number = Math.random,
): Promise<MusicTrackRow | null> {
  try {
    const { data, error } = await db
      .from(SCENARIO_MUSIC_TABLE)
      .select(
        "id, title, object_path, content_type, file_size, actual_from, actual_until, enabled, created_at",
      )
      .eq("enabled", true)
      .limit(200);
    if (error) return null;
    const today = moscowDate();
    const current = ((data ?? []) as MusicTrackRow[]).filter((t) => trackIsCurrent(t, today));
    if (!current.length) return null;
    return current[Math.floor(random() * current.length)] ?? current[0]!;
  } catch {
    return null;
  }
}
