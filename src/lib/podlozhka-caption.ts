/** Запасное описание к ролику, если модель недоступна: короткое, на «ты», с призывом. */
export function fallbackPodlozhkaCaption(hookText: string, topic: string, lang: "ru" | "en"): string {
  const hook = hookText.replace(/\s+/g, " ").trim().replace(/[.!?…]+$/, "");
  const about = topic.trim();
  if (lang === "en") {
    return [hook ? hook + "." : "", about ? "A short story about " + about + "." : "", "Save it so you don't lose it, and tell me in the comments - have you had this too?"].filter(Boolean).join("\n\n");
  }
  return [hook ? hook + "." : "", about ? "Коротко про " + about + " - без воды и по делу." : "", "Сохрани, чтобы не потерять, и напиши в комментариях - у тебя было так же?"].filter(Boolean).join("\n\n");
}

/** Чистит ответ модели: без кавычек, без длинного тире, с ограничением длины. */
export function cleanPodlozhkaCaption(raw: string, max: number): string {
  return raw.replace(/^["«\s]+|["»\s]+$/g, "").replace(/[\u2014\u2013]/g, "-").trim().slice(0, max);
}
