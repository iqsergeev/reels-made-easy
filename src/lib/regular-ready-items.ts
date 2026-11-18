import type { CabinetCalendarItem, CabinetOutput } from "@/lib/cabinet.functions";

/** Собирает готовые «Ролики с заголовками» для сетки в «Студии»: из календаря и без слота. */
export function regularReadyItems(
  calendarItems: CabinetCalendarItem[],
  outputs: CabinetOutput[],
  batchId?: string,
): CabinetCalendarItem[] {
  const fromCal = calendarItems.filter((it) => it.kind === "regular" && it.url);
  const seen = new Set(fromCal.map((it) => it.id));
  const fromOut: CabinetCalendarItem[] = outputs
    .filter((o) => (o.kind ?? "regular") === "regular" && o.url && !seen.has(o.id))
    .map((o) => outputAsCalendarItem(o, batchId));
  return [...fromOut, ...fromCal].sort((a, b) => {
    const ta = Date.parse(a.scheduledFor);
    const tb = Date.parse(b.scheduledFor);
    const aOk = Number.isFinite(ta);
    const bOk = Number.isFinite(tb);
    if (aOk !== bOk) return aOk ? 1 : -1;
    return (tb || 0) - (ta || 0);
  });
}

export function outputAsCalendarItem(output: CabinetOutput, batchId?: string): CabinetCalendarItem {
  return {
    id: output.id,
    ...(batchId ? { batchId } : {}),
    hook: output.hook,
    caption: output.caption,
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: output.kind ?? "regular",
    ...(output.style ? { style: output.style } : {}),
    scheduledFor: output.scheduledFor ?? "",
    publishStatus: output.publishStatus,
    url: output.url,
    downloadUrl: output.downloadUrl,
    ...(output.posterUrl ? { posterUrl: output.posterUrl } : {}),
    ...(output.publications ? { publications: output.publications } : {}),
    ...(output.createdAt ? { createdAt: output.createdAt } : {}),
  };
}
