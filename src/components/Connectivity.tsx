import { useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { loadUserFeatures } from "@/lib/user-features";
import {
  MAINTENANCE_OFF,
  MAINTENANCE_POLL_MS,
  OFFLINE_BANNER_TEXT,
  SW_URL,
  parseMaintenanceStatus,
  shouldRegisterServiceWorker,
  shouldShowMaintenance,
  type MaintenanceStatus,
} from "@/lib/maintenance";
import { MaintenanceScreen } from "@/components/MaintenanceScreen";
import { AppUpdateNotice, AppUpdateProvider } from "@/components/AppUpdateNotice";
import { WifiOff } from "lucide-react";

/** null - не удалось узнать (сеть, сбой): оставляем прошлый известный статус. */
async function fetchMaintenance(): Promise<MaintenanceStatus | null> {
  try {
    const res = await fetch("/api/public/maintenance", {
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    return parseMaintenanceStatus(await res.json());
  } catch {
    return null;
  }
}

/** null - ещё не знаем, админ ли посетитель (есть сохранённая сессия, проверка идёт). */
function useIsAdmin(): boolean | null {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const userId = data.session?.user?.id;
        if (!userId) {
          if (alive) setIsAdmin(false);
          return;
        }
        const features = await loadUserFeatures(supabase, userId);
        if (alive) setIsAdmin(features.admin);
      } catch {
        if (alive) setIsAdmin(false);
      }
    };
    void check();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void check();
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return isAdmin;
}

function useMaintenanceStatus(): MaintenanceStatus {
  const [status, setStatus] = useState<MaintenanceStatus>(MAINTENANCE_OFF);
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const next = await fetchMaintenance();
      if (alive && next) setStatus(next);
    };
    void refresh();
    const id = window.setInterval(() => void refresh(), MAINTENANCE_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return status;
}

function useOffline(): boolean {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(navigator.onLine === false);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline;
}

function useServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (
      !shouldRegisterServiceWorker({
        prod: import.meta.env.PROD,
        hostname: window.location.hostname,
      })
    ) {
      return;
    }
    const register = () => {
      navigator.serviceWorker.register(SW_URL, { scope: "/" }).catch(() => {
        // Не зарегистрировался - сайт работает как раньше, просто без офлайн-заглушки.
      });
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
    return undefined;
  }, []);
}

/**
 * Плашка «Нет соединения» внизу по центру: шапка с логотипом сверху остаётся свободной.
 * В кабинете на телефоне приподнята над полем ввода «Чата» и нижними кнопками.
 */
export function OfflineBanner({ inCabinet }: { inCabinet: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
      className={
        "pointer-events-none fixed inset-x-0 z-[85] flex justify-center px-3 " +
        (inCabinet
          ? "bottom-[calc(6.5rem+env(safe-area-inset-bottom))] lg:bottom-6"
          : "bottom-[calc(1rem+env(safe-area-inset-bottom))]")
      }
    >
      <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-foreground px-4 py-2 text-sm font-semibold text-background shadow-lg">
        <WifiOff className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{OFFLINE_BANNER_TEXT}</span>
      </div>
    </div>
  );
}

/** Режим обслуживания + плашка «Нет соединения» + регистрация service worker (1.327). */
export function ConnectivityGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const status = useMaintenanceStatus();
  const isAdmin = useIsAdmin();
  const offline = useOffline();
  useServiceWorker();

  const showMaintenance =
    isAdmin !== null && shouldShowMaintenance({ enabled: status.enabled, isAdmin, pathname });

  if (showMaintenance) return <MaintenanceScreen message={status.message} />;

  const inCabinet = pathname === "/cabinet" || pathname.startsWith("/cabinet/");
  return (
    <AppUpdateProvider>
      {!inCabinet && pathname !== "/" && <AppUpdateNotice />}
      {children}
      {offline && <OfflineBanner inCabinet={inCabinet} />}
    </AppUpdateProvider>
  );
}
