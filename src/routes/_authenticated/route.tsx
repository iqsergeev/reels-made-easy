import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resolveAuthGate } from "@/lib/auth-gate";
import { LangProvider } from "@/lib/i18n";
import { CabinetLangSync } from "@/components/cabinet/LanguageSettings";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // На вход — только если сессии точно нет; сетевой сбой getUser() не выкидывает.
    if ((await resolveAuthGate(supabase)) === "out") throw redirect({ to: "/login" });
  },
  // Язык общий с лендингом (localStorage), плюс сохранённый в аккаунте.
  component: () => (
    <LangProvider>
      <CabinetLangSync />
      <Outlet />
    </LangProvider>
  ),
});
