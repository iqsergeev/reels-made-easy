import type {
  HookAngle,
  HookLanguage,
  HookTopic,
  ReviewedTrendPattern,
} from "./offline-backing-hooks";
import { backingHooksFromReviewedPatterns, selectBackingHooks } from "./offline-backing-hooks";

type Sample = {
  views: number | null;
  caption: string | null;
  published_at: string;
  fetched_at: string;
};
const day = 86400000;

// Only compare posts from the same snapshot and age band. No caption leaves this function.
export function winningAngles(rows: Sample[], now: number): HookAngle[] {
  const groups = new Map<string, Sample[]>();
  for (const row of rows) {
    const fetched = Date.parse(row.fetched_at);
    const age = (fetched - Date.parse(row.published_at)) / day;
    if (
      !(age >= 2 && age <= 90 && now >= fetched && now - fetched <= 30 * day) ||
      row.views === null ||
      !Number.isFinite(row.views) ||
      row.views < 0
    )
      continue;
    const key = fetched + "/" + Math.floor(age / 7);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const winners: { angle: HookAngle; lift: number }[] = [];
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    group.sort((a, b) => b.views! - a.views!);
    const median = group[Math.floor(group.length / 2)]!.views!;
    const top = group[0]!;
    if (!median || top.views! < median * 1.5 || top.views === group[1]!.views) continue;
    const first =
      top.caption
        ?.trim()
        .split(/[\n.!]/)[0]
        ?.slice(0, 150)
        .toLowerCase() ?? "";
    const angle = /миф|myth/.test(first)
      ? "myth"
      : /ошиб|упуска|mistake|missed/.test(first)
        ? "missed-step"
        : /проверь|проверить|check/.test(first)
          ? "quick-check"
          : /с чего начать|первый шаг|first step|where to start/.test(first)
            ? "first-step"
            : / или | vs | or /.test(first)
              ? "tradeoff"
              : first.includes("?")
                ? "specific-question"
                : null;
    if (angle) winners.push({ angle, lift: top.views! / median });
  }
  return [...new Set(winners.sort((a, b) => b.lift - a.lift).map((w) => w.angle))];
}

// Editorial review only. Do not seed the live catalog with example signals.
const reviewedTrends: readonly ReviewedTrendPattern[] = [];

export function rankedHooks(
  lang: HookLanguage,
  topic: HookTopic,
  angles: HookAngle[],
  winners: HookAngle[],
  index: number,
  now: number,
  trends = reviewedTrends,
) {
  const fallback = backingHooksFromReviewedPatterns(lang, topic, angles, index, false).map((h) =>
    topic === "general"
      ? h
      : {
          ...h,
          label:
            lang === "en" ? "Editorial option for your topic" : "Редакционный хук по теме аккаунта",
        },
  );
  const account =
    winners.length && topic !== "general" ? winners[index % winners.length] : undefined;
  const selected = selectBackingHooks({
    lang,
    topic,
    now,
    trends,
    ownerId: "editorial",
    market: "GLOBAL",
    clipSeed: "clip-" + index,
  });
  const trend = selected.hooks.find((h) => h.origin === "trend" && h.angle !== account);
  const options = backingHooksFromReviewedPatterns(lang, topic, account ? [account] : [], 0, true);
  const first = account
    ? {
        ...options[0]!,
        label:
          lang === "en" ? "From a top-performing caption" : "Приём из описания популярного ролика",
      }
    : fallback.find((h) => h.angle !== trend?.angle)!;
  const editorial = fallback.filter((h) => h.angle !== first.angle && h.angle !== trend?.angle);
  return [first, trend ?? editorial.shift()!, editorial[0]!];
}
