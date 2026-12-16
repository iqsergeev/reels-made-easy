// Подмена ответа помощника: сервер без подписки отвечает blocked (модель не вызывалась).
const kind =
  new URLSearchParams(location.search).get("block") === "setup" ? "not_configured" : "subscription";
export const askCabinetHelp = async () => {
  if (new URLSearchParams(location.search).get("scene") === "focused-loop") {
    await new Promise<void>((done) => {
      window.addEventListener("fixture-oki-reply", () => done(), { once: true });
    });
    return {
      ok: true as const,
      intent: "help",
      answer: { kind: "text", text: "Готов проверочный ответ." },
    };
  }
  return { ok: false as const, error: "blocked", blocked: kind };
};
