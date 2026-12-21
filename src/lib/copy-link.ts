/**
 * Копирование ссылки в буфер: Clipboard API, а если его нет или он отказал (WebView, http) -
 * запасной путь через скрытое поле и execCommand("copy"). Чистая логика без React.
 */
export function absoluteUrl(url: string, origin?: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = origin ?? (typeof location !== "undefined" ? location.origin : "https://xreels.one");
  try {
    return new URL(url, base).toString();
  } catch {
    return url;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // переходим к запасному способу
  }
  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
