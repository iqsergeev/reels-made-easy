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
  text: "Привет, я OKI! В чате можно разобрать Instagram по ссылке или @нику, без подключения аккаунта, или рассказать о продукте. Затем подберём идею для Reels. Хочешь делать сам - делай, а если что-то непонятно, я подскажу.",
  choices: {
    forme: "Сделай за меня",
    self: "Разберусь сам, подсказывай",
    meet: "Познакомимся (база знаний о тебе)",
  },
  later: "Позже",
  replies: {
    forme:
      "Договорились, веду тебя я. Расскажи, что ты предлагаешь и кому. Подберём идею и заголовок для Reels.",
    self: "В чате можно рассказать о продукте или прикрепить видео через «+». Если понадобится помощь, подскажу следующий шаг.",
  },
  go: { forme: "Начать знакомство", chat: "Спросить в «Чате»", continue: "Продолжить в чате" },
} as const;

export const WELCOME_EN = {
  text: "Hi, I'm OKI! In chat, we can analyze Instagram from a link or @handle, without connecting the account, or talk about your product. Then we'll pick an idea for a Reel.",
  choices: {
    forme: "Do it for me",
    self: "I'll figure it out, just guide me",
    meet: "Let's get acquainted (knowledge base about you)",
  },
  later: "Later",
  replies: {
    forme:
      "Tell me what you offer and who it's for. We'll choose an idea and a hook for your Reel.",
    self: "Describe your product or attach a clip using + in chat. Ask me for the next step whenever you need help.",
  },
  go: { forme: "Start getting acquainted", chat: "Ask in Chat", continue: "Continue in chat" },
} as const;
