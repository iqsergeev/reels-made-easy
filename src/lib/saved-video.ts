/**
 * Сохранение готового ролика на устройство и общие правила для ссылок на видео.
 * Чистая логика без React: тестируется отдельно.
 */

/** Ключ файла без подписи: адрес до «?» и «#». Подпись меняется при каждом обновлении списка, файл - нет. */
export function mediaPathKey(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/**
 * Читаемое имя файла: reel-<начало хука латиницей>.mp4.
 * Латиница и дефисы - так имя одинаково целым доходит до Content-Disposition в любом браузере.
 */
export function readableReelName(hook: string | null | undefined, fallback = "reel"): string {
  const slug = (hook ?? "")
    .toLowerCase()
    .split("")
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  const base = slug ? `reel-${slug}` : fallback;
  return `${base}.mp4`;
}

/** Подписанная ссылка хранилища с именем файла: сервер отдаёт её с Content-Disposition: attachment. */
export function withDownloadName(url: string, name: string): string {
  try {
    const u = new URL(url, "https://placeholder.invalid");
    u.searchParams.set("download", name);
    return /^https?:\/\//i.test(url) ? u.toString() : `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return url;
  }
}

type Nav = {
  userAgent?: string;
  maxTouchPoints?: number;
  platform?: string;
  standalone?: boolean;
  canShare?: (data?: { files?: File[] }) => boolean;
  share?: (data: { files?: File[]; title?: string }) => Promise<void>;
};

export function isIosDevice(nav: Nav): boolean {
  const ua = nav.userAgent ?? "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS притворяется Mac, но у него есть сенсорный экран.
  return /Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}

/** Встроенные браузеры мессенджеров и соцсетей: файл по ссылке с attachment там обычно не скачивается. */
export function isInAppBrowser(nav: Nav): boolean {
  return /FBAN|FBAV|Instagram|Telegram|Line\/|MicroMessenger|Snapchat|TikTok|; wv\)/i.test(nav.userAgent ?? "");
}

/**
 * Можно ли скачать «в лоб» (ссылка с атрибутом download): все обычные браузеры.
 * Нельзя: нет поддержки атрибута, встроенный браузер, iPhone в режиме «на экран Домой» (standalone).
 */
export function canDirectDownload(nav: Nav, hasDownloadAttr = true): boolean {
  if (!hasDownloadAttr) return false;
  if (isInAppBrowser(nav)) return false;
  if (isIosDevice(nav) && nav.standalone) return false;
  return true;
}

export type SaveVideoResult = "direct" | "shared" | "cancelled" | "opened" | "failed";

function clickAnchor(href: string, name: string, doc: Document) {
  const a = doc.createElement("a");
  a.href = href;
  a.download = name;
  a.rel = "noopener";
  a.style.display = "none";
  doc.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * «Сохранить» на готовом ролике. По нажатию сразу, без промежуточных окон приложения:
 * - обычный браузер (компьютер, Android, Safari на iPhone): ссылка с attachment и читаемым именем, браузер сам качает;
 * - нельзя скачать «в лоб» (встроенный браузер, нет download): системное «Поделиться» с файлом
 *   (на iPhone там «Сохранить видео»); не вышло - обычная ссылка.
 * Ссылку не логируем.
 */
export async function saveVideoFile(
  p: { url: string; name: string },
  env: { nav?: Nav; doc?: Document; fetchFn?: typeof fetch } = {},
): Promise<SaveVideoResult> {
  const nav: Nav = env.nav ?? (typeof navigator !== "undefined" ? (navigator as unknown as Nav) : {});
  const doc = env.doc ?? document;
  const href = withDownloadName(p.url, p.name);
  const hasAttr = "download" in doc.createElement("a");
  if (canDirectDownload(nav, hasAttr)) {
    clickAnchor(href, p.name, doc);
    return "direct";
  }
  if (typeof nav.share === "function") {
    try {
      const res = await (env.fetchFn ?? fetch)(p.url);
      if (!res.ok) throw new Error("fetch");
      const blob = await res.blob();
      const file = new File([blob], p.name, { type: "video/mp4" });
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file] });
        return "shared";
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return "cancelled";
    }
  }
  // На iOS standalone PWA переход по attachment-ссылке заменяет интерфейс белым экраном без кнопки «Назад».
  const isStandaloneIos =
    isIosDevice(nav) &&
    (nav.standalone === true ||
      (typeof window !== "undefined" && Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches)));
  if (isStandaloneIos) return "failed";
  clickAnchor(href, p.name, doc);
  return "opened";
}
