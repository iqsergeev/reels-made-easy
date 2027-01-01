import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { BootHold } from "@/components/cabinet/BootLoader";
import { ScenarioAdminPanel } from "@/components/cabinet/ScenarioAdminPanel";
import { AgentDashboard } from "@/components/cabinet/AgentDashboard";
import { FeedbackAdmin } from "@/components/cabinet/FeedbackAdmin";
import { HookLibraryAdmin } from "@/components/cabinet/HookLibraryAdmin";
import { MaintenanceAdminCard } from "@/components/cabinet/MaintenanceAdminCard";
import { OwnerTestBar } from "@/components/cabinet/OwnerTestBar";
import { ViewAsUserBanner } from "@/components/cabinet/ViewAsUserBanner";
import { Wordmark } from "@/components/Wordmark";
import { supabase } from "@/integrations/supabase/client";
import {
  VIEW_AS_USER_KEY,
  loadUserFeatures,
  parseViewAs,
  type ViewAsMode,
} from "@/lib/user-features";
import { currentPlan, type Plan } from "@/lib/plan";
import { clearUserChatClientState } from "@/lib/owner-test";
import { setJarvisBroadcaster } from "@/lib/jarvis-signal";
import { ADMIN_TABS, parseAdminTab, type AdminTab } from "@/lib/admin-panel";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { getOkiVoiceStatus } from "@/lib/oki-voice.functions";

export const Route = createFileRoute("/_authenticated/admin")({
  ssr: false,
  pendingComponent: BootHold,
  validateSearch: (raw: Record<string, unknown>) => ({ tab: parseAdminTab(raw['tab']) }),
  head: () => ({
    meta: [
      { title: "xReels - админ-панель" },
      { property: "og:title", content: "xReels - админ-панель" },
    ],
  }),
  component: AdminPage,
});

const TAB_LABEL: Record<AdminTab, string> = {
  scenario: "Сценарные ролики",
  agents: "Работа агентов",
  hooks: "Хуки OKI",
  feedback: "Обратная связь",
  tools: "Тесты",
};

function AdminPage() {
  const t = useT();
  const { tab } = Route.useSearch();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan>("demo");
  const [viewAs, setViewAsState] = useState<ViewAsMode>("off");

  useEffect(() => {
    try {
      setViewAsState(parseViewAs(window.localStorage.getItem(VIEW_AS_USER_KEY)));
    } catch {
      // localStorage недоступен - режим просто выключен.
    }
  }, []);

  const setViewAs = useCallback((mode: ViewAsMode) => {
    setViewAsState(mode);
    try {
      if (mode === "off") window.localStorage.removeItem(VIEW_AS_USER_KEY);
      else window.localStorage.setItem(VIEW_AS_USER_KEY, mode);
    } catch {
      // Не сохранили - режим живёт до перезагрузки.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (!user) {
        window.location.replace("/login");
        return;
      }
      const features = await loadUserFeatures(supabase, user.id);
      if (!features.admin) {
        window.location.replace("/cabinet");
        return;
      }
      const nextPlan = await currentPlan().catch(() => "demo" as const);
      if (!alive) return;
      setUserId(user.id);
      setPlan(nextPlan);
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setJarvisBroadcaster(ready && tab === "agents" ? userId : null);
    return () => setJarvisBroadcaster(null);
  }, [ready, tab, userId]);

  if (!ready) return <BootHold />;

  return (
    <div
      data-testid="admin-panel"
      className="flex min-h-[100dvh] min-w-0 flex-col overflow-x-hidden bg-background text-foreground"
    >
      <header className="min-w-0 border-b border-border px-4 py-3 sm:px-6">
        <div className="mx-auto flex min-w-0 max-w-[1100px] flex-wrap items-center gap-x-4 gap-y-2">
          <Wordmark className="text-lg" />
          <h1 className="text-lg font-semibold">Админ-панель</h1>
          <Link
            to="/cabinet"
            className="text-sm font-semibold text-brand underline underline-offset-2 sm:ml-auto"
          >
            В кабинет
          </Link>
        </div>
      </header>

      {viewAs !== "off" && <ViewAsUserBanner mode={viewAs} onMode={setViewAs} />}

      <div className="mx-auto w-full min-w-0 max-w-[1100px] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
        <nav className="flex min-w-0 flex-wrap gap-2" aria-label="Разделы админ-панели">
          {ADMIN_TABS.map((id) => (
            <Link
              key={id}
              to="/admin"
              search={{ tab: id }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm font-semibold",
                tab === id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card",
              )}
              aria-current={tab === id ? "page" : undefined}
            >
              {TAB_LABEL[id]}
            </Link>
          ))}
        </nav>

        <div className="mt-6 min-w-0">
          {tab === "scenario" && <ScenarioAdminPanel />}
          {tab === "agents" && <AgentDashboard />}
          {tab === "hooks" && <HookLibraryAdmin />}
          {tab === "feedback" && <FeedbackAdmin />}
          {tab === "tools" && (
            <section className="min-w-0 space-y-4" data-testid="admin-tools">
              <p className="text-sm text-muted-foreground">
                Сброс кабинета, тестовая подписка и просмотр как обычный пользователь. В самом
                кабинете этих кнопок больше нет.
              </p>
              <OwnerTestBar
                plan={plan}
                onReset={() => {
                  clearUserChatClientState(userId);
                  window.location.href = "/cabinet";
                }}
                onSubscription={() => {
                  void currentPlan().then(setPlan);
                }}
                onViewAsUser={() => {
                  setViewAs("user");
                  window.location.href = "/cabinet";
                }}
              />
              <MaintenanceAdminCard />
              <OkiVoiceAdminStatus />
              <div>
                <h2 className="text-sm font-semibold">Подсказки по статистике</h2>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  <li>{t.stats.adminAnalytics}</li>
                  <li>{t.stats.adminInbox}</li>
                </ul>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}


function OkiVoiceAdminStatus() {
  const [label, setLabel] = useState("Голос OKI: проверяю…");
  useEffect(() => {
    void getOkiVoiceStatus()
      .then((r) => setLabel(r?.available ? "Голос OKI: подключён" : "Голос OKI: не подключён"))
      .catch(() => setLabel("Голос OKI: не подключён"));
  }, []);
  return (
    <p className="text-sm text-muted-foreground" data-testid="admin-oki-voice">
      {label}
    </p>
  );
}
