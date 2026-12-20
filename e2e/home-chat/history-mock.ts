/** Synthetic server history for cold entry/refresh. No real account or data. */
export async function getChatHelpTurns() {
  const hasSavedMessages = new URLSearchParams(location.search).get("scene") === "focused-history";
  return {
    ok: true,
    conversationId: "11111111-1111-4111-8111-111111111111",
    helpTurns: hasSavedMessages ? [{
      id: "history-fixture", at: 1, user: "Сохранённый вопрос",
      answer: { kind: "text", text: "Сохранённый ответ" },
    }] : [],
  };
}
export async function saveChatHelpTurn() {
  return { ok: true };
}
