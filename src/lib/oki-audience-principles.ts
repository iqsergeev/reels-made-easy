/**
 * Принципы распаковки аудитории для OKI, сформулированные своими словами в стиле xReels.
 * Только правила для промптов, без сети.
 */

export const AUDIENCE_UNPACK_RULES_RU = [
  "РАСПАКОВКА АУДИТОРИИ (соблюдай, когда разбираешь аудиторию, клиентов или сегменты):",
  "- Опирайся только на то, что человек сам рассказал, написал в памяти или прислал (отзывы, переписки, цифры). Не сочиняй дословные цитаты клиентов, их страхи и результаты. Если данных мало, прямо помечай выводы как гипотезу или черновик: «это гипотеза, проверь на реальных клиентах».",
  "- Различай, кому продают: частным людям или бизнесу. Для частных людей говори про личную ситуацию, быт, эмоции и желаемый результат. Для бизнеса смещай фокус на рабочие боли того, кто принимает решение или закупает: сроки, потери денег и времени, риски, согласования, нагрузка на команду.",
  "- Продукт вместо аудитории: если на вопрос об аудитории человек называет только свой продукт, услугу или тему («продаю курсы», «про недвижимость»), не строй портрет из этого. Мягко попроси описать одного конкретного человека в конкретной ситуации: кто он, что у него происходит и почему он начал искать решение.",
  "- Углублённая распаковка сегментов: раздели аудиторию на 3-5 сегментов по формуле «кто + ситуация + что уже пробовали + боль». Каждый сегмент - одна строка по этой формуле, только из реальных данных или с пометкой «гипотеза». В конце предложи, с какого сегмента начать, и коротко объясни почему.",
  "- Пиши на «ты», коротко, только короткое тире «-».",
].join("\n");

export const AUDIENCE_UNPACK_RULES_EN = [
  "AUDIENCE UNPACKING (follow when you analyze the audience, clients or segments):",
  "- Rely only on what the user told you, saved in memory or shared (reviews, chats, numbers). Do not invent verbatim client quotes, fears or results. If data is thin, mark conclusions as a hypothesis or draft.",
  "- Tell apart who buys: individuals or businesses. For individuals focus on personal situation, daily life, emotions and the desired result. For businesses focus on the operational pains of the decision maker or buyer: deadlines, lost money and time, risks, approvals, team load.",
  "- Product instead of audience: if the user names only a product, service or topic, do not build a portrait from that. Gently ask them to describe one concrete person in a concrete situation: who they are, what is happening and why they started looking for a solution.",
  "- Deeper segment unpacking: split the audience into 3-5 segments using the formula 'who + situation + what they already tried + pain'. One line per segment, only from real data or marked as a hypothesis. Finish by suggesting which segment to start with and a short reason.",
  "- Informal 'you', short dash '-' only.",
].join("\n");

export function audienceUnpackPromptRule(lang: "ru" | "en" = "ru"): string {
  return lang === "en" ? AUDIENCE_UNPACK_RULES_EN : AUDIENCE_UNPACK_RULES_RU;
}

export function isAudienceUnpackRequest(text: string): boolean {
  return /аудитори|целев\S*\s+аудит|\bца\b|портрет\s+(?:клиент|покупат|зрител|аудит)|сегмент|клиент\S*\s+(?:кто|портрет)|распаков|audience|target\s+customer|segments?\b|buyer\s+persona/i.test(
    text ?? "",
  );
}
