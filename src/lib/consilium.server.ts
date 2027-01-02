/**
 * Режим «Консилиум» в «Чате» OKI (1.685).
 * Над одним ответом работают несколько флагманских нейросетей: черновик OKI плюс независимые мнения
 * ещё трёх участников, затем главный редактор собирает единый усиленный ответ.
 * Если участник не ответил - работаем по остальным; если ответил меньше чем один - остаётся обычный ответ OKI.
 * Ключи только из переменных окружения сервера, в логи и ответы не попадают.
 */
import { recordAiUsage } from "./ai-usage.server";
import { normalizeOkiDashes, OKI_DASH_RULE_EN, OKI_DASH_RULE_RU } from "./oki-dashes";
import { okiProfileTopicsRule } from "./chat-model-choice";
import { isVideoModelChoiceRequest, okiDecember30ContextRule, okiDecember30Rules } from "./oki-approved-rules";

export const CONSILIUM_MODEL_FLAG = "consilium";
export const OWN_MODEL_FLAG = "own";
/** Полная цена запуска, когда ответили все участники (кредиты). */

const KIE_BASE = "https://api.kie.ai";
const EXPERT_TIMEOUT_MS = 40_000;
const SYNTH_TIMEOUT_MS = 50_000;

type Api = "responses" | "anthropic" | "chat";
type Expert = { id: string; role: string; roleEn: string; model: string; api: Api; url: string; priceModel: string };

const EXPERTS: readonly Expert[] = [
  { id: "gpt", role: "Стратег", roleEn: "Strategist", model: "gpt-6-3-astra", api: "responses", url: KIE_BASE + "/codex/v1/responses", priceModel: "gpt-6-astra" },
  { id: "claude", role: "Сценарист", roleEn: "Scriptwriter", model: "claude-opus-5-6", api: "anthropic", url: KIE_BASE + "/anthropic/v1/messages", priceModel: "claude-opus-5-6" },
  { id: "gemini", role: "Маркетолог", roleEn: "Marketer", model: "gemini-3.1-pro", api: "chat", url: KIE_BASE + "/gemini-3.1-pro/v1/chat/completions", priceModel: "gemini-3.1-pro" },
];
const EDITOR: Expert = { id: "grok", role: "Редактор", roleEn: "Editor", model: "grok-4-7", api: "responses", url: KIE_BASE + "/grok/v1/responses", priceModel: "grok-4.7" };

export type ConsiliumFetch = typeof fetch;
let fetchImpl: ConsiliumFetch | null = null;
/** Только для тестов. */
export function __setConsiliumFetch(f: ConsiliumFetch | null): void {
  fetchImpl = f;
}

function kieKey(): string {
  return process.env["KIE_API_KEY"]?.trim() ?? "";
}

export function consiliumConfigured(): boolean {
  if (process.env["CONSILIUM_DISABLED"] === "1") return false;
  return Boolean(kieKey());
}

/** Режим ответа: «own» - своя нейросеть клиента (обычный одиночный ответ), иначе «Консилиум» по умолчанию. */
export function wantsConsilium(model: string | null | undefined): boolean {
  return (model ?? "").trim().toLowerCase() !== OWN_MODEL_FLAG;
}

type CallResult = { text: string; ok: boolean; promptTokens: number; completionTokens: number };

function bodyError(j: unknown): boolean {
  if (!j || typeof j !== "object") return false;
  const o = j as Record<string, unknown>;
  const code = typeof o["code"] === "string" ? Number(o["code"]) : o["code"];
  if (typeof code === "number" && code !== 0 && code !== 200) return true;
  return Boolean(o["error"]);
}

function unwrap(j: unknown): Record<string, unknown> {
  const o = (j ?? {}) as Record<string, unknown>;
  if (o["data"] && typeof o["data"] === "object" && !("output" in o) && !("choices" in o) && !("content" in o)) {
    return o["data"] as Record<string, unknown>;
  }
  return o;
}

function responsesText(j: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const it of (Array.isArray(j["output"]) ? j["output"] : []) as Array<Record<string, unknown>>) {
    if (it?.["type"] !== "message") continue;
    for (const c of (Array.isArray(it["content"]) ? it["content"] : []) as Array<Record<string, unknown>>) {
      if (c?.["type"] === "output_text" && typeof c["text"] === "string") parts.push(c["text"]);
    }
  }
  if (!parts.length && typeof j["output_text"] === "string") parts.push(j["output_text"]);
  return parts.join("").trim();
}

function chatText(j: Record<string, unknown>): string {
  const choices = (Array.isArray(j["choices"]) ? j["choices"] : []) as Array<Record<string, unknown>>;
  const msg = (choices[0]?.["message"] ?? {}) as Record<string, unknown>;
  const c = msg["content"];
  if (typeof c === "string") return c.trim();
  if (Array.isArray(c)) return c.map((p) => (p && typeof p === "object" && typeof (p as Record<string, unknown>)["text"] === "string" ? (p as Record<string, unknown>)["text"] : "")).join("").trim();
  return "";
}

function anthropicText(j: Record<string, unknown>): string {
  const blocks = (Array.isArray(j["content"]) ? j["content"] : []) as Array<Record<string, unknown>>;
  return blocks.filter((b) => b?.["type"] === "text" && typeof b["text"] === "string").map((b) => b["text"] as string).join("").trim();
}

function usageOf(j: Record<string, unknown>): { promptTokens: number; completionTokens: number } {
  const u = (j["usage"] ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    promptTokens: n(u["input_tokens"]) || n(u["prompt_tokens"]),
    completionTokens: n(u["output_tokens"]) || n(u["completion_tokens"]),
  };
}

/** Запасной прямой вызов, если агрегатор не ответил: Grok 4.7 - напрямую, GPT-6.3 Astra - напрямую. Расход пишет сама обёртка. */
async function callDirect(e: Expert, system: string, input: string, maxTokens: number, timeoutMs: number, kind: string): Promise<CallResult> {
  const fail: CallResult = { text: "", ok: false, promptTokens: 0, completionTokens: 0 };
  try {
    const usage = await import("./ai-usage.server");
    let text = "";
    if (e.id === "grok") {
      const ai = await import("./ai-client.server");
      if (!ai.xaiConfigured()) return fail;
      text = await ai.xaiChatText({
        userId: null,
        kind,
        model: "grok-4.7",
        messages: [{ role: "system", content: system }, { role: "user", content: input }],
        maxTokens,
        timeoutMs,
        requirePaid: false,
      });
    } else if (e.id === "gpt") {
      const oa = await import("./openai-client.server");
      if (!oa.openaiConfigured()) return fail;
      text = await oa.openaiResponsesText({
        model: "gpt-6.3-astra",
        instructions: system,
        input,
        maxOutputTokens: maxTokens,
        timeoutMs,
        userId: null,
        kind,
        requirePaid: false,
      });
    } else {
      return fail;
    }
    text = (text ?? "").trim();
    if (!text) return fail;
    void usage;
    return {
      text,
      ok: true,
      promptTokens: Math.ceil((system.length + input.length) / 3),
      completionTokens: Math.ceil(text.length / 3),
    };
  } catch {
    return fail;
  }
}

async function callExpert(e: Expert, system: string, input: string, maxTokens: number, timeoutMs: number, kind: string): Promise<CallResult> {
  const key = kieKey();
  if (!key) return { text: "", ok: false, promptTokens: 0, completionTokens: 0 };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let ok = false;
  let usage = { promptTokens: 0, completionTokens: 0 };
  try {
    let body: Record<string, unknown>;
    const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: "Bearer " + key };
    if (e.api === "responses") {
      body = {
        model: e.model,
        stream: false,
        input: [
          { role: "system", content: [{ type: "input_text", text: system }] },
          { role: "user", content: [{ type: "input_text", text: input }] },
        ],
        max_output_tokens: maxTokens,
      };
    } else if (e.api === "anthropic") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
      body = { model: e.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: input }] };
    } else {
      body = { model: e.model, stream: false, max_tokens: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: input }] };
    }
    const res = await (fetchImpl ?? fetch)(e.url, { method: "POST", headers, body: JSON.stringify(body), signal: ctrl.signal });
    const raw = await res.text();
    let j: unknown = null;
    try {
      j = JSON.parse(raw);
    } catch {
      j = null;
    }
    if (!res.ok || !j || bodyError(j)) return { text: "", ok: false, promptTokens: 0, completionTokens: 0 };
    const o = unwrap(j);
    if (bodyError(o)) return { text: "", ok: false, promptTokens: 0, completionTokens: 0 };
    usage = usageOf(o);
    const text = e.api === "responses" ? responsesText(o) : e.api === "anthropic" ? anthropicText(o) : chatText(o);
    ok = Boolean(text);
    // Провайдер не вернул расход - оцениваем по длине (около 3 знаков на токен), чтобы не списать меньше закупки.
    if (ok && !usage.promptTokens && !usage.completionTokens) {
      usage = { promptTokens: Math.ceil((system.length + input.length) / 3), completionTokens: Math.ceil(text.length / 3) };
    }
    return { text, ok, ...usage };
  } catch {
    return { text: "", ok: false, promptTokens: 0, completionTokens: 0 };
  } finally {
    clearTimeout(timer);
    recordAiUsage({ kind, model: e.priceModel, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens, ok });
  }
}

async function callExpertWithFallback(e: Expert, system: string, input: string, maxTokens: number, timeoutMs: number, kind: string): Promise<CallResult> {
  const r = await callExpert(e, system, input, maxTokens, timeoutMs, kind);
  if (r.ok || (e.id !== "grok" && e.id !== "gpt")) return r;
  return callDirect(e, system, input, maxTokens, timeoutMs, kind + "-direct");
}

export type ConsiliumInput = {
  question: string;
  draft: string;
  history?: readonly { role: string; text: string }[] | undefined;
  lang: "ru" | "en";
  /** Память и профиль человека (портрет, ниша, подключённый аккаунт, «База знаний о тебе»). */
  memoryContext?: string | null | undefined;
};

export type ConsiliumUsage = { model: string; promptTokens: number; completionTokens: number; ok: boolean };

export type ConsiliumOutcome =
  | { applied: true; text: string; experts: number; total: number; usage: ConsiliumUsage[] }
  | { applied: false; reason: string };

const NEXT_MARK = /\[\[oki-next:[^\]]*\]\]/g;

/** Блок памяти для входа участников: пусто, если памяти нет. */
function memoryBlock(p: ConsiliumInput): string {
  const m = (p.memoryContext ?? "").trim();
  return m ? "Память и профиль клиента (ниша, продукт, аккаунт, база знаний о нём):\n" + m.slice(0, 3000) : "";
}

const DRAFT_FLEX_RULE =
  "Черновик - только отправная точка: если он сухой, шаблонный или отвечает встречным вопросом (например, «Про что пишем?»), свободно перепиши и усиль ответ. Если черновик уже хороший сценарий или список - сохрани этот тип ответа.";

function historyText(history: ConsiliumInput["history"]): string {
  return (history ?? [])
    .slice(-4)
    .map((h) => (h.role === "user" ? "Клиент: " : "OKI: ") + String(h.text ?? "").slice(0, 700))
    .join("\n")
    .slice(-2800);
}

function approvedRulesBlock(p: ConsiliumInput): string {
  const lang = p.lang === "en" ? "en" : "ru";
  return [okiDecember30Rules(lang), okiDecember30ContextRule(p.question, p.history, lang)].filter(Boolean).join("\n");
}

/** Запустить консилиум над черновиком ответа OKI. Никогда не бросает: при сбое возвращает applied=false. */
export async function runConsilium(p: ConsiliumInput): Promise<ConsiliumOutcome> {
  if (!consiliumConfigured()) return { applied: false, reason: "not_configured" };
  const langLine =
    p.lang === "en"
      ? "Answer in English. " + OKI_DASH_RULE_EN
      : "Отвечай по-русски, на «ты», только короткий дефис «-». " + OKI_DASH_RULE_RU;
  const hist = historyText(p.history);
  const base = [
    memoryBlock(p),
    hist ? "Предыдущий диалог:\n" + hist : "",
    "Задача клиента:\n" + p.question.slice(0, 4000),
    "Черновик ответа помощника OKI:\n" + p.draft.replace(NEXT_MARK, "").slice(0, 6000),
  ].filter(Boolean).join("\n\n");

  const started = Date.now();
  const opinions = await Promise.all(
    EXPERTS.map((e) =>
      callExpertWithFallback(
        e,
        [
          "Ты участник консилиума xReels - платформы коротких видео. Твоя роль: " + e.role + ".",
          e.role === "Стратег" ? "Оцени цель, аудиторию, смысл и структуру ответа." : "",
          e.role === "Сценарист" ? "Оцени текст, живость речи, хук и драматургию; предложи более сильные формулировки." : "",
          e.role === "Маркетолог" ? "Оцени удержание внимания, пользу для продвижения и призыв к действию." : "",
          "Посмотри на задачу и черновик. Коротко (до 120 слов) напиши: что в черновике сильно, что слабо или неточно, и какие конкретные правки или дополнения сделать. Без общих слов.",
          okiProfileTopicsRule(p.lang),
          approvedRulesBlock(p),
          langLine,
        ].filter(Boolean).join(" "),
        base,
        700,
        EXPERT_TIMEOUT_MS,
        "consilium-expert",
      ).then((r) => ({ e, ...r })),
    ),
  );
  const good = opinions.filter((o) => o.ok);
  const usage: ConsiliumUsage[] = opinions.map((o) => ({ model: o.e.priceModel, promptTokens: o.promptTokens, completionTokens: o.completionTokens, ok: o.ok }));
  // Черновик OKI - четвёртый голос. Нужен хотя бы один независимый участник, иначе консилиума нет.
  if (!good.length) return { applied: false, reason: "no_experts" };

  const marks = [...p.draft.matchAll(NEXT_MARK)].map((m) => m[0]);
  const synthInput = [
    base,
    "Мнения участников консилиума:",
    ...good.map((o) => o.e.role + ":\n" + o.text.slice(0, 2500)),
  ].join("\n\n");
  const synth = await callExpertWithFallback(
    EDITOR,
    [
      "Ты главный редактор консилиума xReels. У тебя черновик ответа помощника OKI и независимые мнения участников.",
      "Собери один итоговый ответ клиенту: возьми лучшее из черновика и мнений, исправь слабые места, убери повторы и воду.",
      DRAFT_FLEX_RULE,
      isVideoModelChoiceRequest(p.question)
        ? "Не упоминай консилиум, участников и черновик. Клиент просит выбрать модель для видео - ответь прямо, какой способ генерации или сборки в xReels подходит, без названий сторонних сервисов."
        : "Не упоминай консилиум, участников, модели и черновик.",
      okiProfileTopicsRule(p.lang),
      approvedRulesBlock(p),
      "Не отправляй клиента в другие разделы кабинета. Верни только текст итогового ответа, без служебных пометок.",
      langLine,
    ].join(" "),
    synthInput,
    3000,
    SYNTH_TIMEOUT_MS,
    "consilium-synth",
  );

  usage.push({ model: EDITOR.priceModel, promptTokens: synth.promptTokens, completionTokens: synth.completionTokens, ok: synth.ok });
  let text = synth.ok ? synth.text.replace(NEXT_MARK, "").trim() : "";
  if (!text) {
    // Редактор не ответил: если независимых мнений мало, честнее оставить черновик OKI.
    return { applied: false, reason: "synth_failed" };
  }
  if (marks.length) text = text + "\n\n" + marks[marks.length - 1];
  const experts = good.length + 1; // + черновик OKI
  const total = EXPERTS.length + 1;
  console.info("[consilium]", JSON.stringify({ experts, total, ms: Date.now() - started }));
  return { applied: true, text: normalizeOkiDashes(text), experts, total, usage };
}

const SINGLE: Record<string, Expert> = {
  "grok-4.7": EDITOR,
  "gpt-6.3-astra": EXPERTS[0]!,
  "claude-opus-5-6": EXPERTS[1]!,
  "gemini-3.1-pro": EXPERTS[2]!,
};

export type SingleOutcome =
  | { applied: true; text: string; usage: ConsiliumUsage[] }
  | { applied: false; reason: string };

/** Ответ выбранной клиентом отдельной флагманской модели поверх черновика OKI (формат и правила OKI сохраняются). */
export async function runSingleModel(modelId: string, p: ConsiliumInput): Promise<SingleOutcome> {
  const e = SINGLE[modelId];
  if (!e) return { applied: false, reason: "unknown_model" };
  if (!consiliumConfigured()) return { applied: false, reason: "not_configured" };
  const langLine =
    p.lang === "en"
      ? "Answer in English. " + OKI_DASH_RULE_EN
      : "Отвечай по-русски, на «ты», только короткий дефис «-». " + OKI_DASH_RULE_RU;
  const hist = historyText(p.history);
  const marks = [...p.draft.matchAll(NEXT_MARK)].map((m) => m[0]);
  const input = [
    memoryBlock(p),
    hist ? "Предыдущий диалог:\n" + hist : "",
    "Задача клиента:\n" + p.question.slice(0, 4000),
    "Черновик ответа помощника OKI (в нём учтены правила кабинета и контекст клиента):\n" + p.draft.replace(NEXT_MARK, "").slice(0, 6000),
  ].filter(Boolean).join("\n\n");
  const r = await callExpertWithFallback(
    e,
    [
      "Ты помощник OKI на платформе коротких видео xReels. Ответь клиенту на его задачу.",
      "Опирайся на правила и факты черновика и сделай ответ сильнее и точнее.",
      DRAFT_FLEX_RULE,
      okiProfileTopicsRule(p.lang),
      approvedRulesBlock(p),
      "Не упоминай черновик и не отправляй клиента в другие разделы кабинета. Верни только текст ответа.",
      langLine,
    ].join(" "),
    input,
    3000,
    SYNTH_TIMEOUT_MS,
    "chat-model-" + e.id,
  );
  const usage: ConsiliumUsage[] = [{ model: e.priceModel, promptTokens: r.promptTokens, completionTokens: r.completionTokens, ok: r.ok }];
  if (!r.ok) return { applied: false, reason: "model_failed" };
  let text = r.text.replace(NEXT_MARK, "").trim();
  if (marks.length) text = text + "\n\n" + marks[marks.length - 1];
  return { applied: true, text: normalizeOkiDashes(text), usage };
}
