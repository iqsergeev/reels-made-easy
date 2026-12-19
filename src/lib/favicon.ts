/** Query, чтобы браузеры и iOS забыли старые иконки («Хитрые Reels.») и взяли логотип «xReels.» (сброс кэша v=339, полная надпись xReels.). */
export const FAVICON_VERSION = "339";

const v = FAVICON_VERSION;

/** Ссылки на иконки вкладки, ярлык и манифест. Подключаются в корневом head. */
export const FAVICON_LINKS = [
  { rel: "icon", href: `/favicon.ico?v=${v}`, sizes: "48x48" },
  { rel: "icon", href: `/favicon.svg?v=${v}`, type: "image/svg+xml" },
  { rel: "icon", href: `/favicon-32.png?v=${v}`, type: "image/png", sizes: "32x32" },
  { rel: "apple-touch-icon", href: `/apple-touch-icon.png?v=${v}`, sizes: "180x180" },
  { rel: "manifest", href: `/site.webmanifest?v=${v}` },
] as const;
