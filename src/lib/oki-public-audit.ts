/**
 * Быстрый разбор Instagram по открытым данным: без подключения аккаунта.
 * Подключение - необязательный второй шаг для глубокой аналитики.
 */

import type { OnbLinkReport } from "./onboarding-chat";
import type { OkiReplyLang } from "./oki-reply-lang";

export type PublicAuditAnswer = {
  kind: "text";
  text: string;
  cta: "connect_account";
};

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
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
    const lines =
      lang === "en"
        ? [
            `Quick public breakdown of @${handle}, without connecting the account.`,
            row.title ? `Public page: ${clip(row.title, 140)}.` : "",
            summary?.topic ? `Topic: ${clip(summary.topic, 180)}.` : "",
            summary?.audience ? `Audience: ${clip(summary.audience, 160)}.` : "",
            summary?.tone ? `Tone: ${clip(summary.tone, 120)}.` : "",
            ...(summary?.points ?? []).slice(0, 4).map((p) => `- ${clip(p.text, 180)}`),
            connectNote(lang),
          ]
        : [
            `Быстрый разбор @${handle} по открытым данным, без подключения аккаунта.`,
            row.title ? `Открытая страница: ${clip(row.title, 140)}.` : "",
            summary?.topic ? `Тема: ${clip(summary.topic, 180)}.` : "",
            summary?.audience ? `Аудитория: ${clip(summary.audience, 160)}.` : "",
            summary?.tone ? `Тон: ${clip(summary.tone, 120)}.` : "",
            ...(summary?.points ?? []).slice(0, 4).map((p) => `- ${clip(p.text, 180)}`),
            connectNote(lang),
          ];
    return { kind: "text", cta: "connect_account", text: lines.filter(Boolean).join("\n") };
  }

  const text =
    lang === "en"
      ? `I could not read the public page of @${handle} right now. This happens when the profile is private or the network does not return public data. Paste the bio, topic and who the account is for, or answer two short questions: what do you offer, and who is it for? Connecting the account is optional.\n${connectNote(lang)}`
      : `Открытую страницу @${handle} сейчас прочитать не вышло. Так бывает, если профиль закрыт или сеть не отдала публичные данные. Пришли текст шапки, тему и для кого аккаунт или коротко ответь на два вопроса: что предлагаешь и для кого? Подключать аккаунт не обязательно.\n${connectNote(lang)}`;
  return { kind: "text", cta: "connect_account", text };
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
