import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import {
  appReleaseRetryDelay,
  fetchAppRelease,
  INSTALLED_RELEASE,
  isNewDeployedBuild,
  type AppRelease,
  RELEASE_TIMEOUT_MS,
} from "@/lib/app-release";

const DISMISS_KEY = "xreels-app-update-dismissed";
const CHECK_AFTER_PAINT_MS = 1_500;
const canReachNetwork = () => navigator.onLine !== false;

type NoticeState = { version: string | null; dismiss: () => void; clear: () => void };
const NoticeContext = createContext<NoticeState | null>(null);

const copy = {
  ru: { title: "Вышла новая версия xReels", update: "Обновить", close: "Позже" },
  en: { title: "A new xReels version is out", update: "Update", close: "Later" },
};

function readDismissed(): string | null {
  try { return window.sessionStorage.getItem(DISMISS_KEY); } catch { return null; }
}

export function AppUpdateProvider({ children }: { children: ReactNode }) {
  const { lang } = useLang();
  const [serverVersion, setServerVersion] = useState<AppRelease | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    setDismissed(readDismissed());
    let alive = true;
    let failures = 0;
    let timer: number | undefined;
    let request: AbortController | null = null;
    let deadline: number | undefined;
    const canCheck = () => canReachNetwork() && document.visibilityState === "visible";
    const cancel = () => {
      window.clearTimeout(timer);
      window.clearTimeout(deadline);
      request?.abort();
      request = null;
    };
    const check = async () => {
      if (!alive || request || !canCheck()) return;
      window.clearTimeout(timer);
      const current = new AbortController();
      request = current;
      deadline = window.setTimeout(() => current.abort(), RELEASE_TIMEOUT_MS);
      const version = await fetchAppRelease(window.location.origin, current.signal);
      if (!alive || current !== request) return;
      request = null;
      window.clearTimeout(deadline);
      if (!canCheck()) return;
      failures = version === null ? failures + 1 : 0;
      setServerVersion(version);
      timer = window.setTimeout(() => void check(), appReleaseRetryDelay(failures));
    };
    timer = window.setTimeout(() => void check(), CHECK_AFTER_PAINT_MS);
    const onFocus = () => { if (canCheck()) void check(); };
    const resume = () => {
      if (canCheck()) void check();
      else cancel();
    };
    const offline = () => { cancel(); setServerVersion(null); };
    window.addEventListener("online", resume);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      cancel();
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const version = serverVersion && serverVersion.buildId !== dismissed && isNewDeployedBuild(INSTALLED_RELEASE, serverVersion)
    ? serverVersion.buildId : null;
  const dismiss = () => {
    if (!version) return;
    setDismissed(version);
    try { window.sessionStorage.setItem(DISMISS_KEY, version); } catch { /* still dismissed for this page */ }
  };
  return (
    <NoticeContext.Provider value={{ version, dismiss, clear: () => setServerVersion(null) }}>
      <span className="sr-only" role="status">{version ? copy[lang].title : ""}</span>
      {children}
    </NoticeContext.Provider>
  );
}

export function AppUpdateNotice() {
  const notice = useContext(NoticeContext);
  const { lang } = useLang();
  const t = copy[lang];
  const action = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const shown = notice?.version ?? null;

  useEffect(() => () => {
    const pending = action.current;
    action.current = null;
    pending?.abort();
  }, []);
  useEffect(() => { if (!shown) action.current?.abort(); }, [shown]);
  // Пока плашка видна, плавающая мобильная шапка (меню) опускается под неё (styles.css).
  useEffect(() => {
    if (!shown) return;
    const root = document.documentElement;
    root.setAttribute("data-app-update", "1");
    return () => { root.removeAttribute("data-app-update"); };
  }, [shown]);
  if (!notice || !shown) return null;

  const apply = async () => {
    if (action.current || !canReachNetwork()) return;
    const controller = new AbortController();
    action.current = controller;
    setChecking(true);
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, RELEASE_TIMEOUT_MS);
    try {
      // A rollout might have rolled back since the banner was rendered.
      const latest = await fetchAppRelease(window.location.origin, controller.signal);
      if (controller.signal.aborted) {
        if (timedOut && action.current === controller) notice.clear();
        return;
      }
      if (!isNewDeployedBuild(INSTALLED_RELEASE, latest) || !canReachNetwork()) {
        notice.clear();
        return;
      }
      window.location.reload();
    } finally {
      window.clearTimeout(timer);
      if (action.current === controller) {
        action.current = null;
        setChecking(false);
      }
    }
  };

  return (
    <div data-testid="app-update-notice" role="status" className="sticky top-0 z-[60] w-full max-w-full shrink-0 overflow-hidden border-b border-border bg-card text-foreground shadow-sm">
      <div className="mx-auto flex min-h-11 w-full max-w-6xl items-center gap-1 pl-3 pr-1 sm:gap-2 sm:pl-4">
        <p className="min-w-0 flex-1 text-[13px] leading-4 font-medium">{t.title}</p>
        <button
          type="button"
          data-testid="app-update-apply"
          onClick={() => void apply()}
          disabled={checking}
          className="min-h-11 cursor-pointer rounded-full px-3 text-[13px] font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait disabled:opacity-60"
        >{t.update}</button>
        <button
          type="button"
          onClick={notice.dismiss}
          aria-label={t.close}
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        ><X className="size-4" aria-hidden="true" /></button>
      </div>
    </div>
  );
}
