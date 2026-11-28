import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { canDirectDownload, saveVideoFile, withDownloadName } from "@/lib/saved-video";

/**
 * «Сохранить» на готовом ролике: обычная ссылка с атрибутом download и подписанным адресом
 * (Content-Disposition: attachment, читаемое имя .mp4) - браузер начинает скачивать сразу по нажатию.
 * Если так скачать нельзя (встроенный браузер мессенджера, нет атрибута download, iPhone «с экрана Домой»),
 * открываем системное «Поделиться» с файлом, а если и оно не вышло - обычная ссылка.
 * Ссылку нигде не логируем.
 */
export function SaveVideoLink({
  url,
  name,
  onClick,
  children,
  ...rest
}: { url: string; name: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "download">) {
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    const hasAttr = "download" in document.createElement("a");
    if (canDirectDownload(navigator as never, hasAttr)) return;
    event.preventDefault();
    void saveVideoFile({ url, name });
  };
  return (
    <a {...rest} href={withDownloadName(url, name)} download={name} rel="noopener" onClick={handle} data-save-video="">
      {children}
    </a>
  );
}
