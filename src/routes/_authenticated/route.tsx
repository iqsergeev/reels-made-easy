import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { LangProvider } from "@/lib/i18n";
import { CabinetLangSync } from "@/components/cabinet/LanguageSettings";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login" });
  },
  // Язык общий с лендингом (localStorage), плюс сохранённый в аккаунте.
  component: () => (
    <LangProvider>
      <CabinetLangSync />
      <Outlet />
    </LangProvider>
  ),
});
