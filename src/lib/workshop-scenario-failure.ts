export type ScenarioWriteFailure = "provider_unavailable" | "samples_unavailable" | "invalid_text" | "unexpected";

export class ScenarioWriteError extends Error {
  constructor(readonly reason: Exclude<ScenarioWriteFailure, "unexpected">) {
    super(reason);
  }
}

export function shouldStopWorkshopScenarioProvider(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const upstream = error as { status?: unknown; statusCode?: unknown; code?: unknown };
  return [400, 401, 402, 403, 404, 422, 429].some((status) =>
    upstream.status === status || upstream.statusCode === status)
    || upstream.code === "rate_limited";
}

export function scenarioWriteFailure(error: unknown): ScenarioWriteFailure {
  return error instanceof ScenarioWriteError ? error.reason : "unexpected";
}

const messages = {
  ru: {
    provider_unavailable: "Генерация сценариев временно недоступна. Подложки не отправлены на сборку.",
    samples_unavailable: "Сценарные образцы сейчас недоступны. Можно собрать ролик в режиме «Простой».",
    invalid_text: "Не удалось получить подходящий сценарий по этой теме. Уточни тему или аудиторию и попробуй снова.",
    unexpected: "Не удалось написать сценарии. Подложки не отправлены на сборку. Попробуй позже.",
  },
  en: {
    provider_unavailable: "Story generation is temporarily unavailable. The clips were not sent to render.",
    samples_unavailable: "Story examples are unavailable. You can make the Reel in Simple mode.",
    invalid_text: "No suitable story came back for this topic. Try a more specific topic or audience.",
    unexpected: "The stories could not be written. The clips were not sent to render. Try again later.",
  },
} as const;

export function scenarioWriteMessage(reason: ScenarioWriteFailure, lang: keyof typeof messages): string {
  return messages[lang][reason];
}
