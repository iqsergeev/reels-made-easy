import type { OnbLinkReport } from "./onboarding-chat";
import type { OkiReplyLang } from "./oki-reply-lang";

const PUBLIC_AUDIT_TIMEOUT_MS = 10_000;

/** Открытый разбор Instagram с потолком ожидания: чат не должен зависнуть. */
export async function runPublicInstagramAudit(
  handle: string,
  lang: OkiReplyLang,
  timeoutMs = PUBLIC_AUDIT_TIMEOUT_MS,
): Promise<OnbLinkReport | null> {
  const work = (async () => {
    const { analyzeLinks } = await import("./onboarding-chat.server");
    return analyzeLinks(
      [{ kind: "instagram", handle, url: `https://www.instagram.com/${handle}/` }],
      lang,
    );
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
