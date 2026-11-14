import { Lead } from "./ChoiceChip";
import { AccountSettings } from "./AccountSettings";
import { LanguageSettings } from "./LanguageSettings";
import { useT } from "@/lib/cabinet-i18n";

/** «Настройки» — язык и аккаунт: почта, пароль, документы. Ниша живёт во вкладке «Студия». */
export function CabinetSettings({ passwordReset = false }: { passwordReset?: boolean }) {
  const t = useT();
  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.settings.title}</h1>
      <Lead>{t.settings.lead}</Lead>

      <LanguageSettings />
      <AccountSettings passwordReset={passwordReset} />
    </>
  );
}
