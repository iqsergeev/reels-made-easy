/**
 * Тексты и кнопки для Telegram: те же ответы, что в чате кабинета, только простым текстом.
 * Ссылки помощника [Подписка](cabinet:subscription) превращаются в кнопки под сообщением.
 */
import { hideRemovedFactoryName, splitChatSectionLinks, type ChatSectionId } from "../cabinet-chat-links";
import { CABINET_SECTION_VALUES } from "../cabinet-section";
import type { HelpAnswer } from "../cabinet-help";
import type { CabinetDict } from "../cabinet-i18n";
import { guessDirection, onbVerdict, type OnbState, type OnbStep } from "../onboarding-chat";
import { subtypeLabel } from "../niche-label";
import type { NicheId } from "../cabinet-content";

export const SITE_URL = "https://xreels.one";
/** Лимит Bot API на текст сообщения - 4096, берём с запасом. */
export const TG_TEXT_MAX = 4000;

export type TgButton = { text: string; url: string } | { text: string; callback_data: string };
export type TgMessage = { text: string; buttons?: TgButton[][]; replyToMessageId?: number };

const SECTION_SET = new Set<string>(CABINET_SECTION_VALUES);

export function cabinetUrl(section?: ChatSectionId | null): string {
  if (section && SECTION_SET.has(section)) return `${SITE_URL}/cabinet?section=${section}`;
  return `${SITE_URL}/cabinet`;
}

/** Текст помощника: ссылки на разделы - подписью в тексте и кнопками под сообщением. */
export function assistantMessage(text: string): TgMessage {
  const parts = splitChatSectionLinks(hideRemovedFactoryName(text));
  const seen = new Set<string>();
  const buttons: TgButton[][] = [];
  const out = parts
    .map((part) => {
      if (part.type === "text") return part.value;
      if (!seen.has(part.id)) {
        seen.add(part.id);
        buttons.push([{ text: part.label, url: cabinetUrl(part.id) }]);
      }
      return part.label;
    })
    .join("");
  return { text: out.trim() || text, ...(buttons.length ? { buttons } : {}) };
}

const PLATFORM: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
};

export function helpAnswerMessage(answer: HelpAnswer): TgMessage {
  if (answer.kind === "text") return assistantMessage(answer.text);
  if (answer.kind === "ask_act") {
    return assistantMessage(`${answer.text}\n\n«Сделаю сам» / «Сделай ты»`);
  }
  if (answer.kind === "hooks") {
    return assistantMessage([answer.text, ...answer.items.map((item) => `${item.label}: ${item.text}`)].join("\n"));
  }
  const lines = [answer.summary];
  for (const item of answer.items) {
    const where = [
      item.platform ? PLATFORM[item.platform] : "",
      item.handle ? `@${item.handle.replace(/^@/, "")}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    lines.push(
      `- ${[item.time, item.hook].filter(Boolean).join(" - ")}${where ? ` (${where})` : ""}`,
    );
  }
  if (answer.more > 0) lines.push(`И ещё ${answer.more}`);
  return {
    text: lines.filter((l) => l.trim()).join("\n"),
    buttons: [[{ text: "Медиаплан", url: cabinetUrl("mediaplan") }]],
  };
}

/** Длинный текст - несколько сообщений, режем по строкам. */
export function chunkText(text: string, max = TG_TEXT_MAX): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    const piece =
      line.length > max ? (line.match(new RegExp(`[\\s\\S]{1,${max}}`, "g")) ?? []) : [line];
    for (const p of piece) {
      if (cur && cur.length + 1 + p.length > max) {
        out.push(cur);
        cur = p;
      } else cur = cur ? `${cur}\n${p}` : p;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Подпись направления, как в чате кабинета. */
export function directionLabel(
  t: CabinetDict,
  d: { niche: NicheId; subtype: string; source?: string },
): string {
  if (d.source === "user" && d.subtype && !(d.subtype in t.nicheSubtypes)) return d.subtype;
  const sub = subtypeLabel(t, d.niche, d.subtype);
  return sub ? `${t.niches[d.niche].label}, ${sub.toLowerCase()}` : t.niches[d.niche].label;
}

/** Вопрос шага - так же, как во вкладке «Чат». */
export function stepQuestion(t: CabinetDict, state: OnbState, s: OnbStep = state.step): string {
  const C = t.onboardingChat;
  switch (s) {
    case "direction":
      if (!state.direction) return C.q.directionAsk;
      if (!state.direction.confirmed && state.direction.source !== "user") return C.q.directionAsk;
      return state.direction.source === "user"
        ? C.q.directionManual(directionLabel(t, state.direction))
        : C.q.direction(directionLabel(t, state.direction));
    case "direction_pick":
      return C.q.directionAsk;
    case "refine": {
      const v = onbVerdict(state);
      const V = C.verdict;
      const d = state.direction;
      return [
        C.q.refine,
        `${V.who}: ${v.who || V.unknown}`,
        `${V.what}: ${v.what || V.unknown}`,
        `${V.whom}: ${v.whom || V.unknown}`,
        `${V.goal}: ${v.goal || V.unknown}`,
        `${V.direction}: ${d ? directionLabel(t, d) : V.unknown}`,
        "",
        C.q.refineAsk,
      ].join("\n");
    }
    case "backings":
      return C.q.backings(state.direction?.label ?? "");
    case "results":
      return state.results ? C.q.results : C.q.generating;
    default:
      return C.q[s];
  }
}

/** Варианты ответа (чипы) шага - как во вкладке «Чат». */
export function stepChips(t: CabinetDict, state: OnbState, s: OnbStep = state.step): string[] {
  const C = t.onboardingChat;
  const branch = guessDirection(`${state.answers.who ?? ""} ${state.answers.what ?? ""}`).niche;
  switch (s) {
    case "what":
      return C.chips.what[branch];
    case "whom":
      return C.chips.whom[branch];
    case "goal":
      return C.chips.goal;
    case "tone":
      return [C.chips.ty, C.chips.vy];
    case "refine":
      return [C.chips.allRight];
    default:
      return [];
  }
}

/** Сообщение с текущим вопросом шага и кнопками-вариантами. */
export function stepMessage(t: CabinetDict, state: OnbState): TgMessage {
  const chips = stepChips(t, state);
  const buttons: TgButton[][] = chips.map((text, i) => [
    { text, callback_data: `c:${state.step}:${i}` },
  ]);
  if (state.step === "links")
    buttons.push([{ text: t.onboardingChat.chips.noLinks, callback_data: "s:links" }]);
  return { text: stepQuestion(t, state), ...(buttons.length ? { buttons } : {}) };
}

/** Итоги распаковки: заголовки, хуки и названия сценариев. */
export function resultsMessage(t: CabinetDict, state: OnbState): TgMessage | null {
  const r = state.results;
  if (!r) return null;
  const C = t.onboardingChat;
  const R = C.results;
  const blocks: string[] = [
    state.tier === "free" && state.backingsAt
      ? C.q.resultsBackings
      : state.direction?.label
        ? C.q.resultsDirection(state.direction.label)
        : C.q.results,
  ];
  const list = (items: string[]) =>
    items
      .slice(0, 7)
      .map((x, i) => `${i + 1}. ${x}`)
      .join("\n");
  if (r.headlines.length) blocks.push(`${R.headlines}:\n${list(r.headlines.map((h) => h.text))}`);
  if (r.hooks.length) blocks.push(`${R.hooks}:\n${list(r.hooks.map((h) => h.text))}`);
  if (r.scripts.length)
    blocks.push(`${R.scripts}:\n${list(r.scripts.map((s) => s.title || s.hook))}`);
  return {
    text: blocks.join("\n\n"),
    buttons: [[{ text: "Открыть в кабинете", url: cabinetUrl("chat") }]],
  };
}

export function upsellReelsMessage(t: CabinetDict): TgMessage {
  const R = t.onboardingChat.results;
  return {
    text: R.upsellAfterReels,
    // Одно сообщение - одна кнопка с ценой (как закреплённая кнопка в чате кабинета).
    buttons: [[{ text: t.subscribeBar.button, url: cabinetUrl("subscription") }]],
  };
}

/** Inline-клавиатура Bot API. */
export function replyMarkup(buttons?: TgButton[][]): { inline_keyboard: TgButton[][] } | undefined {
  return buttons?.length ? { inline_keyboard: buttons } : undefined;
}
