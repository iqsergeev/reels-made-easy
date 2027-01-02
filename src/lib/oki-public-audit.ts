/**
 * Быстрый разбор Instagram по открытым данным: без подключения аккаунта.
 * Подключение - необязательный второй шаг для глубокой аналитики.
 */

import type { OnbLinkReport } from "./onboarding-chat";
import type { OkiReplyLang } from "./oki-reply-lang";
import { stripAnalysisLabels } from "./oki-analysis-display";

export type PublicAuditAnswer = {
  kind: "text";
  text: string;
  cta: "connect_account";
  observations?: string[];
};

function clip(text: string, max: number): string {
  const t = stripAnalysisLabels(text).replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "...";
}

function connectNote(lang: OkiReplyLang): string {
  return lang === "en"
    ? "Connecting the account is optional: it is only needed for deeper analytics such as reel stats. Access is used to read the account, and nothing is published without your permission. You can connect later on [Connect account](cabinet:socials)."
    : "Подключать аккаунт не обязательно: это нужно только для глубокой аналитики, например цифр рилсов. Доступ нужен, чтобы читать аккаунт, и без твоего разрешения ничего не публикуется. Подключить можно позже на экране [Подключить аккаунт](cabinet:socials).";
}

export function formatPublicInstagramAudit(
  handle: string,
  lang: OkiReplyLang,
  report: OnbLinkReport | null,
): PublicAuditAnswer {
  const row = report?.results[0];
  const summary = report?.summary ?? null;
  const publicText = row?.ok
    ? [row.title, summary?.topic, summary?.audience].filter(Boolean).join(" ")
    : "";

  if (row?.ok && (publicText || summary?.points.length)) {
    const observations = publicAuditObservations(handle, lang, report);
    const ask =
      lang === "en"
        ? "Which of these feels closer?"
        : "Что из этого ближе?";
    const lines =
      lang === "en"
        ? [
            `Looked at @${handle} from public data, without connecting the account.`,
            ...observations.map((item) => `- ${item}`),
            observations.length ? ask : "",
            connectNote(lang),
          ]
        : [
            `Глянул @${handle} по открытым данным, без подключения аккаунта.`,
            ...observations.map((item) => `- ${item}`),
            observations.length ? ask : "",
            connectNote(lang),
          ];
    return { kind: "text", cta: "connect_account", text: lines.filter(Boolean).join("\n"), observations };
  }

  const text =
    lang === "en"
      ? `I could not read the public page of @${handle} right now. This happens when the profile is private or the network does not return public data. Paste the bio, topic and who the account is for, or answer two short questions: what do you offer, and who is it for? Connecting the account is optional.\n${connectNote(lang)}`
      : `Открытую страницу @${handle} сейчас прочитать не вышло. Так бывает, если профиль закрыт или сеть не отдала публичные данные. Пришли текст шапки, тему и для кого аккаунт или коротко ответь на два вопроса: что предлагаешь и для кого? Подключать аккаунт не обязательно.\n${connectNote(lang)}`;
  return { kind: "text", cta: "connect_account", text };
}

/** Два-три коротких наблюдения только из того, что реально прочитали. */
export function publicAuditObservations(
  handle: string,
  lang: OkiReplyLang,
  report: OnbLinkReport | null,
): string[] {
  const row = report?.results[0];
  const summary = report?.summary ?? null;
  if (!row?.ok) return [];
  const out: string[] = [];
  if (summary?.topic) {
    out.push(lang === "en" ? `The page is about ${clip(summary.topic, 120)}.` : `На странице тема: ${clip(summary.topic, 120)}.`);
  }
  if (summary?.audience) {
    out.push(lang === "en" ? `It speaks to ${clip(summary.audience, 110)}.` : `Говоришь с аудиторией: ${clip(summary.audience, 110)}.`);
  }
  if (summary?.tone) {
    out.push(lang === "en" ? `The tone reads as ${clip(summary.tone, 90)}.` : `Тон звучит так: ${clip(summary.tone, 90)}.`);
  }
  for (const point of summary?.points ?? []) {
    if (out.length >= 3) break;
    if (point.text.trim()) out.push(clip(point.text, 140));
  }
  if (!out.length && row.title) {
    out.push(lang === "en" ? `The public page is ${clip(row.title, 120)}.` : `Открытая страница: ${clip(row.title, 120)}.`);
  }
  return out.slice(0, 3);
}

/** Короткий текст для «Моей памяти»: только то, что реально прочитали с открытой страницы. */
export function publicAuditMemoryText(
  handle: string,
  lang: OkiReplyLang,
  report: OnbLinkReport | null,
): string {
  const answer = formatPublicInstagramAudit(handle, lang, report);
  const row = report?.results[0];
  if (!row?.ok) return "";
  return answer.text
    .split("\n")
    .filter((line) => !/Подключать аккаунт не обязательно|Connecting the account is optional/i.test(line))
    .join("\n")
    .trim();
}
