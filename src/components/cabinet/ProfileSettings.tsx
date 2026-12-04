import { useState } from "react";
import { MessagesSquare, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";
import { NicheCard } from "./NicheCard";
import { SocialNetworksCard } from "./SocialNetworksCard";
import { AutopilotPanel, type AutopilotPanelState } from "./AutopilotPanel";
import { KeywordBotsEntryCard } from "./keyword-bots/KeywordBotsEntryCard";
import { KeywordBotsScreen } from "./keyword-bots/KeywordBotsScreen";
import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";
import type { Brief } from "@/lib/cabinet-content";
import type { MultiAccountsUi, SocialAccountState, SocialAddonState } from "@/lib/social-networks";

export type ProfileSettingsProps = {
  brief: Brief;
  onBriefChange: (patch: Partial<Brief>) => void;
  onBriefSave: () => void;
  /** Instagram через Zernio: @username или пусто. */
  username: string;
  /** TikTok: только отображение @username, без подключения и автопубликации. */
  tiktokUsername?: string;
  autopostActive: boolean;
  igBusy?: boolean;
  igError?: "connect" | "disconnect" | null;
  /** Точный текст ошибки Instagram (уже подключён, лимит…). */
  igErrorText?: string | null;
  /** TikTok и страница Facebook: состояние ряда целиком (имя, «Отключить», ошибки). */
  tiktok?: SocialAccountState;
  facebook?: SocialAccountState;
  onConnect: () => void;
  onDisconnect: () => void;
  /** Музыка из каталога Instagram (проба каталога Zernio). null - неизвестно или не подключён. */
  igMusicAccess?: "available" | "needs_facebook" | null;
  /** «Переподключить через Facebook» - нужно для музыки из каталога Instagram. */
  onReconnectFacebook?: () => void;
  /** Доплата за аккаунт автопубликации включена: подсказка о цене под «Соцсетями». */
  addonsEnforced?: boolean;
  /** Несколько аккаунтов Instagram и TikTok (0046). */
  multi?: MultiAccountsUi;
  /** Доплата за Instagram: статус и «Оплатить автопубликацию». */
  igAddon?: SocialAddonState | undefined;
  /** «Выбрать тариф» в «Соцсетях», пока подписки нет и подключать сети нельзя. */
  onOpenPlan?: () => void;
  /** «Пройти онбординг заново»: открывает онбординг-чат поверх кабинета. */
  onRerunOnboarding?: (() => void) | undefined;
  /** «Уточнить»: открыть шаг уточнения пройденного чата. */
  onRefineOnboarding?: (() => void) | undefined;
  /** Карточка автопилота, режима Reels и музыки - в самом верху «Профиля». */
  /** "socials" - отдельный экран «Соцсети» (только подключение сетей), "profile" - всё остальное. */
  part?: "profile" | "socials";
  autopilot?:
    | (AutopilotPanelState & { onToggle: (enabled: boolean) => void; onUploadMore?: () => void })
    | undefined;
};

/**
 * Вкладка «Профиль»: сначала автопилот (режим Reels и музыка), затем ниша, соцсети и реферальная ссылка. Тариф и оплата - экран «Подписка» (меню аккаунта).
 * Язык, почта, пароль и документы - в «Аккаунте» (CabinetSettings), вход из меню кружка в шапке.
 * «Студия» - сборка роликов, «Календарь» - готовые ролики.
 */
export function ProfileSettings(p: ProfileSettingsProps) {
  const t = useT();
  const part = p.part ?? "profile";
  const [keywordBots, setKeywordBots] = useState(false);

  const socials = (
    <SocialNetworksCard
      accounts={{
        instagram: {
          username: p.username,
          busy: p.igBusy ?? false,
          error: p.igError ?? null,
          errorText: p.igErrorText ?? null,
          onConnect: p.onConnect,
          onDisconnect: p.onDisconnect,
          connectEnabled: p.autopostActive,
          musicAccess: p.igMusicAccess ?? null,
          ...(p.onReconnectFacebook ? { onReconnectFacebook: p.onReconnectFacebook } : {}),
          ...(p.igAddon ? { addon: p.igAddon } : {}),
        },
        tiktok: p.tiktok ?? { username: p.tiktokUsername ?? "" },
        ...(p.facebook ? { facebook: p.facebook } : {}),
      }}
      addonsEnforced={Boolean(p.addonsEnforced)}
      multi={p.multi}
      {...(!p.autopostActive && p.onOpenPlan ? { onOpenPlan: p.onOpenPlan } : {})}
    />
  );

  // «Соцсети» - отдельный пункт боковой панели (v1.63): здесь только подключение сетей.
  if (part === "socials") {
    return (
      <>
        <h1 className="text-[32px] leading-tight">{t.nav.socials}</h1>
        <div className="mt-6" data-testid="socials-screen">
          {socials}
        </div>
      </>
    );
  }

  // «Кодовые слова» (1.158) живут в «Режимах» (1.171): карточка открывает экран ботов.
  if (keywordBots) {
    return (
      <KeywordBotsScreen
        onBack={() => setKeywordBots(false)}
        onConnectInstagram={p.autopostActive ? p.onConnect : p.onOpenPlan}
        onConnectFacebook={p.autopostActive ? p.facebook?.onConnect : p.onOpenPlan}
      />
    );
  }

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>
      {p.autopilot?.available && (
        <section
          id={profileAnchor("autopilot")}
          aria-label={t.backings.autopilot}
          className="mt-5 max-w-[760px] scroll-mt-20 rounded-2xl border border-border bg-card p-4"
          data-testid="profile-autopilot"
        >
          <AutopilotPanel
            state={p.autopilot}
            onToggle={p.autopilot.onToggle}
            onUploadMore={p.autopilot.onUploadMore}
            onOpenPlan={p.onOpenPlan}
          />
        </section>
      )}
      <section
        className="mt-5 max-w-[720px]"
        aria-label={t.keywordBots.cardTitle}
        data-testid="modes-keyword-bots"
      >
        <KeywordBotsEntryCard onOpen={() => setKeywordBots(true)} />
      </section>
      <Lead>{t.profile.lead}</Lead>

      <div id={profileAnchor("niche")} className="mt-7 scroll-mt-20">
        <NicheCard brief={p.brief} onChange={p.onBriefChange} onSave={p.onBriefSave} />
        {p.onRerunOnboarding && (
          <section
            aria-label={t.onboardingChat.profileTitle}
            className="-mt-2 mb-6 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5"
            data-testid="profile-onboarding"
          >
            <p className="text-sm text-muted-foreground">{t.onboardingChat.profileLead}</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              {p.onRefineOnboarding && (
                <Button
                  variant="outline"
                  size="lg"
                  className="min-h-12 w-full sm:w-auto"
                  onClick={p.onRefineOnboarding}
                >
                  <PencilLine aria-hidden="true" />
                  {t.onboardingChat.profileRefine}
                </Button>
              )}
              <Button
                variant="outline"
                size="lg"
                className="min-h-12 w-full sm:w-auto"
                onClick={p.onRerunOnboarding}
              >
                <MessagesSquare aria-hidden="true" />
                {t.onboardingChat.profileButton}
              </Button>
            </div>
          </section>
        )}
      </div>

      {/* Реферальная ссылка - только у тех, кому её включили; у остальных блока нет. */}
    </>
  );
}
