/**
 * Первое знакомство с OKI (1.238): после регистрации OKI пишет первым, представляется и даёт три пути.
 * Один раз: выбор запоминается в браузере; «Позже» - до завтра. Тексты - только про реальные функции:
 * знакомство и профиль автора, хуки, заголовки и описания, подсказки по кабинету.
 * Про платное здесь нет ни слова: сначала OKI должен что-то сделать (oki-sales.ts).
 */
export type WelcomeChoice = "forme" | "self" | "meet";

export const WELCOME_LATER_MS = 24 * 60 * 60 * 1000;

export type WelcomeMemory = { choice: WelcomeChoice | null; laterUntil: number };
export const EMPTY_WELCOME: WelcomeMemory = { choice: null, laterUntil: 0 };

export function welcomeStorageKey(userId: string): string {
  return `xreels:oki-welcome:${userId}`;
}

export function parseWelcome(raw: string | null | undefined): WelcomeMemory {
  if (!raw) return EMPTY_WELCOME;
  try {
    const v = JSON.parse(raw) as Partial<WelcomeMemory> | null;
    if (!v || typeof v !== "object") return EMPTY_WELCOME;
    const choice = v.choice === "forme" || v.choice === "self" || v.choice === "meet" ? v.choice : null;
    const later = typeof v.laterUntil === "number" && Number.isFinite(v.laterUntil) ? v.laterUntil : 0;
    return { choice, laterUntil: later };
  } catch {
    return EMPTY_WELCOME;
  }
}

/** Показывать приветствие: человек ещё не начинал распаковку, не выбирал путь и не отложил на сегодня. */
export function shouldWelcome(mem: WelcomeMemory, brief: { show: boolean; started: boolean }, now: number): boolean {
  return brief.show && !brief.started && !mem.choice && now >= mem.laterUntil;
}

export const WELCOME_RU = {
  text: "Привет, я OKI! Я всегда рядом, пока ты в xReels. Могу сделать за тебя всё, что делается словами: познакомиться с тобой, собрать твой профиль, написать хуки, заголовки и описания. Порядок простой: сначала память, потом подложки в «Производстве». Хочешь делать сам - делай, а если что-то непонятно, просто спроси, я подскажу. Как тебе удобнее?",
  choices: {
    forme: "Сделай за меня",
    self: "Разберусь сам, подсказывай",
    meet: "Познакомимся (память)",
  },
  later: "Позже",
  replies: {
    forme:
      "Договорились, веду тебя я. Начнём со знакомства: быстро, за ~5 минут, и я сразу напишу хуки-заголовки, текст на подложку и призыв к действию, или подробно. Потом - подложки в «Производстве»: загрузишь туда видео для роликов, и я подскажу каждый шаг.",
    self: "Отлично, делай по-своему. Застрянешь - спроси меня в «Чате», подскажу, где что нажать. Начать можно с «Производства»: загрузи видео, где ты в кадре.",
  },
  go: { forme: "Начать знакомство", chat: "Спросить в «Чате»", studio: "Открыть «Производство»" },
} as const;

export const WELCOME_EN = {
  text: "Hi, I'm OKI! I'm always around while you use xReels. I can do for you everything that's done with words: get to know you, build your profile, write hooks, titles and captions. The order is simple: first memory, then backing videos in the Workshop. Want to do it yourself - go ahead, and if something is unclear, just ask and I'll help. What suits you?",
  choices: {
    forme: "Do it for me",
    self: "I'll figure it out, just guide me",
    meet: "Let's get acquainted (memory)",
  },
  later: "Later",
  replies: {
    forme:
      "Deal, I'll lead. We start with getting to know you: quick, in ~5 minutes, and I'll write hook titles, clip text and a call to action right away, or detailed. Then - backing videos in the Workshop: you'll upload videos for the reels there and I'll guide every step.",
    self: "Great, do it your way. If you get stuck, ask me in Chat and I'll show you where to click. You can start in the Workshop: upload videos where you are on camera.",
  },
  go: { forme: "Start getting acquainted", chat: "Ask in Chat", studio: "Open the Workshop" },
} as const;
