import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Lead } from "./ChoiceChip";
import { AccountSettings } from "./AccountSettings";
import { ChangelogPage, VersionRow } from "./ChangelogPage";
import { LanguageSettings } from "./LanguageSettings";
import { useT } from "@/lib/cabinet-i18n";
import { settingsAnchor } from "@/lib/profile-sections";
import { ThemePicker } from "./ThemePicker";
import { OkiAutoplayToggle, useOkiVoiceAvailable } from "./OkiVoiceControls";
import { OkiVoicePicker } from "./OkiVoicePicker";
import { OkiActSettings } from "./OkiActSettings";

/**
 * «Настройки аккаунта»: язык, почта для входа, пароль и документы.
 * Открываются из меню аккаунта (кружок в шапке, есть и на телефоне), ссылкой внизу
 * вкладки «Профиль» и ссылками из писем (?settings=email|password).
 * Строка версии внизу открывает «Историю обновлений».
 */
export function CabinetSettings({
  passwordReset = false,
  verifyToken = null,
  openChangelog = false,
  onBack,
}: {
  passwordReset?: boolean;
  /** Токен из письма «Подтвердить почту». */
  verifyToken?: string | null;
  /** Сразу открыть «Историю обновлений» (пункт версии в меню аккаунта). */
  openChangelog?: boolean;
  /** Назад во вкладку «Профиль». */
  onBack?: (() => void) | undefined;
}) {
  const t = useT();
  const voiceOn = useOkiVoiceAvailable();
  const [showChangelog, setShowChangelog] = useState(openChangelog);
  useEffect(() => {
    setShowChangelog(openChangelog);
  }, [openChangelog]);

  if (showChangelog) {
    return <ChangelogPage onBack={() => setShowChangelog(false)} />;
  }

  return (
    <>
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t.settings.back}
        </button>
      )}
      <h1 className="text-[32px] leading-tight">{t.settings.title}</h1>
      <Lead>{t.settings.lead}</Lead>

      <section id="settings-theme" className="scroll-mt-20" aria-label={t.onboardingShell.theme}>
        <h2 className="mt-7 text-[17px]">{t.onboardingShell.theme}</h2>
        <div className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5">
          <ThemePicker className="max-w-[420px]" />
          <p className="mt-3 text-sm text-muted-foreground">{t.settings.themeNote}</p>
        </div>
      </section>
      {voiceOn && (
        <section id="settings-oki-voice" className="scroll-mt-20" aria-label={t.okiVoice.voiceTitle} data-testid="settings-oki-voice">
          <h2 className="mt-7 text-[17px]">{t.okiVoice.voiceTitle}</h2>
          <div className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5">
            <OkiAutoplayToggle className="mb-4" />
            <OkiVoicePicker />
          </div>
        </section>
      )}
      <div id={settingsAnchor("language")} className="scroll-mt-20">
        <LanguageSettings />
      </div>
      <OkiActSettings />
      <AccountSettings passwordReset={passwordReset} verifyToken={verifyToken} />
      <VersionRow onOpen={() => setShowChangelog(true)} />
    </>
  );
}
