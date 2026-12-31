import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useVisualViewportVars } from "@/lib/visual-viewport";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { ERROR_COPY } from "@/lib/auth-copy";
import { LangProvider, useLang } from "@/lib/i18n";
import { resolveRequestLang } from "@/lib/resolve-lang";
import { DEFAULT_THEME, THEME_INIT_SCRIPT, useSiteTheme } from "@/lib/theme";
import { captureRefFromLocation } from "@/lib/referral-capture";
import { captureFirstTouch } from "@/lib/funnel-attribution";
import { BOOT_LOADER_CSS, bootLoaderShellScript, releaseBoot } from "@/lib/boot-loader";
import { FAVICON_LINKS } from "@/lib/favicon";
import { HOME_OG_IMAGE, needsShellNoIndex } from "@/lib/page-meta";
import { resolveRequestPathname } from "@/lib/request-path";
import { fixedLangForPath } from "@/lib/guides-lang";
import { BootGate, BootLoaderShell } from "@/components/cabinet/BootLoader";
import { ConnectivityGate } from "@/components/Connectivity";
import { installChunkReload, reloadOnceOnChunkError } from "@/lib/chunk-reload";

function NotFoundComponent() {
  const t = ERROR_COPY[useLang().lang];
  useEffect(() => releaseBoot(), []);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t.notFoundTitle}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t.notFoundText}</p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.home}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const t = ERROR_COPY[useLang().lang];
  useEffect(() => {
    // Старая вкладка после выкатки: чанка уже нет - перезагружаем один раз, экран ошибки не показываем (1.486).
    if (reloadOnceOnChunkError(error)) return;
    releaseBoot();
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{t.errorTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.errorText}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t.retry}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t.home}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: () => ({ ...resolveRequestLang(), pathname: resolveRequestPathname() }),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        // Без масштабирования: iOS не увеличивает страницу при фокусе на поле и двойном тапе.
        content:
          "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content",
      },
      { title: "xReels" },
      { name: "application-name", content: "xReels" },
      { name: "yandex-verification", content: "fbbed4f3df7af6c9" },
      { name: "apple-mobile-web-app-title", content: "xReels" },
      { property: "og:site_name", content: "xReels" },
      { property: "og:image", content: HOME_OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/png" },
      { name: "twitter:image", content: HOME_OG_IMAGE },
      ...(needsShellNoIndex(loaderData?.pathname ?? "/")
        ? [{ name: "robots", content: "noindex, nofollow" }]
        : []),
    ],
    links: [
      // Шрифт Inter - свой, с нашего сервера; кириллица и латиница подгружаются заранее, чтобы текст не менял вид после первой отрисовки.
      { rel: "preload", href: "/fonts/inter-cyrillic.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "preload", href: "/fonts/inter-latin.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: appCss,
      },
      ...FAVICON_LINKS,
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const { lang, source, pathname } = Route.useLoaderData();
  // Статьи и FAQ написаны на одном языке, заданном адресом: <html lang> берём из адреса.
  const htmlLang = fixedLangForPath(pathname ?? "/") ?? lang;
  return (
    // Тема как в системе или выбранная вручную: скрипт в <head> ставит её до отрисовки.
    <html lang={htmlLang} data-theme={DEFAULT_THEME} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <style dangerouslySetInnerHTML={{ __html: BOOT_LOADER_CSS }} />
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {/* Разметка стабильна, скрипт только печатает текст: так нет ошибки гидратации. */}
        <BootLoaderShell lang={lang} />
        <script dangerouslySetInnerHTML={{ __html: bootLoaderShellScript(lang) }} />
        <LangProvider initialLang={lang} initialSource={source}>
          {children}
        </LangProvider>
        <Scripts />
      </body>
    </html>
  );
}

/** Держит data-theme на <html> в актуальном состоянии: смена системной темы и выбор в настройках. */
function ThemeSync() {
  useSiteTheme();
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Реферальная ссылка (?ref=…): запоминаем код до регистрации, на вид страницы не влияет.
  useEffect(() => {
    captureRefFromLocation();
    // XR-GROWTH-013: источник первого визита (first-touch), на вид страницы не влияет.
    captureFirstTouch();
    installChunkReload();
  }, []);
  // Клавиатура на телефоне: поле ввода стоит над ней, а не посреди экрана.
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  useVisualViewportVars(pathname);
  const { lang } = useLang();
  useEffect(() => {
    document.documentElement.lang = fixedLangForPath(pathname) ?? lang;
  }, [lang, pathname]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <ThemeSync />
      {/* Режим обслуживания (экран вместо сайта) и плашка «Нет соединения» (1.327). */}
      <ConnectivityGate>
        <Outlet />
      </ConnectivityGate>
      {/* Заставка кабинета до полной загрузки: поверх всего, снимает её сам кабинет. */}
      <BootGate />
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
