import type { ConnectPlatform } from "./instagram-connect";

export type SocialConnectSetupRequest = {
  platform: ConnectPlatform;
  from: "onboard" | "profile" | "calendar" | "studio" | "modules" | "chat";
  loginMethod?: "instagram" | "facebook";
  another?: boolean;
};

export const SOCIAL_CONNECT_SETUP_EVENT = "xreels:social-connect-setup";

export const SOCIAL_CONNECT_SETUP_RU =
  "Для автоматической публикации нужен ключ автопостинга. Добавь его, и xReels откроет вход в соцсеть. Пока можно скачать ролик и опубликовать его самому или написать в поддержку.";
export const SOCIAL_CONNECT_SETUP_EN =
  "Automatic publishing needs an autoposting key. Add it and xReels will open the social network login. You can also download the video and publish it yourself or contact support.";

export function requestSocialConnectSetup(request: SocialConnectSetupRequest): boolean {
  if (typeof window === "undefined") return false;
  const event = new CustomEvent<SocialConnectSetupRequest>(SOCIAL_CONNECT_SETUP_EVENT, {
    detail: request,
    cancelable: true,
  });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
