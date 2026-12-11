// Подмена ответа помощника: сервер без подписки отвечает blocked (модель не вызывалась).
const kind = new URLSearchParams(location.search).get("block") === "setup" ? "not_configured" : "subscription";
export const askCabinetHelp = async () => ({ ok: false as const, error: "blocked", blocked: kind });
