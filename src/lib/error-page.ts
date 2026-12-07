import offlineHtml from "../../public/offline.html?raw";

/** Ответ при падении сервера: фирменная заглушка public/offline.html (1.327). */
export function renderErrorPage(): string {
  return offlineHtml;
}
