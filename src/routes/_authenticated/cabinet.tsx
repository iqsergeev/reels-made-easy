import { requestSocialConnectSetup, SOCIAL_CONNECT_SETUP_EN, SOCIAL_CONNECT_SETUP_RU } from "@/lib/social-connect-setup";
import { SocialConnectSetupDialog } from "@/components/cabinet/SocialConnectSetup";
import type { SubscriptionTier } from "@/lib/subscription";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lazyNamed } from "@/lib/lazy-named";
import { useEverTrue } from "@/lib/use-ever-true";
import { SectionLoading } from "@/components/cabinet/SectionLoading";
import { AppUpdateNotice } from "@/components/AppUpdateNotice";
import type { PublishNetwork } from "@/lib/publish-targets";
import type { MusicChoice } from "@/lib/instagram-music";
import { useServerFn } from "@tanstack/react-start";
import { useHeldFlag } from "@/lib/use-held-flag";
import {
  getBatchStatuses,
  getCabinetState,
  getWorkshopState,
  planCabinetCalendar,
  syncCabinetPublications,
  publishOutputs,
  type CabinetBatch,
  type CabinetCalendarItem,
  type CabinetOutput,
  type CabinetQueue,
} from "@/lib/cabinet.functions";
import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/auth-user";
import { notifyOkiConversationChanged, requestNewChat } from "@/lib/chat-session";
import { startOkiConversation } from "@/lib/oki-new-chat";
import { shouldOpenEntryNewChat } from "@/lib/entry-new-chat";
import { OkiChatList } from "@/components/cabinet/OkiChatList";
import { batchStatusesChanged } from "@/lib/batch-status-diff";
import { isPendingPublishState } from "@/lib/publish-status";
import { usePublicationSync } from "@/lib/use-publication-sync";
import { CALENDAR_PLAN_CLIENT_MIN_MS } from "@/lib/calendar-plan-throttle";
import {
  BarChart3,
  ScanSearch,
  CalendarDays,
  Images,
  LoaderCircle,
  MessageSquareText,
  Settings as SettingsIcon,
  Share2,
  Wand2, Sparkles, Plug, X, Blocks, TrendingUp, Clapperboard
} from "lucide-react";
import { CabinetSidebar, type SidebarItem } from "@/components/cabinet/CabinetSidebar";
import { syncGeneratedItems, useMyContentActivity } from "@/lib/my-content-activity";
import { listGeneratedContent } from "@/lib/content.functions";
import { isCarouselBackground } from "@/lib/carousel";
import { MobileProductionActionDock } from "@/components/cabinet/MobileProductionActionDock";
import { CreditsBalance } from "@/components/cabinet/CreditsBalance";
import { CabinetBillingBar, SidebarBillingLink } from "@/components/cabinet/CabinetBillingBar";
import { InsufficientCreditsDialog } from "@/components/cabinet/InsufficientCreditsDialog";
import { FirstResultOffer } from "@/components/cabinet/FirstResultOffer";
import { installCreditsAutoSync, OPEN_SUBSCRIPTION_SCREEN_EVENT } from "@/lib/credits-sync";
import { holdBoot, releaseBoot } from "@/lib/boot-loader";
import { InviteFriendButton, ReferralScreen } from "@/components/cabinet/ReferralScreen";
import { GenerationHistoryScreen } from "@/components/cabinet/GenerationHistoryScreen";
import { OPEN_GENERATION_HISTORY_EVENT } from "@/lib/generation-history-nav";
import { OPEN_PLAN_EVENT } from "@/lib/plan-limit";
import { newChatJob, readChatJobs, writeChatJobs, type ChatJob } from "@/lib/chat-jobs";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { currentEmail } from "@/lib/auth";
import { Wordmark } from "@/components/Wordmark";
import { ProfileMenu } from "@/components/cabinet/ProfileMenu";
import { formatSubscriptionEnd, SubscriptionStatus } from "@/components/cabinet/SubscriptionStatus";
import { uniqueHandles, type HandleAccount } from "@/components/cabinet/AccountHandle";
import { PaymentBanner, type PaymentState } from "@/components/cabinet/PaymentBanner";
import { isReelsScreen } from "@/components/cabinet/CabinetNav";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { StartStep, type UploadedClip } from "@/components/cabinet/StartStep";
import { HookPreview } from "@/components/cabinet/HookPreview";
import { saveCodeWord } from "@/lib/hook-preview.functions";
import { deleteCalendarReel, rescheduleCalendarReel } from "@/lib/calendar-reel.functions";
import { moveScheduledToDay } from "@/lib/mediaplan";
import { approveReel, planReels, setAutoApprove } from "@/lib/reel-approval.functions";
import { setReelVideoOptions } from "@/lib/workshop-drafts.functions";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import { getReelViews } from "@/lib/reel-views.functions";
import { saveBrief } from "@/lib/brief.functions";
import { syncTiktokAccounts } from "@/lib/tiktok-sync.functions";
import {
  disconnectSocial,
  finishFacebookConnect,
  finishInstagramConnect,
  finishTiktokConnect,
  getSocialLinks,
  listConnectPages,
  relinkExistingAccount,
  selectConnectPage,
  setSocialAccountAutopilot,
  startInstagramConnect,
} from "@/lib/instagram.functions";
import { getDisconnectedSocialAccounts } from "@/lib/social-disconnect.functions";
import { SocialDisconnectedBanner, type DisconnectedBannerItem } from "@/components/cabinet/SocialDisconnectedBanner";
import { getZernioKeyStatus, removeZernioKey, saveZernioKey, type ZernioKeyStatus } from "@/lib/zernio-key.functions";
import type { MultiAccountPlatform, SocialAccountItem } from "@/lib/social-accounts";
import { connectErrorKind, openConnectTab } from "@/lib/social-connect";
import type { SocialNetworkId } from "@/lib/social-networks";
import { getInstagramMusicAccess, searchInstagramMusic } from "@/lib/instagram-music.functions";
import {
  readCachedMusicAccess,
  writeCachedMusicAccess,
  type InstagramMusicApi,
  type MusicAccess,
} from "@/lib/instagram-music";
import { claimReferral } from "@/lib/referral.functions";
import { getInstagramReelsMode, saveInstagramReelsMode } from "@/lib/instagram-trial.functions";
import {
  DEFAULT_REELS_SETTING,
  type InstagramReelsModeApi,
  type InstagramReelsSetting,
} from "@/lib/instagram-trial";
import {
  ReelsModeApiContext,
  ReelsModeDefaultContext,
} from "@/components/cabinet/reels-mode-context";
import { getAutopilotMusic, saveAutopilotMusic } from "@/lib/autopilot-music.functions";
import { DEFAULT_AUTOPILOT_MUSIC, type AutopilotMusicSetting } from "@/lib/autopilot-music";
import { AutopilotMusicApiContext } from "@/components/cabinet/autopilot-music-context";
import { AutopilotReelTypeApiContext } from "@/components/cabinet/autopilot-reel-type-context";
import { getAutopilotReelType, saveAutopilotReelType } from "@/lib/autopilot-reel-type.functions";
import {
  DEFAULT_AUTOPILOT_REEL_TYPE,
  type AutopilotReelType,
  type AutopilotReelTypeApi,
} from "@/lib/autopilot-reel-type";
import { VERIFY_PARAM, isEmailTokenShape } from "@/lib/email-verify-link";
import { browserDeviceId, forgetRefCode, pendingRefCode } from "@/lib/referral-capture";
import { isFirstTouchBound, markFirstTouchBound, readFirstTouch } from "@/lib/funnel-attribution";
import { bindFunnelAttribution } from "@/lib/funnel.functions";
import {
  parseConnectReturn,
  parseConnectSelect,
  stripConnectParams,
  type ConnectFrom,
  type ConnectReturn,
  type ConnectSelectReturn,
  type ConnectChoice,
} from "@/lib/instagram-connect";
import {
  ZernioModuleLiveContext,
  buildZernioLiveAccounts,
  type ZernioLiveAccount,
  type ZernioLivePlatform,
  type ZernioLiveResult,
  type ZernioModuleLive,
} from "@/lib/zernio-module-live";
import { normalizeCodeWord } from "@/lib/hook-text";
import { BatchQueued } from "@/components/cabinet/BatchQueued";
import { MagicStep } from "@/components/cabinet/MagicStep";
import { StudioTypeTabs } from "@/components/cabinet/StudioTypeTabs";
import { AutopilotHeaderToggle } from "@/components/cabinet/AutopilotHeaderToggle";
import { AutopilotSupplyBanner } from "@/components/cabinet/AutopilotSupplyBanner";
import { evaluateAutopilotSupply } from "@/lib/autopilot-supply";
import { onBackingsChanged } from "@/lib/backings-events";
import { SharedBackings, useBackingLibrary } from "@/components/cabinet/SharedBackings";
import { ReachBuildProgress } from "@/components/cabinet/ReachBuildProgress";
import { nextReachWaveTotal } from "@/lib/reach-build";
import { GalleryHooksStep } from "@/components/cabinet/GalleryHooksStep";
import type { MyContentTab } from "@/components/cabinet/MyContentTabs";
import { TrendsPreview } from "@/components/cabinet/TrendsPreview";
import type { ContentFilter } from "@/lib/content-models";
import {
  NO_FEATURES,
  VIEW_AS_USER_KEY,
  effectiveFeatures,
  parseViewAs,
  type UserFeatures,
  type ViewAsMode,
} from "@/lib/user-features";
import { BatchReady } from "@/components/cabinet/BatchReady";
import { DemoPaywall } from "@/components/cabinet/DemoEnded";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { resumeGalleryAutopilot, setGalleryAutopilot } from "@/lib/gallery-autopilot.functions";
import { toast } from "sonner";
import { getAutopilotFlags, getAutopilotPlanOnly, getAutopilotPublish, setAutopilotFlags, setAutopilotPublish } from "@/lib/autopilot-flags.functions";
import { DEFAULT_AUTOPILOT_PUBLISH, type AutopilotPublishState } from "@/lib/autopilot-publish";
import { DEFAULT_AUTOPILOT_FLAGS, type AutopilotFlags } from "@/lib/autopilot-flags";
import type { LibraryTab } from "@/components/cabinet/AutopostCalendar";
import { getStats } from "@/lib/stats.functions";
import { connectAnalysisAccount, getAccountAnalysis, saveAccountBrandProfile, startAccountAnalysis, startAccountPackaging } from "@/lib/account-analysis.functions";
import { AnalysisPaywallDialog } from "@/components/cabinet/AnalysisPaywall";
import { analysisEntry } from "@/lib/account-analysis";
import type { StatsPeriod } from "@/lib/stats";
import {
  profileAnchor,
  settingsAnchor,
  settingsLinkSection,
  SUBSCRIPTION_ANCHOR,
  type ProfileSection,
  type ProfileTarget,
} from "@/lib/profile-sections";
import { DEFAULT_SLOT_TIMES } from "@/lib/calendar-slots";
import { calendarDaySearch, parseCalendarDay } from "@/lib/calendar-day";
import { TelegramChatStrip } from "@/components/cabinet/TelegramConnect";
import {
  ADMIN_AGENTS_PATH,
  cabinetSectionSearch,
  isLegacyNicheSectionParam,
  parseCabinetSection,
  unpackSectionUrl,
  isMovedAdminSection,
  okiChatSectionUrl,
  isRemovedSection,
  subscriptionBlockUrl,
  wantsSubscriptionBlock,
  type CabinetSection,
} from "@/lib/cabinet-section";
import {
  FUNNEL_START,
  clearFunnel,
  readFunnel,
  adjustFunnelForTier,
  resumeFunnel,
  shouldEnterFunnel,
  writeFunnel,
  type FunnelState,
} from "@/lib/new-user-funnel";
import { hasLegacyProductionAccess } from "@/lib/production-launch";
import { getYapingProductionAccess } from "@/lib/yaping-entitlement.functions";
import { installCabinetHistoryDepth, nextCabinetState } from "@/lib/cabinet-back";
import { currentPlan, DEMO_REELS, SUBSCRIPTION_PRICE, type Plan } from "@/lib/plan";
import { startAddonCheckout } from "@/lib/account-addons.functions";
import type { PublishAccess } from "@/lib/account-addons";
import {
  PublishAccessContext,
  type PublishAccessUi,
} from "@/components/cabinet/publish-access-context";
import type { MultiAccountsUi, SocialAddonState } from "@/lib/social-networks";
import { cn } from "@/lib/utils";
import {
  DEFAULT_STUDIO_KIND,
  parseStudioKind,
  resolveStudioKind,
  studioSearch,
  visibleStudioKinds,
  type StudioKind,
} from "@/lib/studio-kind";
import { canSeeTrendAndExpertReels } from "@/lib/features";
import {
  EMPTY_BRIEF,
  PERIODS,
  batchSize,
  cleanSubtype,
  isNicheId,
  type Brief,
  type PeriodId,
  type Screen,
} from "@/lib/cabinet-content";
import { nicheDisplayLabel } from "@/lib/niche-label";
import { getUnpackGate } from "@/lib/unpack.functions";
import { rememberVisitedSection } from "@/lib/oki-feedback";
import { cabinetLocked, unpackBlocks, type UnpackGate } from "@/lib/unpack";
import {
  KeywordBotWordsContext,
  type KeywordBotWords,
} from "@/components/cabinet/keyword-bots/words-context";
import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import type { WorkshopDraftFocus } from "@/lib/podlozhka-project";
import { KeepMounted } from "@/components/cabinet/KeepMounted";
import type { CapabilityRoute } from "@/lib/capabilities";
import { ProductionEditor, ProductionFlowHeader, ProductionStart, isEditorKind, isProductionKindOpen, type EditorKind, type ProductionKind, type ProductionTemplatePick } from "@/components/cabinet/ProductionStart";
import { BuildProgressStrip } from "@/components/cabinet/BuildProgressStrip";
import { StatsStub } from "@/components/cabinet/StatsStub";
import { StatsPreview } from "@/components/cabinet/StatsPreview";
import { StatsPaywall } from "@/components/cabinet/StatsPaywall";
import { SupportChatSheet } from "@/components/cabinet/SupportChatSheet";
import { keywordBotWords } from "@/lib/keyword-bots.functions";
import { cabinetDocumentTitle } from "@/lib/cabinet-tab-title";
import { analysisSectionTitle, useAnalysisPassed } from "@/lib/analysis-passed";
import {
  clearZernioBackMark,
  commitZernioOrigin,
  isSettingsReturnEntry,
  rememberZernioOrigin,
} from "@/lib/zernio-back";

/** Разделы, которых нет на первом экране: свои чанки, грузятся при открытии или заранее в простое (preloadCabinetSections). */
const AvatarCreationHost = lazyNamed(() => import("@/components/cabinet/AvatarCreation"), "AvatarCreationHost");
const CabinetSettingsSheet = lazyNamed(() => import("@/components/cabinet/CabinetSettingsSheet"), "CabinetSettingsSheet");
const KeywordBotsScreen = lazyNamed(() => import("@/components/cabinet/keyword-bots/KeywordBotsScreen"), "KeywordBotsScreen");
const AutopilotSheet = lazyNamed(() => import("@/components/cabinet/AutopilotSheet"), "AutopilotSheet");
const AssistantChat = lazyNamed(() => import("@/components/cabinet/AssistantChat"), "AssistantChat");
const OkiStartGuide = lazyNamed(() => import("@/components/cabinet/OkiStartGuide"), "OkiStartGuide");
const ConnectAccountPicker = lazyNamed(() => import("@/components/cabinet/ConnectAccountPicker"), "ConnectAccountPicker");
const ReachStudio = lazyNamed(() => import("@/components/cabinet/ReachStudio"), "ReachStudio");
const DirectionDialog = lazyNamed(() => import("@/components/cabinet/DirectionDialog"), "DirectionDialog");
const ExpertReelsStub = lazyNamed(() => import("@/components/cabinet/ExpertReelsStub"), "ExpertReelsStub");
const VideoCutsStudio = lazyNamed(() => import("@/components/cabinet/VideoCutsStudio"), "VideoCutsStudio");
const AutopostCalendar = lazyNamed(() => import("@/components/cabinet/AutopostCalendar"), "AutopostCalendar");
const ProfileSettings = lazyNamed(() => import("@/components/cabinet/ProfileSettings"), "ProfileSettings");
const StatsScreen = lazyNamed(() => import("@/components/cabinet/StatsScreen"), "StatsScreen");
const AccountAnalysis = lazyNamed(() => import("@/components/cabinet/AccountAnalysis"), "AccountAnalysis");
const McpConnect = lazyNamed(() => import("@/components/cabinet/McpConnect"), "McpConnect");
const ZernioSection = lazyNamed(() => import("@/components/cabinet/ModulesList"), "ZernioSection");
const ModulesSection = lazyNamed(() => import("@/components/cabinet/ModulesList"), "ModulesSection");
const AuthorUnpack = lazyNamed(() => import("@/components/cabinet/AuthorUnpack"), "AuthorUnpack");
const TrendsSection = lazyNamed(() => import("@/components/cabinet/TrendsSection"), "TrendsSection");
/** Показывать ли «Автопилот публикации» внизу левого меню. Скрыт по просьбе владельца. */
const SHOW_AUTOPILOT_IN_MENU = false;
const LAZY_SECTIONS = [CabinetSettingsSheet, KeywordBotsScreen, AutopilotSheet, AssistantChat, ConnectAccountPicker, ReachStudio, DirectionDialog, ExpertReelsStub, VideoCutsStudio, AutopostCalendar, ProfileSettings, StatsScreen, AuthorUnpack, TrendsSection];
/** Подгрузить разделы заранее, когда браузер свободен: переход в них потом без ожидания. */
function preloadCabinetSections() {
  for (const c of LAZY_SECTIONS) void c.preload();
}

installCabinetHistoryDepth();
export const Route = createFileRoute("/_authenticated/cabinet")({
  head: () => ({
    meta: [
      { title: "xReels - личный кабинет" },
      { property: "og:title", content: "xReels - личный кабинет" },
      {
        property: "og:description",
        content: "Твоё направление, подложки и готовые Reels на выбранный период.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        name: "description",
        content:
          "Загружаешь подложки - кабинет сам сортирует их, пишет хуки под твоё направление и монтирует Reels на выбранный период.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CabinetPage,
});

/** localStorage, если он есть (SSR и приватный режим - нет). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Один шаг прогресса «магии» в процентах и его интервал в миллисекундах. */
const PROGRESS_STEP = 3;
const PROGRESS_TICK = 160;

/**
 * 1.104 делал чат телефона обычной прокручиваемой страницей. С 1.145 снова окно во весь экран:
 * шапка и поле ввода (с кнопкой подписки) закреплены, прокручивается только лента сообщений,
 * клавиатуру iOS держит visualViewport (--vvh, --kbh). Вернуть документный режим - поставить true.
 */
const CHAT_AS_DOCUMENT = false;

function CabinetPage() {
  const t = useT();
  const analysisPassed = useAnalysisPassed();
  const { lang } = useLang();
  // Главный экран кабинета - чат OKI: после входа и регистрации человек попадает туда, а не в убранный «Контент-завод».
  const [screen, setScreen] = useState<Screen>("chat");
  const [startGuideOpen, setStartGuideOpen] = useState(false);
  const [okiPrefill, setOkiPrefill] = useState<{ id: number; text: string } | null>(null);
  const [showStartGuideBtn, setShowStartGuideBtn] = useState(false);
  const [guideView, setGuideView] = useState<Extract<import("@/lib/oki-guide.server").GuideViewResult, { ok: true }> | null>(null);
  const guideLoadedRef = useRef(false);
  // 1.104: на телефоне чат - обычная прокручиваемая страница (шапка и поле - sticky),
  // Safari сам держит поле над клавиатурой. Остальные разделы - окно во весь экран, как раньше.
  useEffect(() => {
    const root = document.documentElement;
    if (screen === "chat" && CHAT_AS_DOCUMENT) {
      root.setAttribute("data-chatdoc", "");
    } else {
      root.removeAttribute("data-chatdoc");
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    }
    window.dispatchEvent(new Event("chatdoc"));
  }, [screen]);
  useEffect(() => () => document.documentElement.removeAttribute("data-chatdoc"), []);
  /** С экрана «Аккаунт» сразу открыть «Историю обновлений». */
  const [changelogOpen, setChangelogOpen] = useState(false);
  /** «Мой контент» (экран "calendar"): по умолчанию «Готовые ролики», по ссылке на день - «Календарь». */
  const [libraryTab, setLibraryTab] = useState<LibraryTab>("ready");
  /** Вкладка готового контента, на которую ушли из «Производства» (Все, Карусели, Видео…). */
  const [contentFilter, setContentFilter] = useState<ContentFilter | undefined>(undefined);
  /** «Производство» (1.438): сетка видов «Что создаём?» или открытый вид «Видео с подложкой».
   * Не запоминаем между заходами (1.439): «Мой контент» и пилюля «Производство» всегда открывают сетку, подложки - только карточка. */
  const [productionView, setProductionView] = useState<"grid" | "backing" | EditorKind>("grid");
  const [videoChatId, setVideoChatId] = useState<string | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<ProductionTemplatePick | null>(null);
  const [workshopDraftFocus, setWorkshopDraftFocus] = useState<(WorkshopDraftFocus & { userId: string }) | null>(null);
  useEffect(() => {
    if (screen !== "start" || productionView !== "backing") setWorkshopDraftFocus(null);
  }, [screen, productionView]);
  /** Ролики, которые собираются прямо в чате (1.62). */
  const [chatJobs, setChatJobs] = useState<ChatJob[]>([]);
  const chatJobsLoaded = useRef(false);
  const [galleryAutopilot, setGalleryAutopilotOn] = useState(false);
  /** Полная распаковка (0050): пока не пройдена - шильдик и закрытые новые сборки. null - ещё не знаем. */
  const [unpackGate, setUnpackGate] = useState<UnpackGate | null>(null);
  /** В чате нажали «Создать видео» без распаковки: показываем карточку с кнопкой. */
  const [chatUnpackGate, setChatUnpackGate] = useState(false);
  const [galleryAutopilotPersistable, setGalleryAutopilotPersistable] = useState(false);
  const [autopilotFlags, setAutopilotFlagsState] = useState<AutopilotFlags>(DEFAULT_AUTOPILOT_FLAGS);
  /** Автопилот открыт (распаковка, первые ролики, этап оплаты). Пока нет - переключатель выключен и недоступен. */
  const [autopilotUnlocked, setAutopilotUnlocked] = useState(false);
  const [tomorrowReady, setTomorrowReady] = useState(0);
  const [tomorrowNeeded, setTomorrowNeeded] = useState(0);
  const [autopilotShortage, setAutopilotShortage] = useState(false);
  const [autopilotBackingsCount, setAutopilotBackingsCount] = useState<number | undefined>(undefined);
  const [autopilotBannerDismissed, setAutopilotBannerDismissed] = useState(false);
  const [myContentOverlays, setMyContentOverlays] = useState(false);
  /** Подложки есть только из воронки: автопилот их не берёт, ему нужны новые. */
  const [autopilotFunnelOnly, setAutopilotFunnelOnly] = useState(false);
  const [autopilotBusy, setAutopilotBusy] = useState(false);
  const autopilotResumeGen = useRef(0);
  const [autopilotNotice, setAutopilotNotice] = useState<string | null>(null);
  const [autopilotPending, setAutopilotPending] = useState(false);
  const [brief, setBrief] = useState<Brief>(EMPTY_BRIEF);
  /** Окно «Направление» (имя, сайт, соцсети, бриф и распаковка) - из строки направления в «Цеху». */
  const [directionOpen, setDirectionOpen] = useState(false);
  /** Демо: три загруженные подложки ждут утверждения хуков. */
  const [clips, setClips] = useState<UploadedClip[]>([]);
  /** Период публикации по умолчанию: две недели. Селектор на экране готовых роликов убран. */
  const period: PeriodId = "two";
  /** Instagram, подключённый через Zernio (@username), или null. */
  const [instagram, setInstagram] = useState<{ username: string } | null>(null);
  /** TikTok в «Профиле»: только отображение, без автопубликации. */
  const [tiktok, setTiktok] = useState<{ username: string } | null>(null);
  /** Страница Facebook (Zernio): название страницы или null. */
  const [facebook, setFacebook] = useState<{ pageName: string } | null>(null);
  const [autopostActive, setAutopostActive] = useState(false);
  /** Доплата за аккаунт автопубликации (0039): включена ли и что оплачено. */
  const [addons, setAddons] = useState<PublishAccess>({
    enforced: false,
    accounts: {},
    byAccount: {},
  });
  /** Ключ занятости и итога оплаты: сеть (основной аккаунт) или id аккаунта Zernio. */
  const [addonBusy, setAddonBusy] = useState<string | null>(null);
  const [addonNotice, setAddonNotice] = useState<{
    network: string | null;
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  /** Все аккаунты Instagram и TikTok (0046). */
  const [socialAccounts, setSocialAccounts] = useState<SocialAccountItem[]>([]);
  const [socialAccountsPersistable, setSocialAccountsPersistable] = useState(false);
  const [accountBusy, setAccountBusy] = useState<string | null>(null);
  /** Конец оплаченного тарифа (только у платных) — «Тариф действует до …». */
  const [subscriptionExpiresAt, setSubscriptionExpiresAt] = useState<string | null>(null);
  const [subscriptionTier, setSubscriptionTier] = useState<SubscriptionTier | null>(null);
  const [subscriptionAutoRenewCancelled, setSubscriptionAutoRenewCancelled] = useState(false);
  /** «Продлить»: платный открыл оплату в блоке тарифа - показываем карточку оплаты. */
  const [renewing, setRenewing] = useState(false);
  /** Прокрутить к блоку тарифа в «Социальных сетях» (старый ?section=subscription или кнопка оплаты). */
  const [subscriptionFocus, setSubscriptionFocus] = useState(false);
  /** Экран «socials» открыт как «Оплата и подписка»: показываем только подписку, без блока соцсетей. */
  const [billingView, setBillingView] = useState(false);
  /** «Выбрать подписку» из заглушки OKI: экран подписки поверх «Чата», без ухода из чата. */
  const [billingOverlay, setBillingOverlay] = useState(false);
  const [calendarItems, setCalendarItems] = useState<CabinetCalendarItem[]>([]);
  /** Число роликов на проверке из лёгкого состояния: метка на карточке «Цеха», пока полное состояние не пришло. */
  const [workshopWaitingHint, setWorkshopWaitingHint] = useState<number | null>(null);
  /** Три времени публикации по Москве: свои из «Настроек» или по умолчанию. */
  const [postingSlots, setPostingSlots] = useState<string[]>([...DEFAULT_SLOT_TIMES]);
  const [postingSlotsEditable, setPostingSlotsEditable] = useState(false);
  const [calendarCaptionEditable, setCalendarCaptionEditable] = useState(false);
  /** Подтверждение в «Цехе» (0061): false - миграции нет, всё как раньше. */
  const [approvalPersistable, setApprovalPersistable] = useState(false);
  const [autoApproveOn, setAutoApproveOn] = useState(false);
  const [calendarRewardEditable, setCalendarRewardEditable] = useState(false);
  /** Вернулись с OAuth Instagram: из онбординга или «Настроек профиля». */
  const [igReturn, setIgReturn] = useState<ConnectReturn | null>(null);
  /** Возврат из входа, начатого в «Модули» (?ig=modules): модуль Zernio покажет успех или ошибку. */
  const [modulesReturn, setModulesReturn] = useState<{
    platform: ZernioLivePlatform;
    username: string;
    ok: boolean;
    token: object;
    error: string | null;
  } | null>(null);
  const igReturnRef = useRef<ConnectReturn | null>(null);
  /** Headless: нужно выбрать страницу Facebook или аккаунт Instagram на нашем экране. */
  const [connectPick, setConnectPick] = useState<ConnectSelectReturn | null>(null);
  const connectPickRef = useRef<ConnectSelectReturn | null>(null);
  const [connectPages, setConnectPages] = useState<ConnectChoice[]>([]);
  const [connectPagesLoading, setConnectPagesLoading] = useState(false);
  const [connectPagesError, setConnectPagesError] = useState<string | null>(null);
  const [connectSubmittingId, setConnectSubmittingId] = useState<string | null>(null);
  /** К какому разделу «Настроек профиля» прокрутить после открытия вкладки. */
  const [profileFocus, setProfileFocus] = useState<ProfileSection | null>(null);
  const SOCIAL_SECTIONS: readonly ProfileSection[] = ["instagram", "tiktok", "facebook"];
  useEffect(() => {
    if (profileFocus && SOCIAL_SECTIONS.includes(profileFocus)) {
      setBillingView(false);
      setScreen("zernio");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileFocus]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [settingsFocus, setSettingsFocus] = useState<
    "email" | "direction" | "language" | "modules" | null
  >(null);

  /** Раздел «Модули» (?section=modules): пункт «Модули» в боковой панели и в меню профиля. */
  const openModulesSection = () => {
    setSettingsOpen(false);
    go("modules");
    window.scrollTo({ top: 0 });
  };
  const zernioFromSettingsRef = useRef(false);
  const [autopilotSheet, setAutopilotSheet] = useState(false);
  /** Подключение/отключение соцсетей в «Профиле»: занятость и ошибка по каждой сети. */
  type SocialStatus = {
    busy: boolean;
    error: "connect" | "disconnect" | null;
    errorText: string | null;
  };
  const [socialStatus, setSocialStatus] = useState<Partial<Record<SocialNetworkId, SocialStatus>>>(
    {},
  );
  const patchSocial = (id: SocialNetworkId, patch: Partial<SocialStatus>) =>
    setSocialStatus((prev) => ({
      ...prev,
      [id]: { busy: false, error: null, errorText: null, ...prev[id], ...patch },
    }));
  const igBusy = Boolean(socialStatus.instagram?.busy);
  const igError = socialStatus.instagram?.error ?? null;
  const startConnect = useServerFn(startInstagramConnect);
  const loadUnpack = useServerFn(getUnpackGate);
  /** Перечитать распаковку: после завершения чата и первого ролика кабинет открывается без перезагрузки. */
  const refreshUnpackGate = useCallback(() => {
    void loadUnpack()
      .then((res) => {
        if (res.ok)
          setUnpackGate({
            available: res.available,
            express: res.express,
            done: res.done,
            paid: res.paid,
            complete: res.complete,
          });
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    refreshUnpackGate();
  }, [refreshUnpackGate]);
  // Онбординга с обязательной распаковкой больше нет: кабинет и сборки открыты всем (1.169).
  const unpackBlocked = false;
  const cabinetClosed = false;
  const addonCheckout = useServerFn(startAddonCheckout);
  const statsFn = useServerFn(getStats);
  const analysisLoadFn = useServerFn(getAccountAnalysis);
  const analysisStartFn = useServerFn(startAccountAnalysis);
  const analysisPackFn = useServerFn(startAccountPackaging);
  const packAnalysis = useCallback(
    (accountId: string, goal: string) => analysisPackFn({ data: { accountId, goal } }),
    [analysisPackFn],
  );
  const analysisSaveFn = useServerFn(saveAccountBrandProfile);
  const analysisConnectFn = useServerFn(connectAnalysisAccount);
  const loadAnalysis = useCallback(
    (opts: { username?: string | null; connectedAccountId?: string | null }) => analysisLoadFn({ data: opts }),
    [analysisLoadFn],
  );
  const connectAnalysis = useCallback(
    (username: string) => analysisConnectFn({ data: { username, origin: window.location.origin } }),
    [analysisConnectFn],
  );
  const runAnalysis = useCallback(
    (bio: string | null, accountId?: string | null, goal?: string | null) => analysisStartFn({ data: { bio, accountId: accountId ?? null, goal: goal ?? null } }),
    [analysisStartFn],
  );
  const saveAnalysis = useCallback(
    (accountId: string, text: string) => analysisSaveFn({ data: { accountId, text } }),
    [analysisSaveFn],
  );
  const loadStats = useCallback(
    (periodDays: StatsPeriod, accountId?: string | null) =>
      statsFn({ data: { periodDays, ...(accountId ? { accountId } : {}) } }),
    [statsFn],
  );
  const finishConnect = useServerFn(finishInstagramConnect);
  const finishFbConnect = useServerFn(finishFacebookConnect);
  const finishTtConnect = useServerFn(finishTiktokConnect);
  const writeAccountAutopilot = useServerFn(setSocialAccountAutopilot);
  const listConnectOptions = useServerFn(listConnectPages);
  const confirmConnectPage = useServerFn(selectConnectPage);
  const relinkAccount = useServerFn(relinkExistingAccount);
  const readSocialLinks = useServerFn(getSocialLinks);
  const readDisconnected = useServerFn(getDisconnectedSocialAccounts);
  const [disconnectedSocials, setDisconnectedSocials] = useState<DisconnectedBannerItem[]>([]);
  const refreshDisconnected = useCallback(() => {
    void readDisconnected()
      .then((res) => setDisconnectedSocials(res.items ?? []))
      .catch(() => undefined);
  }, [readDisconnected]);
  const stopSocial = useServerFn(disconnectSocial);
  const readZernioKey = useServerFn(getZernioKeyStatus);
  const storeZernioKey = useServerFn(saveZernioKey);
  const dropZernioKey = useServerFn(removeZernioKey);
  /** Свой ключ Zernio: статус и маска (сам ключ в браузер не приходит). null - ещё читаем. */
  const [zernioKeyStatus, setZernioKeyStatus] = useState<ZernioKeyStatus | null>(null)
  /** Подключение открыто в новой вкладке: при возврате на эту вкладку обновляем статусы. */
  const connectPendingRef = useRef(false);
  /** Повторная проба каталога музыки без кеша (после подключения). */
  const [musicProbeTick, setMusicProbeTick] = useState(0);
  const findMusic = useServerFn(searchInstagramMusic);
  const readMusicAccess = useServerFn(getInstagramMusicAccess);
  /** Музыка из каталога Instagram: проба каталога Zernio (кэш в sessionStorage и на сервере). */
  const [igMusicAccess, setIgMusicAccess] = useState<MusicAccess | null>(null);
  /** Только что вернулись с OAuth: пробу делаем заново, без кэша. */
  const musicFreshRef = useRef(false);
  const claimRef = useServerFn(claimReferral);
  /** Режим Reels в Instagram по умолчанию (0034): основная лента или пробный ролик. */
  const readReelsMode = useServerFn(getInstagramReelsMode);
  const writeReelsMode = useServerFn(saveInstagramReelsMode);
  const [reelsSetting, setReelsSetting] = useState<InstagramReelsSetting>(DEFAULT_REELS_SETTING);
  /** null - ещё не загружен; false - миграции нет, выбор не показываем. */
  const [reelsEditable, setReelsEditable] = useState<boolean | null>(null);
  const readAutopilotMusic = useServerFn(getAutopilotMusic);
  const writeAutopilotMusic = useServerFn(saveAutopilotMusic);
  const [autopilotMusic, setAutopilotMusic] =
    useState<AutopilotMusicSetting>(DEFAULT_AUTOPILOT_MUSIC);
  const [autopilotMusicEditable, setAutopilotMusicEditable] = useState<boolean | null>(null);
  /** Какие ролики собирает автопилот (0041): простые, сценарные или по очереди. */
  const readAutopilotReelType = useServerFn(getAutopilotReelType);
  const writeAutopilotReelType = useServerFn(saveAutopilotReelType);
  const [autopilotReelType, setAutopilotReelType] = useState<AutopilotReelType>(
    DEFAULT_AUTOPILOT_REEL_TYPE,
  );
  const [autopilotReelTypeEditable, setAutopilotReelTypeEditable] = useState<boolean | null>(null);
  const [progress, setProgress] = useState(0);
  const userIdRef = useRef<string | null>(null);
  const [realPlan, setPlan] = useState<Plan>("demo");
  /** Флаги доступа с сервера (0028): охватные ролики и функции владельца. */
  const [features, setFeatures] = useState<UserFeatures>(NO_FEATURES);
  /** «Смотреть как пользователь» (только админ, только в этом браузере). */
  const [viewAs] = useState<ViewAsMode>(() => {
    if (typeof window === "undefined") return "off";
    try {
      return parseViewAs(window.localStorage.getItem(VIEW_AS_USER_KEY));
    } catch {
      return "off";
    }
  });
  const viewAsActive = features.admin && viewAs !== "off";
  /** Что видит кабинет: в режиме просмотра - как обычный пользователь (данные и права не меняются). */
  const shown = effectiveFeatures(features, viewAsActive ? viewAs : "off");
  const plan: Plan = viewAsActive && viewAs === "user-nosub" ? "demo" : realPlan;
  const [productionEntitlement, setProductionEntitlement] = useState<{
    userId: string; allowed: boolean; fullToolsAllowed: boolean; verifiedOffer: "backings" | "full" | null;
  } | null>(null);
  const ownProductionEntitlement = !viewAsActive && productionEntitlement?.userId === userIdRef.current
    ? productionEntitlement : null;
  const effectiveSubscriptionTier: SubscriptionTier | null =
    plan === "active" ? (subscriptionTier ?? ownProductionEntitlement?.verifiedOffer ?? null) : null;
  const yapingAccess = (realPlan === "active" || features.admin) && Boolean(ownProductionEntitlement?.allowed);
  const legacyProductionAccess = hasLegacyProductionAccess({
    activeLegacy: plan === "active" && (viewAsActive
      ? true
      : ownProductionEntitlement?.fullToolsAllowed === true && ownProductionEntitlement.verifiedOffer !== "backings"),
    admin: shown.admin,
  });
  const [email, setEmail] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentState>("none");
  /** Последняя готовая партия: её ролики показываем на экране «done». */
  const [batch, setBatch] = useState<CabinetBatch | null>(null);
  const [latest, setLatest] = useState<CabinetBatch | null>(null);
  const [queue, setQueue] = useState<CabinetQueue | null>(null);
  const [activeBatches, setActiveBatches] = useState<CabinetBatch[]>([]);
  /** Итоговые статусы последних партий: полоса сборки отличает успех от сбоя (1.172). */
  const [batchStatuses, setBatchStatuses] = useState<Record<string, string>>({});
  /** «Повторить» в полосе сборки: растёт - «Цех» снова собирает несобравшиеся заготовки. */
  const [buildRetry, setBuildRetry] = useState(0);
  /** Пока не знаем, что в базе, не показываем ни онбординг, ни загрузку. */
  const [loaded, setLoaded] = useState(false);
  /**
   * Открытие сайта (1.664): на базовом /cabinet и /cabinet?section=chat при загрузке страницы
   * заранее открываем свежий «Новый чат» (как кнопка «Новый чат»: прошлый диалог остаётся в «Мои чаты»,
   * пустой новый там не показывается). Чат рисуем только после этого, чтобы не мелькнул старый диалог.
   */
  const [entryNewChatReady, setEntryNewChatReady] = useState(false);
  useEffect(() => {
    if (!shouldOpenEntryNewChat(window.location.pathname, window.location.search)) {
      setEntryNewChatReady(true);
      return;
    }
    let alive = true;
    const done = () => {
      if (alive) setEntryNewChatReady(true);
    };
    void Promise.resolve()
      .then(() => startOkiConversation())
      .then(done, done);
    return () => {
      alive = false;
    };
  }, []);
  // Раздел, где человек был: из «Чата» OKI может точечно спросить про него (1.239, правка 1.242). Пока кабинет грузится,
  // экран по умолчанию («Цех») не запоминаем - иначе он затрёт раздел, куда человек реально пришёл.
  useEffect(() => {
    if (loaded) rememberVisitedSection(screen);
  }, [screen, loaded]);
  const [loadError, setLoadError] = useState(false);
  /** Первая лента чата пришла: до этого заставка не снимается. */
  const [chatReady, setChatReady] = useState(false);
  const onChatReady = useCallback(() => {
    setChatReady(true);
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [outputs, setOutputs] = useState<CabinetOutput[]>([]);
  const [totalOutputs, setTotalOutputs] = useState(0);
  const [readyReels, setReadyReels] = useState(0);
  /** Демо израсходовано и подписки нет (по данным сервера). */
  const [paymentRequired, setPaymentRequired] = useState(false);
  /** Сколько подложек ещё можно добавить в демо. */
  const [demoRemaining, setDemoRemaining] = useState(DEMO_REELS);
  const loadState = useServerFn(getCabinetState);
  const loadWorkshopState = useServerFn(getWorkshopState);
  const planCalendar = useServerFn(planCabinetCalendar);
  const loadBatchStatuses = useServerFn(getBatchStatuses);
  const syncPublications = useServerFn(syncCabinetPublications);
  const saveAutopilot = useServerFn(setGalleryAutopilot);
  const readAutopilotFlags = useServerFn(getAutopilotFlags);
  const readAutopilotPlanOnly = useServerFn(getAutopilotPlanOnly);
  /** Режим «только в медиаплан» (0095): включается кнопкой «Автопилот» в «Медиаплане». */
  const [autopilotPlanOnly, setAutopilotPlanOnly] = useState(false);
  /** «Публиковать сам» (1.470): по умолчанию выключено, включается в панели «Автопилот» после подтверждения. */
  const readAutopilotPublish = useServerFn(getAutopilotPublish);
  const writeAutopilotPublish = useServerFn(setAutopilotPublish);
  const [autopilotPublish, setAutopilotPublishState] = useState<AutopilotPublishState>(DEFAULT_AUTOPILOT_PUBLISH);
  const [autopilotPublishBusy, setAutopilotPublishBusy] = useState(false);
  const [autopilotGenerateCoverBusy, setAutopilotGenerateCoverBusy] = useState(false);
  const [autoBackingsBusy, setAutoBackingsBusy] = useState(false);
  const writeAutopilotFlags = useServerFn(setAutopilotFlags);
  const resumeAutopilot = useServerFn(resumeGalleryAutopilot);
  const storeCodeWord = useServerFn(saveCodeWord);
  const storeBrief = useServerFn(saveBrief);
  const removeCalendarReel = useServerFn(deleteCalendarReel);
  const moveCalendarReel = useServerFn(rescheduleCalendarReel);
  const approveOutput = useServerFn(approveReel);
  const planOutputs = useServerFn(planReels);
  const storeAutoApprove = useServerFn(setAutoApprove);
  const storeReelCaption = useServerFn(saveCalendarReelCaption);
  const saveVideoOptions = useServerFn(setReelVideoOptions);
  const loadReelViews = useServerFn(getReelViews);
  const publishReels = useServerFn(publishOutputs);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
    /** Токен из письма «Подтвердить почту» (?verify=…): сразу убираем из адреса. */
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  /** К какому разделу настроек прокрутить один раз после открытия листа. */
  const openSettings = useRef(false);
  /** Тип роликов в «Студии». По умолчанию обычные: только они сейчас собираются. */
  const [studioKind, setStudioKind] = useState<StudioKind>(DEFAULT_STUDIO_KIND);
  /** Общий блок «Ваши подложки» над вкладками: грузим, как только открыли «Студию». */
  const [studioSeen, setStudioSeen] = useState(false);
  useEffect(() => {
    if (loaded && (isReelsScreen(screen) || screen === "onboard" || screen === "chat"))
      setStudioSeen(true);
  }, [loaded, screen]);

  useEffect(() => {
    if (!loaded || !galleryAutopilot || !autopilotPending) return;
    // Поколение досборки: если эффект перезапустился или снялся, пока шёл запрос, «занято»
    // всё равно снимает последний запуск - иначе тумблеры автопилота остаются неактивными.
    const gen = ++autopilotResumeGen.current;
    let cancelled = false;
    const run = async () => {
      setAutopilotBusy(true);
      try {
        for (let i = 0; i < 8; i += 1) {
          const res = await resumeAutopilot({ data: { lang } });
          if (cancelled) return;
          applyAutopilotResult(res);
          if (!res.pendingLeft || !res.queued) break;
        }
      } catch (e) {
        console.error("resume autopilot failed", e);
      } finally {
        if (autopilotResumeGen.current === gen) setAutopilotBusy(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // Только когда сервер сказал, что есть что дособрать.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, galleryAutopilot, autopilotPending]);
  /** Воронка нового пользователя (7 шагов): шаг и подложки, переживают перезагрузку. */
  const [funnel, setFunnel] = useState<FunnelState>(FUNNEL_START);
  const backingStore = useBackingLibrary(studioSeen, { lang });
  /** Заготовки «Цеха» читаются или собираются (сообщает сам экран «Цеха»). */
  const [workshopWorking, setWorkshopWorking] = useState(false);
  // Подложка, выбранная в ленте под полем чата: на ней соберётся следующее «Создать видео».
  const [chosenBacking, setChosenBacking] = useState<string | null>(null);
  const reloadBackings = backingStore.reload;
  const [optimisticReach, setOptimisticReach] = useState(0);
  const [reachWave, setReachWave] = useState(0);
  /** Ролики с заголовками поставлены в очередь: их видео уже сохранены в «Подложках для видео». */
  const queuedFromGallery = () => {
    void refresh(true);
    void reloadBackings();
  };

  const applyAutopilotResult = (res: {
    enabled?: boolean | undefined;
    queued?: number | undefined;
    leftover?: number | undefined;
    pendingLeft?: number | undefined;
    paymentRequired?: boolean | undefined;
    error?: string | undefined;
    buffer?: { tomorrowReady: number; slotsPerDay: number; assemble: number } | undefined;
    shortage?: number | undefined;
  }) => {
    if (res.enabled !== undefined) setGalleryAutopilotOn(res.enabled);
    if (res.buffer) {
      setTomorrowReady(res.buffer.tomorrowReady);
      setTomorrowNeeded(res.buffer.slotsPerDay);
    }
    if (res.shortage !== undefined) setAutopilotShortage(res.shortage > 0);
    setAutopilotPending((res.pendingLeft ?? 0) > 0);
    if (res.paymentRequired) setAutopilotNotice(t.backings.autopilotNeedPay);
    else if (res.error) setAutopilotNotice(res.error);
    else if ((res.leftover ?? 0) > 0)
      setAutopilotNotice(t.backings.autopilotLeft(res.leftover ?? 0));
    else setAutopilotNotice(null);
    if ((res.queued ?? 0) > 0) void refresh(true);
  };

  const changeAutopilot = async (enabled: boolean, planOnly?: boolean) => {
    setAutopilotBusy(true);
    setGalleryAutopilotOn(enabled);
    setAutopilotNotice(null);
    try {
      const res = await saveAutopilot({ data: { enabled, lang, ...(planOnly !== undefined ? { planOnly } : {}) } });
      if (!res.ok) {
        setGalleryAutopilotOn(!enabled);
        if ("locked" in res && res.locked) setAutopilotUnlocked(false);
        setAutopilotNotice(res.error ?? t.backings.autopilotSaveError);
        return;
      }
      applyAutopilotResult(res);
      if (enabled && planOnly !== undefined) setAutopilotPlanOnly(planOnly);
      void refresh(false);
    } catch (e) {
      console.error("save autopilot failed", e);
      setGalleryAutopilotOn(!enabled);
      setAutopilotNotice(t.backings.autopilotSaveError);
    } finally {
      setAutopilotBusy(false);
    }
  };

  /** «Публиковать сам» (1.470): пишет сервер; ошибка - возвращаем как было и показываем причину. */
  const changeAutopilotPublish = (next: boolean) => {
    const prev = autopilotPublish;
    setAutopilotPublishBusy(true);
    setAutopilotPublishState((s) => ({ ...s, publish: next }));
    void writeAutopilotPublish({ data: { publish: next } })
      .then((res) => {
        if (!res.ok) throw new Error("save failed");
        setAutopilotPublishState({ publish: res.publish, missing: res.missing });
        void refresh(false);
      })
      .catch(() => {
        setAutopilotPublishState(prev);
        toast.error(t.backings.autopilotPublishError);
      })
      .finally(() => setAutopilotPublishBusy(false));
  };
  const changeAutopilotGenerateCover = (next: boolean) => {
    const prev = autopilotFlags.generateCover;
    setAutopilotGenerateCoverBusy(true);
    setAutopilotFlagsState((f) => ({ ...f, generateCover: next }));
    void writeAutopilotFlags({ data: { generateCover: next } })
      .then((res) => {
        if (!res.ok) throw new Error("save failed");
        setAutopilotFlagsState((f) => ({ ...f, generateCover: res.generateCover }));
      })
      .catch(() => {
        setAutopilotFlagsState((f) => ({ ...f, generateCover: prev }));
        toast.error(t.backings.autopilotGenerateCoverError);
      })
      .finally(() => setAutopilotGenerateCoverBusy(false));
  };

  /** «Делать все подложки на автопилоте»: запоминаем в профиле и сразу включаем «Сделать со всеми подложками». Сборку не запускает. */
  const changeAutoBackings = (next: boolean) => {
    const prev = autopilotFlags.acceptBackings;
    setAutoBackingsBusy(true);
    setAutopilotFlagsState((f) => ({ ...f, acceptBackings: next }));
    backingStore.setUseAllBackings(next);
    void writeAutopilotFlags({ data: { acceptBackings: next } })
      .then((res) => {
        if (!res.ok) throw new Error("save failed");
        setAutopilotFlagsState((f) => ({ ...f, acceptBackings: res.acceptBackings }));
      })
      .catch(() => {
        setAutopilotFlagsState((f) => ({ ...f, acceptBackings: prev }));
        backingStore.setUseAllBackings(prev);
        toast.error(t.workshopFlow.autoBackingsError);
      })
      .finally(() => setAutoBackingsBusy(false));
  };
  // Сохранённый выбор: «все подложки на автопилоте» включён - «Сделать со всеми подложками» применяется само после загрузки.
  useEffect(() => {
    if (autopilotFlags.acceptBackings) backingStore.setUseAllBackings(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autopilotFlags.acceptBackings]);

  const autopilotPanel = galleryAutopilotPersistable
    ? {
        enabled: galleryAutopilot && autopilotUnlocked,
        locked: !autopilotUnlocked,
        available: true,
        tomorrowReady,
        tomorrowNeeded,
        shortage: autopilotShortage,
        backingsCount: autopilotBackingsCount,
        funnelOnly: autopilotFunnelOnly,
        // Демо израсходовано: автопилот включён, но собирать не будет, пока нет подписки.
        waitingForPlan: paymentRequired && plan !== "active",
        busy: autopilotBusy,
        notice: autopilotNotice,
        planOnly: autopilotPlanOnly,
        publish: autopilotPublish.publish,
        publishMissing: autopilotPublish.missing,
        publishBusy: autopilotPublishBusy,
        generateCover: autopilotFlags.generateCover,
        generateCoverBusy: autopilotGenerateCoverBusy,
        onToggle: (enabled: boolean) => void changeAutopilot(enabled),
      }
    : undefined;

  useEffect(() => {
    if (backingStore.lastAutopilot) applyAutopilotResult(backingStore.lastAutopilot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backingStore.lastAutopilot]);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  useEffect(() => stopTimer, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const target = settingsLinkSection(params.get("settings"));
    // ?section=modules - снова отдельный раздел «Модули».
    if (!target) return;
    openSettings.current = true;
    setSettingsFocus(target);
    setSettingsOpen(true);
    params.delete("settings");
    const token = params.get(VERIFY_PARAM);
    if (token && isEmailTokenShape(token)) setVerifyToken(token);
    params.delete(VERIFY_PARAM);
    const rest = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
  }, []);

  useEffect(() => {
    setStudioKind(parseStudioKind(window.location.search));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const allowed = resolveStudioKind(studioKind, canSeeTrendAndExpertReels(shown.admin));
    if (allowed === studioKind) return;
    setStudioKind(allowed);
    const next = studioSearch(window.location.search, allowed);
    window.history.replaceState({}, "", window.location.pathname + next);
  }, [loaded, shown.admin, studioKind]);

  const changeStudioKind = (kind: StudioKind) => {
    const allowed = resolveStudioKind(kind, canSeeTrendAndExpertReels(shown.admin));
    setStudioKind(allowed);
    // Вкладка внутри «Цеха»: сам «Цех» тоже записываем в адрес, чтобы обновление вернуло его.
    const next = cabinetSectionSearch(studioSearch(window.location.search, allowed), "studio");
    window.history.replaceState({}, "", window.location.pathname + next);
  };

  /**
   * Пришёл по реферальной ссылке: привязываем новый аккаунт к коду (один раз).
   * Пока миграции 0087 нет (unavailable) - код остаётся и попробуем при следующем входе.
   */
  useEffect(() => {
    const code = pendingRefCode();
    if (!code) return;
    void claimRef({ data: { code, device: browserDeviceId() } })
      .then((res) => {
        if (res.status !== "unavailable") forgetRefCode();
      })
      .catch(() => undefined);
  }, [claimRef]);

  // XR-GROWTH-013: привязываем источник первого визита к новому аккаунту один раз.
  const bindFunnel = useServerFn(bindFunnelAttribution);
  useEffect(() => {
    if (isFirstTouchBound()) return;
    const ft = readFirstTouch();
    const lang = document.documentElement.lang === "en" ? "en" : "ru";
    void bindFunnel({ data: { ...(ft ?? {}), lang: ft?.lang ?? lang } })
      .then((res) => {
        if (res.status !== "unavailable") markFirstTouchBound();
      })
      .catch(() => undefined);
  }, [bindFunnel]);

  const networkName = (id: SocialNetworkId) =>
    id === "facebook"
      ? t.calendar.networkFacebook
      : id === "tiktok"
        ? t.calendar.networkTiktok
        : t.calendar.networkInstagram;

  /** Понятный текст ошибки подключения по коду Zernio. */
  const connectErrorText = (id: SocialNetworkId, code: string): string => {
    const e = t.socials.connectErrors;
    if (code === "multi_paid") return t.socials.multiPaid;
    const kind = connectErrorKind(code);
    if (kind === "duplicate")
      return id === "facebook" ? e.duplicateFacebook : e.duplicate(networkName(id));
    if (kind === "limit") return e.limit;
    if (kind === "cancelled") return e.cancelled;
    if (kind === "mismatch") return e.mismatch;
    if (kind === "no_pages") return e.noPages;
    if (kind === "personal") return e.personal;
    return e.generic(networkName(id));
  };

  /** Возврат с OAuth (Instagram или Facebook): разбираем адрес и сразу чистим его, в том числе одноразовые токены. */
  useEffect(() => {
    const search = window.location.search;
    const pick = parseConnectSelect(search);
    const ret = parseConnectReturn(search);
    if (!pick && !ret) return;
    const cleaned = stripConnectParams(search);
    // Вход начат во вкладке Zernio (?ig=modules) или прямо в чате OKI (?ig=chat): возвращаем туда же.
    const fromModules = (pick?.from ?? ret?.from) === "modules";
    const fromChat = (pick?.from ?? ret?.from) === "chat";
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + cabinetSectionSearch(cleaned, fromChat && !pick ? "chat" : "zernio"),
    );
    if (ret && fromModules) {
      setModulesReturn({
        platform: ret.platform as ZernioLivePlatform,
        username: ret.ok ? ret.username : "",
        ok: ret.ok,
        token: {},
        error: ret.ok ? null : connectErrorText(ret.platform, ret.error),
      });
    }
    if (pick) {
      connectPickRef.current = pick;
      setConnectPick(pick);
      setBillingView(false);
      setScreen("zernio");
      setProfileFocus(pick.platform === "facebook" ? "facebook" : "instagram");
      setConnectPages([]);
      setConnectPagesError(null);
      setConnectPagesLoading(true);
      patchSocial(pick.platform, { busy: true, error: null, errorText: null });
      void listConnectOptions({
        data: {
          platform: pick.platform,
          profileId: pick.profileId,
          tempToken: pick.tempToken,
          ...(pick.connectToken ? { connectToken: pick.connectToken } : {}),
        },
      })
        .then((res) => {
          if (!res.ok) {
            const text =
              res.error === "no_pages"
                ? connectErrorText(pick.platform, "no_facebook_pages")
                : res.error === "mismatch"
                  ? connectErrorText(pick.platform, "account_mismatch")
                  : res.error === "expired"
                    ? t.socials.connectErrors.expired
                    : connectErrorText(pick.platform, "generic");
            patchSocial(pick.platform, { busy: false, error: "connect", errorText: text });
            setConnectPick(null);
            connectPickRef.current = null;
            setConnectPagesLoading(false);
            return;
          }
          if (res.pages.length === 0) {
            patchSocial(pick.platform, {
              busy: false,
              error: "connect",
              errorText: t.socials.connectErrors.noPages,
            });
            setConnectPick(null);
            connectPickRef.current = null;
            setConnectPagesLoading(false);
            return;
          }
          setConnectPages(res.pages);
          setConnectPagesLoading(false);
          patchSocial(pick.platform, { busy: false });
        })
        .catch(() => {
          patchSocial(pick.platform, {
            busy: false,
            error: "connect",
            errorText: t.socials.connectErrors.expired,
          });
          setConnectPick(null);
          connectPickRef.current = null;
          setConnectPagesLoading(false);
        });
      return;
    }
    if (!ret) return;
    igReturnRef.current = ret;
    setIgReturn(ret);
    const id: SocialNetworkId = ret.platform;
    if (id === "instagram") musicFreshRef.current = true;
    if (!ret.ok) {
      const kind = connectErrorKind(ret.error);
      // «Уже подключён» (например, тот же Instagram через вход Facebook) или повтор кода:
      // аккаунт уже в профиле Zernio - возвращаем локальную связь, если он там один.
      if (kind === "duplicate" || ret.error === "code_already_redeemed") {
        patchSocial(id, { busy: true });
        if (id === "tiktok") {
          patchSocial(id, {
            busy: false,
            error: "connect",
            errorText: connectErrorText(id, ret.error),
          });
          return;
        }
        void relinkAccount({ data: { platform: id } })
          .then((res) => {
            if (res.ok) {
              if (id === "facebook") setFacebook({ pageName: res.name });
              else setInstagram({ username: res.name });
            }
            // Связь вернули - перечитываем список аккаунтов, чтобы он не остался пустым.
            if (res.ok) void readSocialLinks().then(applySocialLinks).catch(() => undefined);
            patchSocial(id, {
              busy: false,
              error: ret.error === "code_already_redeemed" && res.ok ? null : "connect",
              errorText:
                ret.error === "code_already_redeemed" && res.ok
                  ? null
                  : connectErrorText(id, ret.error),
            });
          })
          .catch(() =>
            patchSocial(id, {
              busy: false,
              error: "connect",
              errorText: connectErrorText(id, ret.error),
            }),
          );
        return;
      }
      patchSocial(id, { error: "connect", errorText: connectErrorText(id, ret.error) });
      return;
    }
    patchSocial(id, { busy: true, error: null, errorText: null });
    if (id === "facebook") {
      void finishFbConnect({ data: { accountId: ret.accountId } })
        .then((res) => {
          if (!res.ok) return patchSocial(id, { busy: false, error: "connect", errorText: null });
          setFacebook({ pageName: res.pageName });
          patchSocial(id, { busy: false });
        })
        .catch(() => patchSocial(id, { busy: false, error: "connect", errorText: null }));
      return;
    }
    const reloadAccounts = () =>
      void readSocialLinks()
        .then((links) => {
          setInstagram(links.instagram);
          setTiktok(links.tiktok);
          setSocialAccounts(links.accounts ?? []);
        })
        .catch(() => undefined);
    if (id === "tiktok") {
      void finishTtConnect({ data: { accountId: ret.accountId } })
        .then((res) => {
          if (!res.ok)
            return patchSocial(id, {
              busy: false,
              error: "connect",
              errorText: res.error === "multi_paid" ? t.socials.multiPaid : null,
            });
          reloadAccounts();
          patchSocial(id, { busy: false });
        })
        .catch(() => patchSocial(id, { busy: false, error: "connect", errorText: null }));
      return;
    }
    // Из «Настроек профиля» (или старых адресов «Календаря»/«Студии»): нишу не трогаем, только сохраняем аккаунт.
    void finishConnect({ data: { accountId: ret.accountId, infer: false } })
      .then((res) => {
        if (!res.ok)
          return patchSocial(id, {
            busy: false,
            error: "connect",
            errorText: res.error === "multi_paid" ? t.socials.multiPaid : null,
          });
        reloadAccounts();
        patchSocial(id, { busy: false });
      })
      .catch(() => patchSocial(id, { busy: false, error: "connect", errorText: null }));
    // patchSocial/connectErrorText берут только стабильные setState и словарь.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    finishConnect,
    finishFbConnect,
    finishTtConnect,
    readSocialLinks,
    relinkAccount,
    listConnectOptions,
  ]);

  /**
   * «Подключить» Instagram или Facebook: OAuth Zernio открываем в новой вкладке
   * (вкладка открывается сразу по клику), если браузер не дал - в этой же.
   */
  const connectNetwork = async (
    platform: "instagram" | "facebook" | "tiktok",
    from: ConnectFrom = "profile",
    loginMethod: "instagram" | "facebook" = "instagram",
    /** «Подключить ещё» (0046): ещё один аккаунт той же сети. */
    another = false,
  ) => {
    patchSocial(platform, { busy: true, error: null, errorText: null });
    try {
      const mode = await openConnectTab(async () => {
        const res = await startConnect({
          data: { origin: window.location.origin, from, loginMethod, platform, another },
        });
        if (!res.ok) throw new Error(res.error);
        return res.url;
      }, window);
      if (mode === "tab") {
        connectPendingRef.current = true;
        patchSocial(platform, { busy: false });
      }
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "no_key" && requestSocialConnectSetup({ platform, from, loginMethod, another })) {
        patchSocial(platform, { busy: false, error: null, errorText: null });
        return;
      }
      patchSocial(platform, {
        busy: false,
        error: "connect",
        errorText:
          code === "no_key"
            ? SOCIAL_CONNECT_SETUP_RU
            : code === "limit"
            ? t.socials.connectErrors.limit
            : code === "multi_paid"
              ? t.socials.multiPaid
              : null,
      });
    }
  };
  useEffect(() => {
    if (!loaded) return;
    refreshDisconnected();
    const onVisible = () => {
      if (document.visibilityState !== "hidden") refreshDisconnected();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [loaded, refreshDisconnected]);

  const reconnectDisconnected = (item: DisconnectedBannerItem) => {
    if (item.platform === "tiktok" || item.platform === "facebook") void connectNetwork(item.platform, "profile");
    else void connectNetwork("instagram", "profile");
  };

  const connectInstagram = (
    from: ConnectFrom = "profile",
    loginMethod: "instagram" | "facebook" = "instagram",
  ) => connectNetwork("instagram", from, loginMethod);

  /** Вернулись на вкладку после подключения в новой вкладке: свежие статусы и проба музыки без кеша. */
  useEffect(() => {
    let last = 0;
    const onBack = () => {
      if (document.visibilityState === "hidden" || !connectPendingRef.current) return;
      const now = Date.now();
      if (now - last < 3000) return;
      last = now;
      void readSocialLinks()
        .then((links) => {
          setInstagram(links.instagram);
          setTiktok(links.tiktok);
          setFacebook(links.facebook);
          setSocialAccounts(links.accounts ?? []);
          musicFreshRef.current = true;
          setMusicProbeTick((n) => n + 1);
          setSocialStatus((prev) => {
            const next = { ...prev };
            for (const id of ["instagram", "facebook", "tiktok"] as const) {
              const connectedNow =
                id === "instagram"
                  ? links.instagram
                  : id === "tiktok"
                    ? links.tiktok
                    : links.facebook;
              if (connectedNow && next[id]?.error === "connect")
                next[id] = { busy: false, error: null, errorText: null };
            }
            return next;
          });
        })
        .catch(() => undefined);
    };
    window.addEventListener("focus", onBack);
    document.addEventListener("visibilitychange", onBack);
    return () => {
      window.removeEventListener("focus", onBack);
      document.removeEventListener("visibilitychange", onBack);
    };
  }, [readSocialLinks]);

  /** Музыка в окне «Опубликовать»: каталог Instagram и переподключение через Facebook. */
  const musicApi = useMemo<InstagramMusicApi>(
    () => ({
      search: (q: string) => findMusic({ data: { q } }),
      reconnectFacebook: () => void connectInstagram("profile", "facebook"),
    }),
    // connectInstagram пересоздаётся на каждом рендере, но берёт только стабильные setState/serverFn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [findMusic],
  );

  useEffect(() => {
    let alive = true;
    readReelsMode()
      .then((res) => {
        if (!alive) return;
        setReelsSetting(res.setting);
        setReelsEditable(res.editable);
      })
      .catch(() => alive && setReelsEditable(false));
    return () => {
      alive = false;
    };
  }, [readReelsMode]);

  useEffect(() => {
    let alive = true;
    readAutopilotMusic()
      .then((res) => {
        if (!alive) return;
        setAutopilotMusic(res.setting);
        setAutopilotMusicEditable(res.editable);
      })
      .catch(() => alive && setAutopilotMusicEditable(false));
    return () => {
      alive = false;
    };
  }, [readAutopilotMusic]);

  useEffect(() => {
    let alive = true;
    readAutopilotReelType()
      .then((res) => {
        if (!alive) return;
        setAutopilotReelType(res.type);
        setAutopilotReelTypeEditable(res.editable);
      })
      .catch(() => alive && setAutopilotReelTypeEditable(false));
    return () => {
      alive = false;
    };
  }, [readAutopilotReelType]);

  const autopilotReelTypeApi = useMemo<AutopilotReelTypeApi>(
    () => ({
      value: autopilotReelType,
      editable: autopilotReelTypeEditable === true,
      save: async (next) => {
        const res = await writeAutopilotReelType({ data: { type: next } });
        if (res.ok) setAutopilotReelType(next);
        return res;
      },
    }),
    [autopilotReelType, autopilotReelTypeEditable, writeAutopilotReelType],
  );

  const reelsModeApi = useMemo<InstagramReelsModeApi>(
    () => ({
      value: reelsSetting,
      editable: reelsEditable === true,
      save: async (next) => {
        const res = await writeReelsMode({ data: next });
        if (res.ok) setReelsSetting(next);
        return res;
      },
    }),
    [reelsSetting, reelsEditable, writeReelsMode],
  );

  const autopilotMusicApi = useMemo(
    () => ({
      value: autopilotMusic,
      editable: autopilotMusicEditable === true,
      save: async (next: AutopilotMusicSetting) => {
        const res = await writeAutopilotMusic({ data: next });
        if (res.ok) setAutopilotMusic(next);
        return res;
      },
      catalog: musicApi,
      needFacebook: igMusicAccess === "needs_facebook",
      tiktokConnected: Boolean(tiktok),
    }),
    [autopilotMusic, autopilotMusicEditable, writeAutopilotMusic, musicApi, igMusicAccess, tiktok],
  );

  const instagramUsername = instagram?.username ?? "";
  useEffect(() => {
    if (!instagramUsername) {
      setIgMusicAccess(null);
      return;
    }
    const storage = typeof window === "undefined" ? null : window.sessionStorage;
    const fresh = musicFreshRef.current;
    musicFreshRef.current = false;
    const cached = fresh ? null : readCachedMusicAccess(storage, instagramUsername);
    if (cached) {
      setIgMusicAccess(cached);
      return;
    }
    let alive = true;
    void readMusicAccess({ data: { fresh } })
      .then((res) => {
        writeCachedMusicAccess(storage, instagramUsername, res.access);
        if (alive) setIgMusicAccess(res.access);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [instagramUsername, readMusicAccess, musicProbeTick]);

  /** «Отключить» (после подтверждения в «Соцсетях»): отключаем в Zernio, потом локально. */
  const disconnectNetwork = async (id: SocialNetworkId) => {
    patchSocial(id, { busy: true, error: null, errorText: null });
    try {
      const res = await stopSocial({ data: { platform: id } });
      if (!res.ok) {
        patchSocial(id, { busy: false, error: "disconnect", errorText: res.error });
        return;
      }
      if (id === "instagram") setInstagram(null);
      else if (id === "facebook") setFacebook(null);
      else setTiktok(null);
      patchSocial(id, { busy: false });
    } catch {
      patchSocial(id, { busy: false, error: "disconnect", errorText: null });
    }
  };

  /** «Отключить» в «Разборе аккаунта»: тот же серверный механизм, что в «Соцсетях», затем обновляем списки аккаунтов. */
  const disconnectAnalysisAccount = useCallback(
    async (accountId: string): Promise<{ ok: boolean }> => {
      try {
        const res = await stopSocial({ data: { platform: "instagram", accountId } });
        if (!res.ok) return { ok: false };
        const links = await readSocialLinks();
        setInstagram(links.instagram);
        setTiktok(links.tiktok);
        setSocialAccounts(links.accounts ?? []);
        return { ok: true };
      } catch {
        return { ok: false };
      }
    },
    [stopSocial, readSocialLinks],
  );
  /** «Отключить» один из нескольких аккаунтов Instagram или TikTok. */
  const disconnectAccount = async (platform: MultiAccountPlatform, accountId: string) => {
    setAccountBusy(accountId);
    patchSocial(platform, { error: null, errorText: null });
    try {
      const res = await stopSocial({ data: { platform, accountId } });
      if (!res.ok) {
        patchSocial(platform, { busy: false, error: "disconnect", errorText: res.error });
        return;
      }
      const links = await readSocialLinks();
      setInstagram(links.instagram);
      setTiktok(links.tiktok);
      setSocialAccounts(links.accounts ?? []);
    } catch {
      patchSocial(platform, { busy: false, error: "disconnect", errorText: null });
    } finally {
      setAccountBusy(null);
    }
  };

  /**
   * Экран «Аккаунты» (1.474): TikTok, подключённый в профиле Zernio самого пользователя,
   * мог не попасть в кабинет. Дописываем недостающие TikTok (только чтение в Zernio, свой ключ)
   * и перечитываем список. Instagram здесь не трогаем.
   */
  const syncTiktok = useServerFn(syncTiktokAccounts);
  const [tiktokForeign, setTiktokForeign] = useState(false);
  useEffect(() => {
    if (!loaded || screen !== "zernio") return;
    let alive = true;
    void syncTiktok()
      .then(async (res) => {
        if (!alive) return;
        setTiktokForeign(Boolean(res.foreign));
        // Список перечитываем всегда: он мог устареть после возврата с подключения.
        applySocialLinks(await readSocialLinks());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, screen, modulesReturn]);

  const applySocialLinks = (links: {
    instagram: { username: string } | null;
    tiktok: { username: string } | null;
    facebook: { pageName: string } | null;
    accounts?: SocialAccountItem[];
  }) => {
    setInstagram(links.instagram);
    setTiktok(links.tiktok);
    setFacebook(links.facebook);
    setSocialAccounts(links.accounts ?? []);
  };

  /** Модуль Zernio в «Модули»: те же аккаунты и те же серверные подключение и отключение, что в «Социальных сетях». */
  const zernioModuleConnect = async (
    platform: ZernioLivePlatform,
    another: boolean,
  ): Promise<ZernioLiveResult> => {
    if (platform !== "instagram" && !autopostActive) {
      openSubscription();
      return { ok: false, error: null };
    }
    try {
      const mode = await openConnectTab(async () => {
        const res = await startConnect({
          data: {
            origin: window.location.origin,
            from: "modules",
            loginMethod: "instagram",
            platform,
            another,
          },
        });
        if (!res.ok) throw new Error(res.error);
        return res.url;
      }, window);
      if (mode === "tab") connectPendingRef.current = true;
      return { ok: true };
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "multi_paid") return { ok: false, error: t.socials.multiPaid };
      if (code === "no_key") {
        const opened = requestSocialConnectSetup({ platform, from: "modules", loginMethod: "instagram", another });
        return { ok: false, error: opened ? null : SOCIAL_CONNECT_SETUP_RU };
      }
      if (code === "limit") return { ok: false, error: t.socials.connectErrors.limit };
      return { ok: false, error: null };
    }
  };

  /** Подключение Instagram, TikTok и Facebook прямо из карточки в чате OKI (без перехода в другой раздел). */
  const chatConnectSocial = async (
    platform: "instagram" | "facebook" | "tiktok",
    another: boolean,
  ): Promise<{ ok: boolean; error?: string | null; requiresSubscription?: boolean; needsSetup?: boolean }> => {
    if (platform !== "instagram" && !autopostActive) {
      openSubscriptionOverlay();
      return { ok: false, requiresSubscription: true };
    }
    try {
      const mode = await openConnectTab(async () => {
        const res = await startConnect({
          data: {
            origin: window.location.origin,
            from: "chat",
            loginMethod: "instagram",
            platform,
            another,
          },
        });
        if (!res.ok) throw new Error(res.error);
        return res.url;
      }, window);
      if (mode === "tab") connectPendingRef.current = true;
      return { ok: true };
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "multi_paid") return { ok: false, error: t.socials.multiPaid };
      if (code === "no_key")
        return {
          ok: false,
          needsSetup: true,
          error: lang === "en" ? SOCIAL_CONNECT_SETUP_EN : SOCIAL_CONNECT_SETUP_RU,
        };
      if (code === "limit") return { ok: false, error: t.socials.connectErrors.limit };
      return {
        ok: false,
        error:
          lang === "en"
            ? "Could not open the login window. Try again."
            : "Не удалось открыть окно входа. Попробуй ещё раз.",
      };
    }
  };

    const zernioModuleDisconnect = async (account: ZernioLiveAccount): Promise<ZernioLiveResult> => {
    const legacy = account.id.startsWith("legacy:");
    try {
      const res = await stopSocial({
        data: {
          platform: account.platform,
          ...(account.platform !== "facebook" && !legacy ? { accountId: account.id } : {}),
        },
      });
      if (!res.ok) return { ok: false, error: res.error };
      applySocialLinks(await readSocialLinks());
      return { ok: true };
    } catch {
      return { ok: false, error: null };
    }
  };


  /** Автопилот публикует (или нет) в этот аккаунт. */
  const toggleAccountAutopilot = async (accountId: string, on: boolean) => {
    const before = socialAccounts;
    setSocialAccounts((prev) =>
      prev.map((item) => (item.id === accountId ? { ...item, autopilot: on } : item)),
    );
    setAccountBusy(accountId);
    try {
      const res = await writeAccountAutopilot({ data: { accountId, on } });
      if (!res.ok) setSocialAccounts(before);
    } catch {
      setSocialAccounts(before);
    } finally {
      setAccountBusy(null);
    }
  };

  /** Возврат с оплаты доплаты за аккаунт: статус меняет вебхук, несколько раз обновляем состояние. */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("addon");
    if (!result) return;
    params.delete("addon");
    const rest = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
    if (result !== "success") return;
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      void refreshRef.current?.(false);
      if (tries >= 8) clearInterval(id);
    }, 4000);
    return () => clearInterval(id);
  }, []);

  /** Возврат со страницы оплаты: подписку открывает вебхук, поэтому ждём его. */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("payment");
    if (!result) return;
    params.delete("payment");
    const rest = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (rest ? `?${rest}` : ""));
    if (result === "failed") {
      setPayment("failed");
      return;
    }
    if (result !== "success") return;
    setPayment("checking");
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      void currentPlan().then((next) => {
        if (next === "active") {
          setPlan("active");
          setPaymentRequired(false);
          setPayment("ok");
          clearInterval(id);
          // Подтягиваем свежее состояние: лимит демо снят, можно собирать дальше.
          void refreshRef.current?.(false);
        } else if (tries >= 15) {
          setPayment("stuck");
          clearInterval(id);
        }
      });
    }, 2000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    void Promise.all([currentPlan(), currentEmail()]).then(([p, mail]) => {
      if (!alive) return;
      setPlan(p);
      setEmail(mail);
    });
    return () => {
      alive = false;
    };
  }, []);

  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;

  // Заставка держится, пока кабинет не готов целиком: данные кабинета, первая лента чата и
  // отрисовка. Снимаем через два кадра, чтобы содержимое уже было на экране.
  useLayoutEffect(() => {
    holdBoot();
    return () => releaseBoot();
  }, []);
  const bootContentReady =
    loadError ||
    (loaded && screen !== "onboard" && screen !== "settings" && (screen !== "chat" || chatReady));
  useEffect(() => {
    if (!bootContentReady) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => releaseBoot());
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [bootContentReady]);

  // Листы и диалог монтируем после первого открытия: их чанки не грузятся вместе с «Цехом».
  const settingsSeen = useEverTrue(settingsOpen);
  const supportSeen = useEverTrue(supportOpen);
  const autopilotSheetSeen = useEverTrue(autopilotSheet);
  const directionSeen = useEverTrue(directionOpen);
  /** Когда кабинет последний раз просил расстановку календаря (браузер; сервер ограничивает частоту сам). */
  const lastPlanAt = useRef(0);
  const runCalendarPlanRef = useRef<((force: boolean) => Promise<void>) | null>(null);
  runCalendarPlanRef.current = async (force: boolean) => {
    const now = Date.now();
    if (!force && now - lastPlanAt.current < CALENDAR_PLAN_CLIENT_MIN_MS) return;
    lastPlanAt.current = now;
    try {
      const res = await planCalendar({ data: { force } });
      if (res.changed) void refreshRef.current?.(false);
    } catch {
      // Сбой расстановки не мешает кабинету: воркер повторит её сам (autopilot-refill).
    }
  };
  /** После «Подтвердить» и «В план»: сначала расстановка и постановка в публикацию, потом свежее состояние. */
  const planThenRefresh = async () => {
    await runCalendarPlanRef.current?.(true);
    await refreshRef.current?.(false);
  };
  const loadedRef = useRef(false);
  loadedRef.current = loaded;
  /** Ниша, кодовое слово и бриф из состояния кабинета: то, что уже есть в кабинете, не перетираем. */
  const applyBriefFrom = (st: {
    niche: string | null;
    nicheSubtype: string | null;
    codeWord: string | null;
    codeWordReward: string;
    codeWordMode: Brief["codeWordMode"];
    brief: { about: string; site: string; product: string; audience: string; tone: "ty" | "vy"; notes: string[] };
  }) => {
    if (isNicheId(st.niche)) {
      const savedNiche = st.niche;
      setBrief((b) =>
        b.niche ? b : { ...b, niche: savedNiche, nicheSubtype: st.nicheSubtype ?? "" },
      );
    }
    if (st.codeWord) setBrief((b) => ({ ...b, codeWord: b.codeWord || st.codeWord! }));
    if (st.codeWordReward)
      setBrief((b) => ({ ...b, codeWordReward: b.codeWordReward || st.codeWordReward }));
    // Бриф из онбординга (0013): то, что уже есть в кабинете, не перетираем.
    setBrief((b) => ({
      ...b,
      codeWordMode: st.codeWordMode,
      about: b.about || st.brief.about,
      site: b.site || st.brief.site,
      product: b.product || st.brief.product,
      audience: b.audience || st.brief.audience,
      tone: b.about || b.product ? b.tone : st.brief.tone,
      notes: b.notes.length ? b.notes : st.brief.notes,
    }));
  };

  /**
   * Ниша, статусы партий и готовые ролики из базы. pickScreen — выбрать экран по
   * статусу: в работе → «queued», есть готовая → «done», иначе загрузка или онбординг.
   */
  const refresh = useCallback(
    async (pickScreen: boolean) => {
      setRefreshing(true);
      const fullPromise = loadState();
      const sessionPromise = supabase.auth.getSession();
      let fullDone = false;
      let earlyPicked = false;
      // Первый показ «Цеха» - по лёгкому состоянию (профиль, тариф, партии), полное догружается следом.
      // Только для обычного входа: прямые ссылки на разделы, возврат из соцсети и настройки ждут полное состояние.
      const search = window.location.search;
      const plainEntry =
        pickScreen &&
        !loadedRef.current &&
        !igReturnRef.current &&
        !connectPickRef.current &&
        !openSettings.current &&
        !parseCalendarDay(search) &&
        !parseCabinetSection(search) &&
        !isRemovedSection(search) &&
        !wantsSubscriptionBlock(search, window.location.hash);
      const earlyPromise = plainEntry
        ? loadWorkshopState()
            .then(async (ws) => {
              if (fullDone) return;
              const session = await sessionPromise;
              if (fullDone) return;
              userIdRef.current = session.data.session?.user.id ?? null;
              setPlan(ws.plan);
              setFeatures(ws.features ?? NO_FEATURES);
              setBatch(ws.readyBatch);
              setLatest(ws.batch);
              setPaymentRequired(ws.paymentRequired);
              setDemoRemaining(ws.remainingDemoVideos);
              setQueue(ws.queue);
              setActiveBatches(ws.activeBatches);
              setBatchStatuses(ws.batchStatuses ?? {});
              setAutopostActive(ws.autopostActive);
              setSubscriptionExpiresAt(ws.subscriptionExpiresAt);
              setSubscriptionAutoRenewCancelled(Boolean(ws.subscriptionAutoRenewCancelled));
              setSubscriptionTier(ws.subscriptionTier ?? null);
              setPostingSlots(ws.postingSlots);
              setPostingSlotsEditable(ws.postingSlotsEditable);
              setApprovalPersistable(Boolean(ws.approvalPersistable));
              setAutoApproveOn(Boolean(ws.autoApprove));
              setWorkshopWaitingHint(ws.workshopWaiting ?? 0);
              setLoadError(false);
              applyBriefFrom(ws);
              const fresh =
                !ws.niche && !ws.batch && !ws.readyBatch && ws.activeBatches.length === 0;
              // Открытие сайта (1.664): и новый, и вернувшийся пользователь на базовом /cabinet попадает в чат OKI («Новый чат»),
              // а не в «Разбор аккаунта».
              void fresh;
              setScreen("chat");
              window.history.replaceState(
                window.history.state,
                "",
                okiChatSectionUrl(window.location.pathname, window.location.search),
              );
              earlyPicked = true;
              setLoaded(true);
            })
            .catch(() => undefined)
        : null;
      try {
        let st: Awaited<typeof fullPromise>;
        let session: Awaited<typeof sessionPromise>;
        try {
          [st, session] = await Promise.all([fullPromise, sessionPromise]);
        } finally {
          fullDone = true;
        }
        // Лёгкое состояние, пришедшее позже полного, уже ничего не применит (fullDone).
        void earlyPromise;
        userIdRef.current = session.data.session?.user.id ?? null;
        setWorkshopWaitingHint(null);
        setPlan(st.plan);
        setFeatures(st.features ?? NO_FEATURES);
        setBatch(st.readyBatch);
        setLatest(st.batch);
        setOutputs(st.outputs);
        setTotalOutputs(st.totalOutputs);
        setReadyReels(st.readyReels ?? 0);
        setPaymentRequired(st.paymentRequired);
        setDemoRemaining(st.remainingDemoVideos);
        setQueue(st.queue);
        setActiveBatches(st.activeBatches);
        setBatchStatuses(st.batchStatuses ?? {});
        setInstagram(st.instagram);
        setTiktok(st.tiktok);
        setFacebook(st.facebook);
        setAutopostActive(st.autopostActive);
        setAddons(st.addons ?? { enforced: false, accounts: {}, byAccount: {} });
        setSocialAccounts(st.socialAccounts ?? []);
        setSocialAccountsPersistable(Boolean(st.socialAccountsPersistable));
        setSubscriptionExpiresAt(st.subscriptionExpiresAt);
        setSubscriptionAutoRenewCancelled(Boolean(st.subscriptionAutoRenewCancelled));
        setSubscriptionTier(st.subscriptionTier ?? null);
        setCalendarItems(st.calendar);
        setPostingSlots(st.postingSlots);
        setPostingSlotsEditable(st.postingSlotsEditable);
        setCalendarCaptionEditable(st.calendarCaptionEditable);
        setApprovalPersistable(Boolean(st.approvalPersistable));
        setAutoApproveOn(Boolean(st.autoApprove));
        setCalendarRewardEditable(st.calendarRewardEditable);
        setGalleryAutopilotOn(Boolean(st.galleryAutopilot));
        setGalleryAutopilotPersistable(Boolean(st.galleryAutopilotPersistable));
        void readAutopilotFlags()
          .then((f) => setAutopilotFlagsState(f))
          .catch(() => undefined);
        void readAutopilotPlanOnly()
          .then((f) => setAutopilotPlanOnly(f.planOnly))
          .catch(() => undefined);
        void readAutopilotPublish()
          .then((f) => setAutopilotPublishState(f))
          .catch(() => undefined);
        setAutopilotUnlocked(Boolean(st.autopilotUnlocked));
        setTomorrowReady(st.tomorrowReady ?? 0);
        setTomorrowNeeded(st.tomorrowNeeded ?? 0);
        setAutopilotShortage((st.autopilotShortage ?? 0) > 0);
        setAutopilotBackingsCount(typeof st.autopilotBackingsCount === "number" ? st.autopilotBackingsCount : undefined);
        setAutopilotFunnelOnly(Boolean(st.autopilotFunnelOnly));
        setAutopilotPending(Boolean(st.autopilotPending));
        setLoadError(false);
        applyBriefFrom(st);
        const ig =
          igReturnRef.current ??
          (connectPickRef.current
            ? {
                from: connectPickRef.current.from,
                ok: true as const,
                platform: connectPickRef.current.platform,
                accountId: "pending",
                username: "",
              }
            : null);
        const savedFunnel = pickScreen ? readFunnel(storage(), userIdRef.current) : null;
        const funnelCtx = {
          activeBatches: st.activeBatches.length,
          readyId: st.readyBatch?.id ?? null,
          latestId: st.batch?.id ?? null,
          latestStatus: st.batch?.status ?? null,
        };
        if (pickScreen && ig) {
          // Только что вернулись с Instagram: воронка, если она не пройдена, иначе раздел Instagram в «Профиле».
          // Пока ждём выбор страницы, воронку не открываем.
          igReturnRef.current = null;
          const selecting = Boolean(connectPickRef.current);
          void selecting;
          setBillingView(false);
          if (ig.from === "modules") {
            setScreen("zernio");
          } else {
            setScreen("zernio");
            setProfileFocus(ig.platform === "facebook" ? "facebook" : "instagram");
          }
        } else if (pickScreen && !openSettings.current && !earlyPicked) {
          // Прямая ссылка на день календаря: открываем «Календарь», если кабинет уже не пустой.
          const openDay = parseCalendarDay(window.location.search);
          const openSectionParam = parseCabinetSection(window.location.search);
          const enterFunnel = shouldEnterFunnel({
            saved: savedFunnel,
            niche: st.niche,
            hasBatch: Boolean(st.batch || st.readyBatch || st.activeBatches.length),
          });
          const canOpenCabinet = Boolean(
            st.niche || st.batch || st.readyBatch || st.calendar.length || st.activeBatches.length,
          );
          // Начатая старая воронка (подложки, хуки, сборка) - продолжаем её. Новый пользователь - сразу в чат:
          // знакомство, хуки, ролики живут там. Старый ?section=subscription открывает блок в «Социальных сетях».
          const funnelStarted = Boolean(
            savedFunnel &&
            (savedFunnel.paths.length > 0 ||
              (savedFunnel.step !== "niche" && savedFunnel.step !== "backings")),
          );
          void enterFunnel;
          void funnelStarted;
          if (openDay && canOpenCabinet && (!openSectionParam || openSectionParam === "mediaplan")) {
            // День медиаплана открываем, только если адрес не указывает на другой раздел.
            // Раньше ?day=, оставшийся от открытого дня, при обновлении перекрывал ?section=chat и т.п. - открывался «Медиаплан».
            setLibraryTab("calendar");
            setScreen("calendar");
          } else if (openSectionParam === "mediaplan" || openSectionParam === "content") {
            // ?section=mediaplan (и старый ?section=calendar) или ?section=library: раздел открывается и у нового пользователя - с пустым состоянием.
            setLibraryTab(openSectionParam === "mediaplan" ? "calendar" : "ready");
            setScreen("calendar");
          } else if (openSectionParam === "studio") {
            // ?section=production (вкладка «Производство» в «Моём контенте», бывший «Цех»): после обновления открываем её и новому пользователю.
            // Старые ?section=studio | workshop | ceh ведут туда же, адрес меняем на ?section=production.
            // «Контент-завод» убран: старая ссылка ?section=production | studio | workshop | ceh | factory открывает чат OKI.
            setScreen("chat");
            window.history.replaceState(
              window.history.state,
              "",
              okiChatSectionUrl(window.location.pathname, window.location.search),
            );
          } else if (isMovedAdminSection(openSectionParam)) {
            // «Работа агентов» переехала в админ-панель: админу - /admin?tab=agents, остальным «Цех».
            if (st.features?.admin) {
              window.location.replace(ADMIN_AGENTS_PATH);
              return;
            }
            setScreen("chat");
            window.history.replaceState(
              window.history.state,
              "",
              okiChatSectionUrl(window.location.pathname, window.location.search),
            );
          } else if (isRemovedSection(window.location.search)) {
            // Старая ссылка на «Режимы»: раздела нет, открываем чат OKI и убираем параметр из адреса.
            setScreen("chat");
            window.history.replaceState(
              window.history.state,
              "",
              okiChatSectionUrl(window.location.pathname, window.location.search),
            );
          } else if (wantsSubscriptionBlock(window.location.search, window.location.hash)) {
            // Старый ?section=subscription или якорь #subscription-plan: блок тарифа в «Социальных сетях».
            setScreen("socials");
            setBillingView(true);
            setSubscriptionFocus(true);
            window.history.replaceState(
              window.history.state,
              "",
              subscriptionBlockUrl(window.location.pathname, window.location.search),
            );
          } else if (openSectionParam) {
            // ?section=chat, ?section=referral - отдельный раздел кабинета.
            // Старые ?section=niche / direction уже разобраны как unpack.
            if (openSectionParam !== "billing") setScreen(openSectionParam);
            if (isLegacyNicheSectionParam(window.location.search)) {
              window.history.replaceState(
                window.history.state,
                "",
                unpackSectionUrl(window.location.pathname, window.location.search),
              );
            }
          }
          // Обычный вход без раздела в адресе - всегда чат OKI (главный экран кабинета).
          else {
            setScreen("chat");
            window.history.replaceState(
              window.history.state,
              "",
              okiChatSectionUrl(window.location.pathname, window.location.search),
            );
          }
        }
        openSettings.current = false;
        setLoaded(true);
        // Слоты, перенос пропущенных и постановку в публикацию загрузка больше не делает: просим их в фоне.
        void runCalendarPlanRef.current?.(false);
      } catch (e) {
        // Цех уже показан по лёгкому состоянию: ошибку полного покажем так же, как раньше.
        console.error("cabinet state failed", e);
        setLoadError(true);
      } finally {
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadState, loadWorkshopState],
  );

  /** «Цех» показан: остальные разделы подгружаем заранее, когда браузер свободен. */
  useEffect(() => {
    if (!loaded) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preloadCabinetSections, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(preloadCabinetSections, 2000);
    return () => window.clearTimeout(id);
  }, [loaded]);

  /** Ролики чата: читаем один раз после входа, дальше пишем при каждом изменении. */
  useEffect(() => {
    if (!loaded || chatJobsLoaded.current) return;
    chatJobsLoaded.current = true;
    const saved = readChatJobs(storage(), userIdRef.current);
    if (saved.length)
      setChatJobs((cur) => [...saved, ...cur.filter((j) => !saved.some((s) => s.key === j.key))]);
  }, [loaded]);
  useEffect(() => {
    if (!chatJobsLoaded.current) return;
    writeChatJobs(storage(), userIdRef.current, chatJobs);
  }, [chatJobs]);

  /** Шаг воронки пишем сразу: перезагрузка и возврат с Instagram продолжают с него. */
  useEffect(() => {
    if (!loaded || screen !== "onboard") return;
    writeFunnel(storage(), userIdRef.current, funnel);
  }, [loaded, screen, funnel]);

  /** Воронка пройдена: запись убираем, дальше обычный кабинет («Календарь» с готовыми роликами). */
  const finishFunnel = () => {
    clearFunnel(storage(), userIdRef.current);
    setFunnel(FUNNEL_START);
    setIgReturn(null);
    // После воронки - «Мой контент» (бывшая «Библиотека»).
    setLibraryTab("ready");
    go("calendar", "ready");
    window.scrollTo({ top: 0 });
  };

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  /** Статус ключа Zernio читаем после загрузки кабинета. */
  useEffect(() => {
    if (!loaded) return;
    let off = false;
    void readZernioKey()
      .then((st) => {
        if (!off) setZernioKeyStatus(st);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  /** Открыли «Настройки профиля» на разделе (Instagram, тариф, аккаунт) — прокручиваем к нему. */
  useEffect(() => {
    if (!loaded || screen !== "zernio" || !profileFocus) return;
    setProfileFocus(null);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  }, [loaded, screen, profileFocus]);

  /** Старый адрес «Подписка» или кнопка оплаты: прокручиваем к блоку тарифа в «Социальных сетях». */
  useEffect(() => {
    if (!loaded || screen !== "socials" || !subscriptionFocus) return;
    setSubscriptionFocus(false);
    requestAnimationFrame(() =>
      document.getElementById(SUBSCRIPTION_ANCHOR)?.scrollIntoView({ block: "start" }),
    );
  }, [loaded, screen, subscriptionFocus]);

  /** Прокрутка к разделу настроек теперь внутри листа CabinetSettingsSheet. */

  /** На экране очереди обновление само переключает на готовые ролики. */
  const refreshAuto = useCallback(() => void refresh(false), [refresh]);
  /** Ролик из чата OKI собран и подтверждён - сразу обновляем «Мой контент». */
  useEffect(() => {
    const onContent = () => void refresh(false);
    window.addEventListener("xreels:content-changed", onContent);
    return () => window.removeEventListener("xreels:content-changed", onContent);
  }, [refresh]);

  /**
   * Пока есть партии в работе, раз в 15 секунд спрашиваем только их статусы (запасной путь к realtime).
   * Полное состояние кабинета тяжёлое, поэтому перечитываем его, лишь когда статус какой-то партии поменялся.
   */
  const hasActive = activeBatches.length > 0;
  const batchStatusesRef = useRef(batchStatuses);
  batchStatusesRef.current = batchStatuses;
  const reachActive = activeBatches.filter((b) => b.kind === "reach");
  const reachInWork = Math.max(reachActive.length, optimisticReach);
  const reachProcessing = reachActive.filter((b) => b.status === "processing").length;
  useEffect(() => {
    if (!hasActive) return;
    let running = false;
    const id = setInterval(() => {
      if (running) return;
      running = true;
      void loadBatchStatuses()
        .then((res) => {
          if (!res.ok || batchStatusesChanged(batchStatusesRef.current, res.statuses)) refreshAuto();
        })
        .catch(() => refreshAuto())
        .finally(() => {
          running = false;
        });
    }, 15000);
    return () => clearInterval(id);
  }, [hasActive, refreshAuto, loadBatchStatuses]);

  /** Есть ролики, чьи публикации ещё не завершены: их статусы сверяются в фоне, не мешая загрузке кабинета. */
  const hasPendingPublications = useMemo(() => {
    const pending = (item: { publishStatus: string; publications?: { status: string }[] }) =>
      isPendingPublishState(item.publishStatus) ||
      Boolean(item.publications?.some((p) => isPendingPublishState(p.status)));
    return calendarItems.some(pending) || outputs.some(pending);
  }, [calendarItems, outputs]);
  usePublicationSync({
    enabled: loaded,
    hasPending: hasPendingPublications,
    sync: () => syncPublications(),
    onChanged: () => void refreshRef.current?.(false),
  });

  /** Очередь опустела, а готовая партия есть: ролик собрался - показываем его сам, без нажатий (раньше обновление уводило в чат). */
  useEffect(() => {
    if (loaded && screen === "queued" && !hasActive && batch) setScreen("done");
  }, [loaded, screen, hasActive, batch]);

  useEffect(() => {
    setReachWave((prev) => nextReachWaveTotal(prev, reachInWork));
  }, [reachInWork]);

  useEffect(() => {
    if (reachActive.length >= optimisticReach) setOptimisticReach(0);
  }, [reachActive.length, optimisticReach]);

  /** Realtime: воркер меняет статус партии — кабинет обновляется сразу. */
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let alive = true;
    void getAuthUser(supabase).then(({ data }) => {
      if (!alive || !data.user) return;
      channel = supabase
        .channel(`reel-batches-${data.user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "reel_batches",
            filter: `user_id=eq.${data.user.id}`,
          },
          () => refreshAuto(),
        )
        .subscribe();
    });
    return () => {
      alive = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refreshAuto]);

  /** Бриф в профиль: направление и всё, что нужно генерации хуков следующих партий. */
  const persistBrief = (
    b: Pick<
      Brief,
      "niche" | "nicheSubtype" | "product" | "audience" | "tone" | "about" | "site" | "notes"
    >,
  ) => {
    void storeBrief({
      data: {
        niche: b.niche || null,
        nicheSubtype: cleanSubtype(b.niche, b.nicheSubtype),
        about: b.about.slice(0, 600),
        site: b.site.slice(0, 300),
        product: b.product.slice(0, 200),
        audience: b.audience.slice(0, 200),
        tone: b.tone,
        notes: b.notes.slice(0, 5).map((n) => n.slice(0, 300)),
      },
    }).catch(() => undefined);
  };

  /** Кодовое слово и режим выбраны при создании партии — запоминаем в профиле. */
  const persistCodeWord = (patch: Pick<Brief, "codeWord" | "codeWordMode" | "codeWordReward">) => {
    const codeWord = patch.codeWordMode === "none" ? "" : normalizeCodeWord(patch.codeWord);
    const codeWordReward = patch.codeWordReward ?? brief.codeWordReward;
    patchBrief({ codeWord, codeWordMode: patch.codeWordMode, codeWordReward });
    void storeCodeWord({
      data: {
        ...(codeWord ? { codeWord } : {}),
        mode: patch.codeWordMode,
        reward: codeWordReward,
      },
    }).catch(() => undefined);
  };

  /** tab - вкладка экрана "calendar": «Медиаплан» (calendar) или «Мой контент»; без неё - текущая. */
  const go = (next: Screen, tab?: LibraryTab, opts?: { billing?: boolean }) => {
    // «Назад» со вкладки подключения аккаунтов: запоминаем, откуда пришли (см. lib/zernio-back).
    const zernioFromSettings = zernioFromSettingsRef.current;
    zernioFromSettingsRef.current = false;
    const enteringZernio =
      typeof window !== "undefined" &&
      (next === "zernio" || (next === "socials" && !opts?.billing)) &&
      screenRef.current !== "zernio";
    if (enteringZernio) rememberZernioOrigin(window.history, zernioFromSettings);
    if (next === "agent") {
      if (typeof window !== "undefined") window.location.assign(ADMIN_AGENTS_PATH);
      return;
    }
    // Старый экран «Ниша» больше не открывается: сразу «Распаковка».
    if (next === "niche") next = "unpack";
    // «Распаковки» как раздела больше нет (1.458): её место занял «Разбор аккаунта».
    if (next === "unpack") next = "analysis";
    // «Социальные сети» из настроек убраны: подключение сетей - во вкладке Zernio. «socials» остался только как экран «Оплата и подписка».
    if (next === "socials" && !opts?.billing) next = "zernio";
    stopTimer();
    setScreen(next);
    if (typeof window === "undefined") return;
    const section: CabinetSection | null =
      next === "referral" ||
      next === "history" ||
      next === "stats" ||
      next === "chat" ||
      next === "keywords" ||
      next === "socials" ||
      next === "mcp" ||
      next === "modules" ||
      next === "trends" ||
      next === "analysis" ||
      next === "zernio"
        ? next === "socials"
          ? "billing"
          : next
        : next === "calendar"
          ? (tab ?? libraryTab) === "calendar"
            ? "mediaplan"
            : "content"
          : isReelsScreen(next)
            ? "studio"
            : null;
    // Уходим из дня медиаплана в другой раздел: ?day= убираем, иначе обновление снова откроет «Медиаплан».
    const baseSearch =
      section === "mediaplan"
        ? window.location.search
        : calendarDaySearch(window.location.search, null);
    const nextUrl = window.location.pathname + cabinetSectionSearch(baseSearch, section);
    // Якорь #subscription-plan - старый признак «Оплаты»: при переходе в раздел он больше не нужен.
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (current !== nextUrl) {
      window.history.pushState(nextCabinetState(window.history.state, { screen: next }), "", nextUrl);
    }
    if (enteringZernio) commitZernioOrigin();
    else if (next !== "zernio" && !(next === "socials" && opts?.billing)) clearZernioBackMark();
  };

  /** «Пригласи друга»: отдельный раздел ?section=referral, кнопка под тумблером автопилота. */
  /** «История генераций»: отдельный раздел ?section=history, из меню профиля и из баланса кредитов. */
  const openGenerationHistory = () => {
    setBillingView(false);
    go("history");
    window.scrollTo({ top: 0 });
  };
  const openGenerationHistoryRef = useRef(openGenerationHistory);
  openGenerationHistoryRef.current = openGenerationHistory;
  useEffect(() => {
    const onOpen = () => openGenerationHistoryRef.current();
    window.addEventListener(OPEN_GENERATION_HISTORY_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_GENERATION_HISTORY_EVENT, onOpen);
  }, []);

  const openReferral = () => {
    go("referral");
    window.scrollTo({ top: 0 });
  };

  /** «Полная распаковка» (только с подпиской): отдельный раздел ?section=unpack. */
  /** Без подписки «Разбор аккаунта» открывает заглушку (сервер всё равно проверяет доступ сам). */
  const analysisPaid = analysisEntry({ plan, admin: Boolean(shown.admin) }) === "open";
  const [analysisPaywall, setAnalysisPaywall] = useState(false);
  /** Прежняя «Распаковка» / «Память» (1.458): все входы ведут в «Разбор аккаунта». */
  const openUnpack = () => {
    setChatUnpackGate(false);
    if (!analysisPaid) {
      setAnalysisPaywall(true);
      return;
    }
    go("analysis");
    window.scrollTo({ top: 0 });
  };

  /** Старые ссылки на распаковку ведут в «Цех»: направление задаётся там. */
  const openExpressUnpack = () => {
    setRenewing(false);
    go("start");
    window.scrollTo({ top: 0 });
  };

  /** «Подписка» (тариф и оплата): блок в «Социальных сетях», старый ?section=subscription ведёт сюда. */
  const openSubscription = () => {
    setBillingView(true);
    setSubscriptionFocus(true);
    // «Оплата и подписка» - свой адрес ?section=billing и свой шаг в истории.
    go("socials", undefined, { billing: true });
  };

  const openSubscriptionOverlay = () => {
    setBillingView(true);
    setBillingOverlay(true);
  };
  useEffect(() => {
    installCreditsAutoSync();
    const onOpen = () => openSubscriptionOverlay();
    window.addEventListener(OPEN_SUBSCRIPTION_SCREEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUBSCRIPTION_SCREEN_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closeSubscriptionOverlay = () => {
    setBillingOverlay(false);
    setBillingView(false);
  };
  useEffect(() => {
    if (!billingOverlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBillingOverlay(false);
        setBillingView(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [billingOverlay]);

  // Карточка тарифа вместо ошибки просит открыть «Подписку» (событие, чтобы не тащить колбэк через все экраны).
  const openSubscriptionRef = useRef(openSubscription);
  openSubscriptionRef.current = openSubscription;
  useEffect(() => {
    const onOpenPlan = (e: Event) => {
      e.preventDefault();
      openSubscriptionRef.current();
      window.scrollTo({ top: 0 });
    };
    window.addEventListener(OPEN_PLAN_EVENT, onOpenPlan);
    return () => window.removeEventListener(OPEN_PLAN_EVENT, onOpenPlan);
  }, []);

  /** «Профиль» сразу на нужном разделе: из «Студии» и «Моего контента». "plan" - это экран «Подписка». */
  const openProfile = (section: ProfileTarget | null = null) => {
    if (section === "plan") return openSubscription();
    if (section === "autopilot") {
      return;
    }
    if (section === "niche") {
      openUnpack();
      return;
    }
    if (section && SOCIAL_SECTIONS.includes(section)) {
      setProfileFocus(section);
      setBillingView(false);
      go("zernio");
      return;
    }
    setSettingsFocus(null);
    setSettingsOpen(true);
    if (section) setProfileFocus(section);
    else window.scrollTo({ top: 0 });
  };

  const startReadyUpload = useRef<(() => void) | null>(null);

  /** «Аккаунт» (язык, почта, пароль, документы): из меню кружка в шапке. */
  const openSupportChat = () => {
    setSettingsOpen(false);
    setSupportOpen(true);
  };

  const openAccountSettings = () => {
    setChangelogOpen(false);
    setSettingsFocus(null);
    setSettingsOpen(true);
  };

  /** История обновлений: из пункта версии в меню аккаунта. */
  const openChangelog = () => {
    setChangelogOpen(true);
    setSettingsOpen(true);
  };

  /** «Студия» в меню: сперва то, что уже есть — партии в работе или готовые ролики. */
  const openSection = (next: Screen) => {
    // Пункт «Мой контент» в меню всегда открывает вкладку «Все».
    if (next === "calendar") {
      setLibraryTab("ready");
      return go("calendar", "ready");
    }
    // Сборка в работе не закрывает «Цех»: прогресс - плашка сверху, заготовки доступны.
    if (next === "start" && screen !== "queued" && screen !== "done") {
      if (batch && !activeBatches.length) return go("done");
    }
    go(next);
  };

  /** Монтаж партии: прогресс идёт сам и переключает экран на готовую партию. */
  const runMagic = () => {
    stopTimer();
    setProgress(0);
    setScreen("magic");
    timer.current = setInterval(() => {
      setProgress((prev) => {
        const next = prev + PROGRESS_STEP;
        if (next >= 100) {
          stopTimer();
          setScreen("done");
          return 100;
        }
        return next;
      });
    }, PROGRESS_TICK);
  };

  const patchBrief = (patch: Partial<Brief>) => setBrief((b) => ({ ...b, ...patch }));

  /** Статус в меню рядом с профилем: то же состояние автопилота, что и в «Медиаплане» (не пункт меню). */
  const menuAutopilotOn = Boolean(autopilotPanel?.enabled && !autopilotPanel?.locked);
  const autopilotSupply = autopilotPanel ? evaluateAutopilotSupply(autopilotPanel) : null;
  const menuAutopilotWarning = Boolean(menuAutopilotOn && autopilotSupply?.warning);
  const menuAutopilotWarningLabel =
    autopilotSupply?.missingBackings || autopilotSupply?.lowBackings
      ? t.subStatus.autopilotWarningBackings
      : t.subStatus.autopilotWarningContent;
  const handleAutopilotBackingsUploaded = (count: number) => {
    setAutopilotBackingsCount((prev) => (prev ?? 0) + count);
    void loadState()
      .then((st) => {
        if (typeof st.autopilotBackingsCount === "number") setAutopilotBackingsCount(st.autopilotBackingsCount);
      })
      .catch(() => undefined);
  };
  // Подложки загрузили в разделе «Подложки» - сразу пересчитываем запас автопилота.
  const backingsUploadedRef = useRef(handleAutopilotBackingsUploaded);
  backingsUploadedRef.current = handleAutopilotBackingsUploaded;
  useEffect(() => onBackingsChanged((n) => backingsUploadedRef.current(n)), []);
  const openOverlaysFromAutopilot = () => {
    setMyContentOverlays(true);
    setLibraryTab("ready");
    go("calendar", "ready");
    window.scrollTo({ top: 0 });
  };
  const openMediaplanFromMenu = () => {
    setLibraryTab("calendar");
    go("calendar", "calendar");
    window.scrollTo({ top: 0 });
  };
  const openAutopilotModal = () => {
    if (autopilotPanel) {
      setAutopilotSheet(true);
      return;
    }
    openMediaplanFromMenu();
  };

  /** Ссылки в ответах помощника: открыть раздел меню без перезагрузки страницы. */
  const openChatSection = (id: ChatSectionId) => {
    // «Контент-завод» убран: старая ссылка на него остаётся в чате OKI.
    if (id === "studio") go("chat");
    else if (id === "content") {
      setLibraryTab("ready");
      go("calendar", "ready");
    } else if (id === "mediaplan") {
      setLibraryTab("calendar");
      go("calendar", "calendar");
    } else if (id === "stats") go("stats");
    else if (id === "socials") {
      // Старая ссылка на «Социальные сети»: подключение сетей теперь во вкладке Zernio.
      setBillingView(false);
      go("zernio");
    }
    else if (id === "keywords") go("keywords");
    else if (id === "mcp") go("mcp");
    else if (id === "trends") go("trends");
    else if (id === "modules") openModulesSection();
    else if (id === "subscription") {
      openSubscription();
      return;
    }
    else if (id === "referral") openReferral();
    else if (id === "unpack") openUnpack();
    else go("chat");
    window.scrollTo({ top: 0 });
  };



  /** Карточки «Возможностей» под чатом: редактор вида в «Моём контенте» или экран модуля. Генерацию не запускают. */
  const openCapability = (route: CapabilityRoute) => {
    if (route.type === "kind") {
      openProduction();
      if (isProductionKindOpen(route.kind, legacyProductionAccess, yapingAccess)) setProductionView(route.kind);
    } else if (route.type === "module") {
      const q = new URLSearchParams(window.location.search);
      if (legacyProductionAccess) q.set("module", route.module);
      else q.delete("module");
      window.history.replaceState(window.history.state, "", window.location.pathname + "?" + q.toString());
      openModulesSection();
    }
    window.scrollTo({ top: 0 });
  };

  /** Экран подписки («Аккаунт» → «Оплата и подписка»): тот же элемент и в разделе, и поверх «Чата». */
  const renderProfileSettings = () => (
    <Suspense fallback={<SectionLoading />}><ProfileSettings
                          part="socials"
                          billingOnly={billingView}
                          {...(autopilotPanel
                            ? {
                                autopilot: {
                                  ...autopilotPanel,
                                  onUploadMore: () => {
                                    changeStudioKind(DEFAULT_STUDIO_KIND);
                                    openSection("start");
                                  },
                                },
                              }
                            : {})}
                          brief={brief}
                          onBriefChange={patchBrief}
                          onBriefSave={() => persistBrief(brief)}
                          username={instagram?.username ?? ""}
                          tiktokUsername={tiktok?.username ?? ""}
                          autopostActive={autopostActive}
                          onOpenPlan={openSubscription}
                          igBusy={igBusy}
                          igError={igError}
                          igErrorText={socialStatus.instagram?.errorText ?? null}
                          onConnect={() => void connectInstagram("profile")}
                          igMusicAccess={igMusicAccess}
                          onReconnectFacebook={() => void connectInstagram("profile", "facebook")}
                          onDisconnect={() => void disconnectNetwork("instagram")}
                          addonsEnforced={addons.enforced}
                          igAddon={addonState("instagram")}
                          tiktok={{
                            username: tiktok?.username ?? "",
                            busy: Boolean(socialStatus.tiktok?.busy),
                            error: socialStatus.tiktok?.error ?? null,
                            errorText: socialStatus.tiktok?.errorText ?? null,
                            onConnect: () => void connectNetwork("tiktok"),
                            connectEnabled: autopostActive,
                            onDisconnect: () => void disconnectNetwork("tiktok"),
                            ...(addonState("tiktok") ? { addon: addonState("tiktok")! } : {}),
                          }}
                          multi={multiAccounts}
                          facebook={{
                            username: facebook?.pageName ?? "",
                            busy: Boolean(socialStatus.facebook?.busy),
                            error: socialStatus.facebook?.error ?? null,
                            errorText: socialStatus.facebook?.errorText ?? null,
                            onConnect: () => void connectNetwork("facebook"),
                            onDisconnect: () => void disconnectNetwork("facebook"),
                            connectEnabled: autopostActive,
                            ...(addonState("facebook") ? { addon: addonState("facebook")! } : {}),
                          }}
                          subscription={{
                            plan: plan === "active" ? "active" : "demo",
                            subscriptionTier: effectiveSubscriptionTier,
                            subscriptionExpiresAt,
                            autoRenewCancelled: subscriptionAutoRenewCancelled,
                            onAutoRenewCancelled: () => setSubscriptionAutoRenewCancelled(true),
                            onRenew: () => setRenewing(true),
                            renewing,
                            email,
                            total,
                          }}
                        /></Suspense>  );

  const activePeriod = PERIODS.find((p) => p.id === period) ?? PERIODS[1];
  const { total, hooks } = batchSize(activePeriod);
  /** Сколько роликов человек получит на руки: в демо — три. */
  const delivered = plan === "active" ? total : Math.min(DEMO_REELS, total);
  const nicheLabel = nicheDisplayLabel(t, brief.niche, brief.nicheSubtype) ?? t.page.nicheNone;
  /** Новая партия заблокирована до оплаты. Сервер и база проверяют то же самое. */
  const locked = paymentRequired && plan !== "active";
  const showTrendExpert = canSeeTrendAndExpertReels(shown.admin);
  // Пока флаги не загрузились, не сбрасываем ?studio=reach|expert: иначе админ потеряет глубокую ссылку.
  const resolvedStudioKind = resolveStudioKind(studioKind, !loaded || showTrendExpert);
  // «Охватные» (трендовые) ролики живут в отдельном пункте «В тренде», не во вкладке «Производство» (1.437).
  const effectiveStudioKind: StudioKind = resolvedStudioKind === "reach" ||
    (resolvedStudioKind === "cuts" && !legacyProductionAccess) ? "regular" : resolvedStudioKind;
  /** Экрана «Собираем ролики» вместо «Цеха» больше нет: прогресс - плашка BuildProgressStrip, «Цех» остаётся рабочим. */
  useEffect(() => {
    if (loaded && screen === "queued" && effectiveStudioKind === "regular")
      setScreen(batch && !activeBatches.length ? "done" : "start");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, screen, effectiveStudioKind]);
  const studioTabs = visibleStudioKinds(showTrendExpert).filter((kind) => kind !== "reach" && (kind !== "cuts" || legacyProductionAccess));
  /** Новая сборка в «Студии» закрыта до полной распаковки. «Нарезка видео» от неё не зависит. */
  const studioGated =
    unpackBlocked && effectiveStudioKind !== "cuts" && (screen === "start" || screen === "hooks");
  /** «Цех» с шагами 1-2-3: подложки → заготовки → сборка. Подложки тогда живут внутри блока, не сверху. */
  /** Вход в «Цех»: сетка продуктов вместо шагов, пока продукт не выбран (1.166). */
  /** Сколько роликов ждут проверки: метка на вкладке «С подложкой». */
  const loadYapingProductionAccess = useServerFn(getYapingProductionAccess);
  useEffect(() => {
    const userId = userIdRef.current;
    if (!loaded || !userId || viewAsActive || (realPlan !== "active" && !features.admin)) return;
    if (!isReelsScreen(screen) && screen !== "chat") return;
    let current = true;
    void loadYapingProductionAccess()
      .then((access) => {
        if (current && userIdRef.current === userId) setProductionEntitlement({ userId, ...access });
      })
      .catch(() => {
        // Сбой сети не закрывает открытый суфлёр: оставляем последний известный доступ.
        if (current && userIdRef.current === userId) setProductionEntitlement((prev) => (prev?.userId === userId ? prev : null));
      });
    return () => { current = false; };
  }, [loaded, screen, realPlan, features.admin, viewAsActive, loadYapingProductionAccess]);
  const workshopWaitingCount =
    workshopWaitingHint ??
    calendarItems.filter((it) => it.approved === false && it.kind === "regular" && Boolean(it.url)).length;
  const workshopEntry =
    effectiveStudioKind === "regular" &&
    loaded &&
    !cabinetClosed &&
    (screen === "start" || screen === "done");
  /** «Производство» без выбранного вида: сетка «Что создаём?» вместо шагов (1.438). Нарезка и прочие экраны - сразу шаги. */
  // Убранный «Контент-завод» («Что создаём?») больше не рисуется никогда: вместо сетки - чат OKI (эффект ниже).
  const productionGrid = false;
  const factoryGridRequested =
    loaded && !cabinetClosed && screen === "start" && (productionView === "grid" ||
      (isEditorKind(productionView) && !isProductionKindOpen(productionView, legacyProductionAccess, yapingAccess)));
  /** Открытый редактор в «Производстве», включая телесуфлёр. */
  const productionEditor =
    effectiveStudioKind === "regular" && loaded && !cabinetClosed && screen === "start" && isEditorKind(productionView) &&
      isProductionKindOpen(productionView, legacyProductionAccess, yapingAccess)
      ? productionView
      : null;
  // И на «start», и на «done» (после сборки «Цех» открывается экраном «done»).
  useEffect(() => {
    if (!factoryGridRequested) return;
    setScreen("chat");
    window.history.replaceState(
      window.history.state,
      "",
      okiChatSectionUrl(window.location.pathname, window.location.search),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [factoryGridRequested]);
  const workshopOn =
    effectiveStudioKind === "regular" &&
    loaded &&
    !studioGated &&
    !cabinetClosed &&
    (screen === "start" || screen === "done");
  /** Спиннер у пункта «Цех»: первичная загрузка списка, загрузка файлов, чтение заготовок и сборка. Работает на любой странице кабинета. */
  const workshopBusy = useHeldFlag(
    (studioSeen && !backingStore.loaded && !backingStore.failed) ||
      backingStore.uploading > 0 ||
      workshopWorking,
  );

  useEffect(() => {
    document.title = screen === "analysis"
      ? `${analysisSectionTitle(analysisPassed, lang)} - xReels`
      : cabinetDocumentTitle(t, screen, libraryTab);
  }, [t, screen, libraryTab, analysisPassed, lang]);

  /** Ушли из «Социальных сетей» - карточку продления больше не держим открытой. */
  useEffect(() => {
    if (screen !== "socials" && renewing) setRenewing(false);
  }, [screen, renewing]);

  /** «Продлить» у даты окончания тарифа - та же оплата подписки, в блоке в «Социальных сетях». */
  const renewSubscription = () => {
    setRenewing(true);
    openSubscription();
  };

  /** «Оплатить автопубликацию - 600 ₽/мес»: своя подписка lava.top на этот аккаунт. */
  const payAddon = async (network: SocialNetworkId, accountId?: string) => {
    const key = accountId ?? network;
    setAddonBusy(key);
    setAddonNotice(null);
    try {
      const res = await addonCheckout({
        data: {
          platform: network,
          currency: lang === "en" ? "USD" : "RUB",
          origin: window.location.origin,
          ...(accountId ? { accountId } : {}),
        },
      });
      if (res.ok && "paymentUrl" in res && res.paymentUrl) {
        window.location.href = res.paymentUrl;
        return;
      }
      if (res.ok) {
        setAddonNotice({
          network: key,
          kind: "ok",
          text: "assigned" in res ? t.addons.assigned : t.addons.already,
        });
        void refreshRef.current?.(false);
      } else {
        setAddonNotice({ network: key, kind: "error", text: t.serverError(res.error) });
      }
    } catch {
      setAddonNotice({
        network: key,
        kind: "error",
        text: t.serverError("Не удалось создать оплату, попробуй ещё раз"),
      });
    }
    setAddonBusy(null);
  };

  const addonState = (network: SocialNetworkId): SocialAddonState | undefined => {
    const access = addons.accounts[network];
    if (!addons.enforced || !access) return undefined;
    return {
      access,
      onPay: () => void payAddon(network),
      busy: addonBusy === network,
      notice:
        addonNotice && addonNotice.network === network
          ? { kind: addonNotice.kind, text: addonNotice.text }
          : null,
    };
  };

  /** Доплата за конкретный аккаунт (несколько аккаунтов одной сети). */
  const addonFor = (
    platform: MultiAccountPlatform,
    accountId: string,
  ): SocialAddonState | undefined => {
    const access = addons.byAccount?.[accountId];
    if (!addons.enforced || !access) return undefined;
    return {
      access,
      onPay: () => void payAddon(platform, accountId),
      busy: addonBusy === accountId,
      notice:
        addonNotice && addonNotice.network === accountId
          ? { kind: addonNotice.kind, text: addonNotice.text }
          : null,
    };
  };

  const multiAccounts: MultiAccountsUi = {
    accounts: socialAccounts,
    canAddMore: plan === "active" && socialAccountsPersistable,
    onConnectMore: (platform) => void connectNetwork(platform, "profile", "instagram", true),
    onDisconnectAccount: (platform, accountId) => void disconnectAccount(platform, accountId),
    onToggleAutopilot: (accountId, on) => void toggleAccountAutopilot(accountId, on),
    addonFor,
    ...(plan !== "active" ? { onUpgrade: openSubscription } : {}),
    busyAccountId: accountBusy,
  };

  const zernioModuleLive: ZernioModuleLive = {
    key: {
      status: zernioKeyStatus ? (zernioKeyStatus.source === "user" ? "set" : "none") : "loading",
      mask: zernioKeyStatus?.mask ?? null,
      save: async (raw) => {
        const res = await storeZernioKey({ data: { key: raw } });
        if (!res.ok) return { ok: false as const, error: res.error };
        setZernioKeyStatus(res.status);
        applySocialLinks(await readSocialLinks());
        return { ok: true as const };
      },
      remove: async () => {
        const res = await dropZernioKey();
        if (res.ok) setZernioKeyStatus({ source: "none", mask: null });
        return res.ok;
      },
    },
    accounts: buildZernioLiveAccounts(socialAccounts, { instagram, tiktok, facebook }).map((a) => {
      if (a.platform === "facebook") return a;
      const addon = a.id.startsWith("legacy:") ? addonState(a.platform) : addonFor(a.platform, a.id);
      return addon ? { ...a, addon } : a;
    }),
    openTab: () => {
      // Карточка модуля аккаунтов в разделе «Модули»: «назад» вернёт в «Модули» по истории.
      setSettingsOpen(false);
      go("zernio");
      window.scrollTo({ top: 0 });
    },
    toggleAutopilot: (account, on) => void toggleAccountAutopilot(account.id, on),
    busyAccountId: accountBusy,
    connect: zernioModuleConnect,
    disconnect: zernioModuleDisconnect,
    refresh: async () => applySocialLinks(await readSocialLinks()),
    locked: { tiktok: !autopostActive, facebook: !autopostActive },
    onUpgrade: () => openSubscription(),
    returned: modulesReturn
      ? {
          platform: modulesReturn.platform,
          username: modulesReturn.username,
          ok: modulesReturn.ok,
          token: modulesReturn.token,
        }
      : null,
    tiktokForeign,
    returnError:
      modulesReturn?.error ??
      (modulesReturn?.ok && socialStatus[modulesReturn.platform]?.error === "connect"
        ? (socialStatus[modulesReturn.platform]?.errorText ?? null)
        : null),
    busy:
      Boolean(socialStatus.instagram?.busy) ||
      Boolean(socialStatus.tiktok?.busy) ||
      Boolean(socialStatus.facebook?.busy),
  };

  const publishAccessUi: PublishAccessUi = {
    ...addons,
    socialAccounts,
    onOpenAddons: (network) => openProfile(network),
  };

  /** Публикация одного ролика: карточка «Медиаплана» («Опубликовать сейчас»). «Подтвердить» в «Цехе» не публикует. */
  const publishOne = async ({
    id,
    batchId,
    platforms,
    accountIds,
    mode,
    music,
    reels,
  }: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    accountIds?: string[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting | { mode: "trial" | "feed"; graduation: InstagramReelsSetting["graduation"] };
  }) => {
    const res = await publishReels({
      data: {
        batchId,
        outputIds: [id],
        mode,
        periodDays: 7,
        platforms,
        ...(accountIds !== undefined ? { accountIds } : {}),
        ...(music ? { music: { audioId: music.audioId, keepVideoSound: music.keepVideoSound } } : {}),
        ...(reels ? { reels } : {}),
      },
    });
    if (res.ok) {
      void refresh(false);
      if (galleryAutopilot) void resumeAutopilot({ data: { lang } }).then(applyAutopilotResult);
    }
    return res.ok ? { ok: true as const } : { ok: false as const, error: res.error };
  };

  /** «Мой контент» и «Медиаплан» видят только подтверждённые в «Цехе» ролики (0061). */
  const approvedItems = useMemo(
    () => calendarItems.filter((it) => it.approved !== false),
    [calendarItems],
  );

  const connectedHandles: HandleAccount[] = uniqueHandles([
    ...(instagram?.username
      ? [{ platform: "instagram" as const, username: instagram.username }]
      : []),
    ...(tiktok?.username ? [{ platform: "tiktok" as const, username: tiktok.username }] : []),
    ...(facebook?.pageName ? [{ platform: "facebook" as const, username: facebook.pageName }] : []),
    ...socialAccounts.map((a) => ({
      platform: a.platform as HandleAccount["platform"],
      username: a.username,
    })),
  ]);

  /** Карточка «Открыть в медиаплане» из чата: день медиаплана, один шаг в истории. */
  const openCalendarDay = (day: string | null) => {
    setLibraryTab("calendar");
    stopTimer();
    setScreen("calendar");
    if (typeof window !== "undefined") {
      const search = calendarDaySearch(
        cabinetSectionSearch(window.location.search, "mediaplan"),
        day,
      );
      window.history.pushState({ calendarDay: day }, "", window.location.pathname + search);
    }
  };

  useEffect(() => {
    if (screen === "onboard" || screen === "settings") {
      if (screen === "settings") setSettingsOpen(true);
      go("start");
    }
  }, [screen]);

  /** Назад/вперёд по адресу: раздел из ?section=, старый ?section=subscription открывает блок в «Социальных сетях». */
  useEffect(() => {
    const onPop = () => {
      // Системное «назад»/свайп со вкладки zernio: окно «Мой аккаунт» закрыто, раздел берётся из адреса
      // (старые служебные записи «Мой аккаунт → Модули» теперь ведут в раздел «Модули»).
      if (isSettingsReturnEntry(window.history.state) || parseCabinetSection(window.location.search) === "zernio") {
        setSettingsOpen(false);
      }
      if (isSettingsReturnEntry(window.history.state)) {
        // Старая служебная запись из времён блока «Модули» в «Моём аккаунте»: открываем раздел «Модули».
        setScreen("modules");
        window.history.replaceState(
          window.history.state,
          "",
          window.location.pathname + cabinetSectionSearch(window.location.search, "modules"),
        );
        return;
      }
      const section = parseCabinetSection(window.location.search);
      // Ушли со вкладки zernio по истории: запасная метка возврата больше не нужна.
      if (section !== "zernio" && !isSettingsReturnEntry(window.history.state)) clearZernioBackMark();
      if (wantsSubscriptionBlock(window.location.search, window.location.hash)) {
        setScreen("socials");
        setBillingView(true);
        setSubscriptionFocus(true);
        window.history.replaceState(
          window.history.state,
          "",
          subscriptionBlockUrl(window.location.pathname, window.location.search),
        );
      } else if (isRemovedSection(window.location.search) || section === "studio") {
        // «Контент-завод» и «Режимы» убраны: назад/вперёд по истории ведёт в чат OKI.
        setScreen("chat");
        window.history.replaceState(
          window.history.state,
          "",
          okiChatSectionUrl(window.location.pathname, window.location.search),
        );
      } else if (section === "mediaplan" || section === "content") {
        setLibraryTab(section === "mediaplan" ? "calendar" : "ready");
        setScreen("calendar");
      } else if (isMovedAdminSection(section)) {
        window.location.replace(ADMIN_AGENTS_PATH);
        return;
      } else if (section) {
        if (section === "zernio" || section === "history") setBillingView(false);
        if (section !== "billing") setScreen(section);
        if (isLegacyNicheSectionParam(window.location.search)) {
          window.history.replaceState(
            window.history.state,
            "",
            unpackSectionUrl(window.location.pathname, window.location.search),
          );
        }
      }
      else if (parseCalendarDay(window.location.search)) {
        // Старая ссылка на день календаря без ?section= - это день медиаплана.
        setLibraryTab("calendar");
        setScreen("calendar");
      } else
        setScreen((cur) =>
          cur === "subscription" ||
          cur === "referral" ||
          cur === "history" ||
          cur === "calendar" ||
          cur === "stats" ||
          cur === "unpack" ||
          cur === "chat" ||
          cur === "agent" ||
          cur === "niche" ||
          cur === "keywords" ||
          cur === "socials" ||
          cur === "mcp" ||
          cur === "modules" ||
          cur === "trends" ||
          cur === "analysis" ||
          cur === "zernio"
            ? "chat"
            : cur,
        );
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /** «Чат» в меню: отдельный раздел-помощник (главный экран - «Цех»). */
  const openChat = () => {
    setRenewing(false);
    go("chat");
  };
  const inWorkCount = queue ? queue.queued + queue.processing : 0;
  /** Вкладка «Производство» в «Моём контенте» (бывший «Цех»): шаги сборки, подложки, заготовки. */
  const openProduction = () => {
    setWorkshopDraftFocus(null);
    setContentFilter(undefined);
    setVideoChatId(null);
    setProductionView("grid");
    // Не openSection: с готовой партией он вёл на экран «done», а там сетка видов не показывалась (1.439).
    go("start");
    window.scrollTo({ top: 0 });
  };
  const openVideoChat = (id: string | null) => {
    setWorkshopDraftFocus(null);
    setContentFilter(undefined);
    setVideoChatId(id);
    setProductionView("neural");
    go("start");
    window.scrollTo({ top: 0 });
  };
  const openWorkshopDraft = (draft: WorkshopDraftFocus) => {
    const userId = userIdRef.current;
    if (!userId) return;
    openProduction();
    changeStudioKind(DEFAULT_STUDIO_KIND);
    setProductionView("backing");
    setWorkshopDraftFocus({ ...draft, userId });
  };
  /** Шапка «Моего контента» над производством: вкладка готового контента открывает «Мой контент» с этим фильтром. */
  const pickContentTab = (tab: MyContentTab) => {
    if (tab === "production") return openProduction();
    setContentFilter(tab === "overlays" || tab === "templates" || tab === "avatars" ? "all" : tab);
    setMyContentOverlays(tab === "overlays");
    setLibraryTab("ready");
    go("calendar", "ready");
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (!loaded || screen === "onboard" || guideLoadedRef.current) return;
    guideLoadedRef.current = true;
    let alive = true;
    void import("@/lib/oki-guide.functions")
      .then(({ getOkiGuideStatus, okiGuideAct }) =>
        getOkiGuideStatus().then((res) => {
          if (!alive || !res.ok) return;
          setGuideView(res);
          setShowStartGuideBtn(res.showButton);
          if (res.shouldAutoOpen && screen === "chat") {
            void okiGuideAct({ data: { op: "mark_auto_opened" } })
              .then((r) => {
                if (!alive) return;
                if (r.ok) {
                  setGuideView(r);
                  setShowStartGuideBtn(r.showButton);
                }
                setStartGuideOpen(true);
              })
              .catch(() => {
                if (alive) setStartGuideOpen(true);
              });
          }
        }),
      )
      .catch(() => undefined);
    return () => { alive = false; };
  }, [loaded, screen]);

  const openStartGuide = () => {
    if (screen !== "chat") go("chat");
    setStartGuideOpen(true);
    window.scrollTo({ top: 0 });
  };

  const openNewChat = () => {
    setStartGuideOpen(false);
    // «Новый чат»: новый пустой диалог OKI, прежний остаётся в списке «Твои чаты».
    // Пока диалоги недоступны (миграция не применена) - как раньше: пустой стартовый экран.
    void Promise.resolve()
      .then(() => startOkiConversation())
      .then((res) => {
        if (screen !== "chat") {
          go("chat");
        }
        if (res?.available) notifyOkiConversationChanged({ id: res.activeId, fresh: true });
        else requestNewChat();
        window.scrollTo({ top: 0 });
      })
      .catch(() => {
        if (screen !== "chat") {
          go("chat");
        }
        requestNewChat();
      });
  };
  const myContentActivity = useMyContentActivity();
  const onMyContentScreen = screen === "calendar" && libraryTab !== "calendar";
  const onMediaplanScreen = screen === "calendar" && libraryTab === "calendar";
  // Пока генерация идёт, а пользователь ушёл в другой раздел кабинета - тихо опрашиваем статус,
  // чтобы спиннер в меню сразу сменился синей точкой по готовности.
  useEffect(() => {
    if (!loaded || onMyContentScreen || myContentActivity.generatingIds.size === 0) return;
    let alive = true;
    const poll = () => {
      listGeneratedContent()
        .then((res) => {
          if (alive && res.ok) syncGeneratedItems(res.items.filter((g) => !isCarouselBackground(g)));
        })
        .catch(() => undefined);
    };
    poll();
    const timer = window.setInterval(poll, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [loaded, onMyContentScreen, myContentActivity.generatingIds.size]);

  const sidebarItems: SidebarItem[] = [
    {
      // «Контент-завод» убран из меню: создание контента и шаблоны живут прямо в чатах OKI.
      id: "ready",
      label: t.myContent.readyTab,
      icon: Images,
      active: onMyContentScreen,
      busy: myContentActivity.generatingIds.size > 0,
      dot: myContentActivity.generatingIds.size === 0 && myContentActivity.unseenReadyIds.size > 0,
      dotLabel: t.myContent.newContentAvailable,
      onSelect: () => pickContentTab("all"),
      group: t.nav.production,
    },
    {
      id: "calendar",
      // Сразу после «Моего контента», перед «В тренде».
      label: t.nav.calendar,
      icon: CalendarDays,
      active: screen === "calendar" && libraryTab === "calendar",
      onSelect: () => {
        setLibraryTab("calendar");
        go("calendar", "calendar");
        window.scrollTo({ top: 0 });
      },
      group: t.nav.production,
    },
    {
      // «В тренде» - отдельный пункт: трендовые ролики собирает отдельный сервер, это не локальное производство.
      // Стоит на месте «Медиаплана», «Медиаплан» - сразу после «Моего контента». Раздел в разработке - пометка «Скоро».
      id: "trends",
      label: t.nav.trends,
      icon: TrendingUp,
      active: screen === "trends",
      onSelect: () => {
        go("trends");
        window.scrollTo({ top: 0 });
      },
      group: t.nav.production,
    },
    {
      id: "stats",
      label: t.nav.stats,
      icon: BarChart3,
      active: screen === "stats",
      onSelect: () => {
        go("stats");
        window.scrollTo({ top: 0 });
      },

      group: t.nav.production,
    },
    {
      // «Разбор аккаунта» на месте прежней «Памяти»/распаковки (1.458). id «unpack» оставлен: на него завязаны ссылки OKI и подсказки.
      id: "unpack",
      label: analysisSectionTitle(analysisPassed, t.nav.analysis === "Account analysis" ? "en" : "ru"),
      icon: ScanSearch,
      active: screen === "analysis" || screen === "unpack",
      onSelect: () => openUnpack(),
      group: t.nav.settings,
    },
    {
      id: "keywords",
      label: t.nav.keywords,
      icon: MessageSquareText,
      active: screen === "keywords",
      onSelect: () => {
        go("keywords");
        window.scrollTo({ top: 0 });
      },
      group: t.nav.settings,
    },
    {
      id: "mcp",
      label: t.nav.mcp,
      icon: Plug,
      active: screen === "mcp",
      onSelect: () => {
        go("mcp");
        window.scrollTo({ top: 0 });
      },
      group: t.nav.settings,
    },
    {
      id: "modules",
      label: t.nav.modules,
      icon: Blocks,
      active: screen === "modules" || screen === "zernio",
      onSelect: () => openModulesSection(),
      group: t.nav.settings,
    },
  ];
  const navItems: SidebarItem[] = sidebarItems;

  // Старый раздел «Работа агентов» в кабинете больше не открывается: уводим на админ-панель или в «Цех».
  useEffect(() => {
    if (loaded && screen === "agent") {
      if (features.admin && !viewAsActive) window.location.replace(ADMIN_AGENTS_PATH);
      else go("chat");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, screen, features.admin, viewAsActive]);

  // «Кодовые слова»: слова включённых ботов - метка «бот» на карточках «Календаря».
  const [botWords, setBotWords] = useState<KeywordBotWords>({ words: new Set(), any: false });
  useEffect(() => {
    if (!loaded || (screen !== "calendar" && !isReelsScreen(screen))) return;
    let alive = true;
    keywordBotWords()
      .then((res) => {
        if (alive) setBotWords({ words: new Set(res.words), any: res.any });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [loaded, screen]);

  return (
    <>
    <ZernioModuleLiveContext.Provider value={zernioModuleLive}>
    <KeywordBotWordsContext.Provider value={botWords}>
      <PublishAccessContext.Provider value={publishAccessUi}>
        <ReelsModeDefaultContext.Provider value={reelsEditable ? reelsSetting : null}>
          <ReelsModeApiContext.Provider value={reelsEditable ? reelsModeApi : null}>
            <AutopilotMusicApiContext.Provider
              value={autopilotMusicEditable ? autopilotMusicApi : null}
            >
              <AutopilotReelTypeApiContext.Provider
                value={autopilotReelTypeEditable ? autopilotReelTypeApi : null}
              >
                <div
                  data-testid="cabinet-shell"
                  // Высота - видимая часть экрана над клавиатурой (--vvh), сдвиг (--vvt) - верх видимой области в координатах документа (visualViewport.pageTop), см. visual-viewport.ts.
                  className="absolute inset-x-0 top-[var(--vvt,0px)] flex h-[var(--vvh,100dvh)] max-h-[var(--vvh,100dvh)] flex-col overflow-hidden bg-background text-foreground lg:flex-row"
                >
                  {/* Общая боковая панель кабинета (как у чатов с ИИ): на компьютере слева во всю высоту
          и сворачивается в полосу иконок, на телефоне - шторка по кнопке в левом верхнем углу. */}
                  <CabinetSidebar
                    items={screen === "onboard" || !loaded ? [] : navItems}
                    onBrand={loaded && screen !== "onboard" ? () => openChat() : undefined}
                    onNewChat={loaded && screen !== "onboard" ? () => openNewChat() : undefined}
                    onStartGuide={loaded && screen !== "onboard" ? () => openStartGuide() : undefined}
                    showStartGuide={loaded && screen !== "onboard" && showStartGuideBtn}
                    startGuideActive={screen === "chat" && startGuideOpen}
                    chatList={
                      loaded && screen !== "onboard"
                        ? (after) => (
                            <OkiChatList
                              chatOpen={screen === "chat"}
                              onOpenChat={() => {
                                setStartGuideOpen(false);
                                if (screen !== "chat") go("chat");
                              }}
                              activeVideoChatId={isReelsScreen(screen) && productionView === "neural" ? videoChatId : null}
                              onOpenVideoChat={(id) => openVideoChat(id)}
                              onDeletedVideoChat={(id) => {
                                if (videoChatId === id) setVideoChatId(null);
                              }}
                              onPicked={after}
                            />
                          )
                        : undefined
                    }
                    collapsedFooter={
                      loaded && screen !== "onboard" ? (
                        <SidebarBillingLink collapsed subscribed={plan === "active"} onOpen={openSubscriptionOverlay} />
                      ) : null
                    }
                    footer={
                      <>
                        {/* «Автопилот публикации» скрыт из левого меню (боковая панель и телефонная шторка).
                            Код, состояние и настройки автопилота не тронуты - чтобы вернуть, поставь true. */}
                        {SHOW_AUTOPILOT_IN_MENU && loaded && screen !== "onboard" && autopilotPanel ? (
                          <AutopilotHeaderToggle
                            state={autopilotPanel}
                            onToggle={autopilotPanel.onToggle}
                            onOpenPlan={openSubscription}
                            showLockedHint
                            flags={autopilotFlags}
                            onFlagsChange={(next) => {
                              setAutopilotFlagsState(next);
                              void writeAutopilotFlags({ data: next })
                                .then((res) => {
                                  if (res.ok) setAutopilotFlagsState({ acceptBackings: res.acceptBackings, autoPublish: res.autoPublish, generateCover: res.generateCover });
                                })
                                .catch(() => undefined);
                            }}
                            className="px-2"
                          />
                        ) : null}
                        {loaded && screen !== "onboard" ? (
                          <InviteFriendButton
                            active={screen === "referral"}
                            locked={cabinetClosed}
                            onClick={cabinetClosed ? openExpressUnpack : openReferral}
                          />
                        ) : null}
                        {/* «Подписка и кредиты»: закреплённый пункт внизу меню (1.745). */}
                        {loaded && screen !== "onboard" ? (
                          <SidebarBillingLink subscribed={plan === "active"} active={billingOverlay} onOpen={openSubscriptionOverlay} />
                        ) : null}
                        {/* «ИИ-лимит»: баланс кредитов этого пользователя, по нажатию - окно с балансом (1.402). */}
                        {loaded && screen !== "onboard" ? <CreditsBalance onOpenSubscription={openSubscription} onOpenHistory={openGenerationHistory} /> : null}
                        {/* Статус автопилота/подписки в подвале бокового меню убран по просьбе владельца (23.12). */}
                      </>
                    }
                    {...(screen === "chat"
                      ? {
                          okiChatHeader: {
                            subscriptionLabel:
                              plan === "active"
                                ? effectiveSubscriptionTier
                                  ? t.subStatus.activeTier(t.subscriptionPage.launch[effectiveSubscriptionTier], formatSubscriptionEnd(subscriptionExpiresAt))
                                  : t.subStatus.active(formatSubscriptionEnd(subscriptionExpiresAt))
                                : t.subStatus.none,
                          },
                        }
                      : {
                          headerAccount:
                            null,
                        })}
                    account={(collapsed) => (
                      <ProfileMenu
                        collapsed={collapsed}
                        locked={cabinetClosed}
                        onLocked={openExpressUnpack}
                        onAccount={openAccountSettings}
                        onChangelog={openChangelog}
                        onSupport={openSupportChat}
                        onBilling={openSubscription}
                        onHistory={openGenerationHistory}
                        onPartner={openReferral}
                      />
                    )}
                  />

                  <div
                    data-testid="cabinet-column"
                    className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
                  >
                    <AppUpdateNotice />
                    {/* Верхняя панель на компьютере: баланс и «Выбрать подписку» / «Моя подписка» (1.745). */}
                    {loaded && screen !== "onboard" ? (
                      <div className="hidden shrink-0 items-center justify-end px-6 pt-3 lg:flex" data-testid="cabinet-desktop-billing-row">
                        <CabinetBillingBar variant="desktop" subscribed={plan === "active"} onOpen={openSubscriptionOverlay} />
                      </div>
                    ) : null}
                    {/* Телефон: баланс и кнопка подписки своей строкой под шапкой, чтобы не перекрывать плашку Telegram. */}
                    {loaded && screen !== "onboard" ? (
                      <div className="flex shrink-0 items-center justify-end pb-1 pl-[3.75rem] pr-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] lg:hidden" data-testid="cabinet-mobile-billing-row">
                        <CabinetBillingBar variant="mobile" subscribed={plan === "active"} onOpen={openSubscriptionOverlay} />
                      </div>
                    ) : null}
                    {/* Слот панели разговора с OKI: плавает поверх ленты, под шапкой, не сдвигает рабочий чат. */}
                    <div id="oki-voice-bar-slot" data-testid="oki-voice-bar-slot" className="pointer-events-none h-0 overflow-visible" />
                    {/* Пилюля автопилота теперь в заголовке «Медиаплана» (AutopostCalendar headerRight). */}
                    <main
                      data-testid="cabinet-main"
                      className={cn(
                        "min-w-0 flex-1",
                        screen === "chat" || screen === "unpack"
                          ? // Чат и память: поле ввода стыкуется с низом видимой области (--vvh / 100dvh).
                            "flex h-full min-h-0 w-full flex-col overflow-hidden"
                          : cn(
                              // На остальных экранах контент идёт до низа, с учётом safe-area.
                              // «Мой контент» на телефоне: без лишней полосы под шапкой меню, заголовок сразу под ней (~10px).
                              onMyContentScreen
                                ? "mx-auto w-full min-w-0 max-w-[1080px] overflow-x-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-6 max-lg:pt-[calc(env(safe-area-inset-top,0px)+4.125rem)] lg:pt-[4.75rem]"
                                  : onMediaplanScreen
                                    ? // «Медиаплан» на телефоне: лента прокручивается внутри области под плавающей кнопкой меню,
                                      // поэтому кнопка ≡ не наползает на сводку «В плане» при прокрутке.
                                      "mx-auto w-full min-w-0 max-w-[1080px] overflow-x-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 sm:px-6 max-lg:mt-[calc(env(safe-area-inset-top,0px)+3.5rem)] max-lg:pt-3 lg:pt-[4.75rem]"
                                  : "mx-auto w-full min-w-0 max-w-[1080px] overflow-x-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 sm:px-6 max-lg:pt-[calc(env(safe-area-inset-top,0px)+5.5rem)] lg:pt-[4.75rem]",
                            ),
                        screen !== "chat" && screen !== "unpack" && "min-h-0 flex-1 overflow-y-auto",
                      )}
                    >
                      {/* Общей пилюли «Назад» над разделами больше нет (1.640): она оставалась на всех разделах после
                          выхода из модуля, а нажатие уводило по истории обратно в «Модули» или модуль. У экранов модулей
                          своя одна кнопка «← Модули». */}
                      {loaded && disconnectedSocials.length > 0 && (
                        <div
                          className={cn(
                            "w-full min-w-0",
                            screen === "chat" || screen === "unpack"
                              ? "mx-auto max-w-[640px] shrink-0 px-3 pb-2 pt-[calc(env(safe-area-inset-top,0px)+3.5rem)] lg:px-4 lg:pt-2"
                              : "mb-4",
                          )}
                        >
                          <SocialDisconnectedBanner items={disconnectedSocials} onReconnect={reconnectDisconnected} />
                        </div>
                      )}
                      <div
                        className={cn(
                          screen === "chat" &&
                            payment !== "none" &&
                            "mx-auto max-w-[640px] px-4 pt-4",
                        )}
                      >
                        <PaymentBanner state={payment} email={email} onNext={() => go("start")} />
                      </div>
                      {loaded && screen === "chat" && (
                        // Часть закреплённой верхней области: на телефоне - ниже ряда «меню + аккаунт», не прокручивается с сообщениями.
                        // При жёлтом баннере на телефоне держим ряд «меню» высотой ~52px, чтобы кнопка меню не ложилась на баннер.
                        <div
                          data-testid="cabinet-chat-top-row"
                          className={cn(
                            "w-full shrink-0",
                            autopilotPanel && autopilotSupply?.warning && !autopilotBannerDismissed &&
                              "min-h-[calc(env(safe-area-inset-top,0px)+3.25rem)] lg:min-h-0",
                          )}
                        >
                          <TelegramChatStrip
                            ready
                            className="mx-auto w-full max-w-[640px] shrink-0 pb-1 pl-[3.75rem] pr-3 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] lg:px-4 lg:pt-1.5"
                          />
                        </div>
                      )}
                      {loaded && screen === "chat" && autopilotPanel && autopilotSupply?.warning && !autopilotBannerDismissed && (
                        <div className="mx-auto w-full max-w-[640px] shrink-0 px-3 pb-1.5 lg:px-4">
                          <AutopilotSupplyBanner
                            compact
                            supply={autopilotSupply}
                            funnelOnly={autopilotPanel.funnelOnly}
                            tomorrowReady={autopilotPanel.tomorrowReady}
                            tomorrowNeeded={autopilotPanel.tomorrowNeeded}
                            onAddBackings={openOverlaysFromAutopilot}
                            onBackingsUploaded={(items) => handleAutopilotBackingsUploaded(items.length)}
                            onDisableAutopilot={() => changeAutopilot(false)}
                            onDismiss={() => setAutopilotBannerDismissed(true)}
                          />
                        </div>
                      )}
                      {connectPick && (
                        <Suspense fallback={null}><ConnectAccountPicker
                          platform={connectPick.platform}
                          pages={connectPages}
                          loading={connectPagesLoading}
                          error={connectPagesError}
                          submittingId={connectSubmittingId}
                          onCancel={() => {
                            const id = connectPick.platform;
                            setConnectPick(null);
                            connectPickRef.current = null;
                            setConnectPages([]);
                            setConnectPagesError(null);
                            setConnectSubmittingId(null);
                            patchSocial(id, {
                              busy: false,
                              error: "connect",
                              errorText: t.socials.connectErrors.cancelled,
                            });
                          }}
                          onSelect={(pageId) => {
                            const pick = connectPick;
                            setConnectSubmittingId(pageId);
                            setConnectPagesError(null);
                            void confirmConnectPage({
                              data: {
                                platform: pick.platform,
                                profileId: pick.profileId,
                                pageId,
                                tempToken: pick.tempToken,
                                origin: window.location.origin,
                                from: pick.from,
                                ...(pick.connectToken ? { connectToken: pick.connectToken } : {}),
                                ...(pick.userProfile ? { userProfile: pick.userProfile } : {}),
                                ...(pick.scopes ? { scopes: pick.scopes } : {}),
                              },
                            })
                              .then((res) => {
                                if (!res.ok) {
                                  const text =
                                    res.error === "no_pages"
                                      ? t.socials.connectErrors.noPages
                                      : res.error === "mismatch"
                                        ? t.socials.connectErrors.mismatch
                                        : res.error === "expired"
                                          ? t.socials.connectErrors.expired
                                          : t.socials.connectErrors.generic(
                                              pick.platform === "facebook"
                                                ? t.calendar.networkFacebook
                                                : t.calendar.networkInstagram,
                                            );
                                  setConnectPagesError(text);
                                  setConnectSubmittingId(null);
                                  return;
                                }
                                const finish =
                                  pick.platform === "facebook"
                                    ? finishFbConnect({ data: { accountId: res.accountId } }).then(
                                        (done) => {
                                          if (!done.ok) throw new Error("finish");
                                          setFacebook({ pageName: done.pageName });
                                          if (pick.from === "modules")
                                            setModulesReturn({
                                              platform: "facebook",
                                              username: done.pageName,
                                              ok: true,
                                              token: {},
                                              error: null,
                                            });
                                        },
                                      )
                                    : finishConnect({
                                        data: { accountId: res.accountId, infer: false },
                                      }).then((done) => {
                                        if (!done.ok) throw new Error("finish");
                                        setInstagram({ username: done.username });
                                        if (pick.from === "modules")
                                          setModulesReturn({
                                            platform: "instagram",
                                            username: done.username,
                                            ok: true,
                                            token: {},
                                            error: null,
                                          });
                                        void readSocialLinks().then(applySocialLinks).catch(() => undefined);
                                      });
                                return finish.then(() => {
                                  setConnectPick(null);
                                  connectPickRef.current = null;
                                  setConnectPages([]);
                                  setConnectSubmittingId(null);
                                  patchSocial(pick.platform, {
                                    busy: false,
                                    error: null,
                                    errorText: null,
                                  });
                                });
                              })
                              .catch(() => {
                                setConnectPagesError(
                                  t.socials.connectErrors.generic(
                                    pick.platform === "facebook"
                                      ? t.calendar.networkFacebook
                                      : t.calendar.networkInstagram,
                                  ),
                                );
                                setConnectSubmittingId(null);
                              });
                          }}
                        /></Suspense>
                      )}
                      {loaded && (
                        <ReachBuildProgress
                          inWork={reachInWork}
                          processing={reachProcessing}
                          waveTotal={reachWave || null}
                        />
                      )}
                      {loadError && (
                        <div
                          className="mb-6 rounded-lg border border-border bg-card p-5"
                          role="alert"
                        >
                          <p className="font-semibold">{t.page.loadErrorTitle}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {t.page.loadErrorText}
                          </p>
                          <Button
                            variant="outline"
                            size="lg"
                            className="mt-4"
                            disabled={refreshing}
                            onClick={() => void refresh(!loaded)}
                          >
                            {t.page.retry}
                          </Button>
                        </div>
                      )}
                      {/* «Мой контент» → «Производство» (1.438, вариант 1): пилюли, «Что создаём?» с выбором инструмента.
                          Открытый вид - шапка «← Видео с подложкой», ниже прежние шаги производства. */}
                      {loaded && !cabinetClosed && isReelsScreen(screen) &&
                        (productionGrid ? (
                          <ProductionStart
                            readyItems={approvedItems.length}
                            waiting={workshopWaitingCount}
                            legacyAccess={legacyProductionAccess}
                            yapingAccess={yapingAccess}
                            freeRemaining={plan === "active" || shown.admin ? undefined : demoRemaining}
                            basicPlan={plan === "active" && !legacyProductionAccess && !shown.admin}
                            admin={Boolean(shown.admin)}
                            onPickKind={(kind: ProductionKind) => {
                              if ((kind === "backing" || isEditorKind(kind)) && isProductionKindOpen(kind, legacyProductionAccess, yapingAccess)) {
                                setPendingTemplate(null);
                                if (kind === "neural") setVideoChatId(null);
                                setProductionView(kind);
                                window.scrollTo({ top: 0 });
                              }
                            }}
                            onPickTemplate={(pick: ProductionTemplatePick) => {
                              if (isProductionKindOpen(pick.kind, legacyProductionAccess, yapingAccess)) {
                                setPendingTemplate(pick);
                                if (pick.kind === "neural") setVideoChatId(null);
                                setProductionView(pick.kind);
                                window.scrollTo({ top: 0 });
                              }
                            }}
                            onPickTab={pickContentTab}
                            onOpenMediaplan={() => {
                              setLibraryTab("calendar");
                              go("calendar", "calendar");
                              window.scrollTo({ top: 0 });
                            }}
                          />
                        ) : productionEditor ? (
                          <ProductionEditor
                            key={userIdRef.current ?? "loading"}
                            kind={productionEditor}
                            yapingAccess={yapingAccess}
                            authorAccounts={socialAccounts}
                            videoChatId={videoChatId}
                            onVideoChatIdChange={setVideoChatId}
                            initialTemplate={pendingTemplate?.kind === productionEditor ? pendingTemplate : null}
                            onBack={() => {
                              setPendingTemplate(null);
                              setVideoChatId(null);
                              setProductionView("grid");
                              window.scrollTo({ top: 0 });
                            }}
                            // Готовое попадает в «Готовый контент»: открываем его, там видно, что генерируется.
                            onCreated={() => pickContentTab("all")}
                            onOpenChat={openChat}
                          />
                        ) : (
                          <ProductionFlowHeader
                            title={effectiveStudioKind === "cuts" ? t.workshopProducts.names.cuts : t.myContent.kinds.backing.title}
                            waiting={workshopEntry ? workshopWaitingCount : 0}
                            onBack={() => {
                              setProductionView("grid");
                              if (screen !== "start") go("start");
                              window.scrollTo({ top: 0 });
                            }}
                          />
                        ))}
                      {/* Шаги производства: на сетке видов скрыты (display: none), но не размонтированы - заготовки и загрузки не теряются. */}
                      <div className={productionGrid || factoryGridRequested || productionEditor ? "hidden" : "contents"} data-testid="production-flow">
                      {/* Вверху «Студии»: выбор «Включить автопилот» / «Создать видео» (направление - строкой выше). */}
                      {effectiveStudioKind === "regular" &&
                        loaded &&
                        !studioGated &&
                        (screen === "start" || (screen === "hooks" && clips.length === 0)) &&
                        !workshopOn &&
                        !locked && (
                          <GalleryHooksStep
                            hideNiche
                            nicheLabel={nicheLabel}
                            hasNiche={Boolean(brief.niche)}
                            selected={backingStore.selected}
                            demoRemaining={plan === "active" ? undefined : demoRemaining}
                            onOpenNiche={() => openUnpack()}
                            onApply={(next) => {
                              setClips(next);
                              go("hooks");
                            }}
                            {...(autopilotPanel
                              ? {
                                  autopilot: {
                                    ...autopilotPanel,
                                    onEnable: () => void changeAutopilot(true),
                                    onOpen: () => openProfile("autopilot"),
                                  },
                                }
                              : {})}
                          />
                        )}

                      {/* Сборка идёт отдельно от работы: компактная плашка сверху «Цеха», экран не подменяется. */}
                      {loaded &&
                        isReelsScreen(screen) &&
                        screen !== "magic" &&
                        effectiveStudioKind !== "cuts" && (
                          <BuildProgressStrip
                            batches={activeBatches}
                            statuses={batchStatuses}
                            failedOnly={workshopOn}
                            autoApprove={!approvalPersistable || autoApproveOn}
                            reviewPending={
                              approvalPersistable
                                ? calendarItems.filter(
                                    (it) => it.approved === false && it.kind === "regular" && Boolean(it.url),
                                  ).length
                                : 0
                            }
                            onOpenReview={() => {
                              setProductionView("backing");
                              if (screen !== "start" && screen !== "done") go("start");
                              window.setTimeout(() => {
                                const el = document.querySelector("[data-testid=workshop-list]");
                                if (el && typeof el.scrollIntoView === "function")
                                  el.scrollIntoView({ behavior: "smooth", block: "start" });
                              }, 400);
                            }}
                            onRetry={() => {
                              if (screen !== "start" && screen !== "done") go("start");
                              setBuildRetry((n) => n + 1);
                            }}
                            onOpenLibrary={() => {
                              setLibraryTab("ready");
                              go("calendar", "ready");
                              window.scrollTo({ top: 0 });
                            }}
                          />
                        )}

                      {/* Подложки подходят и к роликам из галереи, и к охватным: общий блок над вкладками.
              В «Нарезке видео» подложки не нужны - блок не показываем. В «Цехе» они - шаг 1 внутри заготовок. */}
                      {loaded &&
                        isReelsScreen(screen) &&
                        screen !== "hooks" &&
                        screen !== "magic" &&
                        effectiveStudioKind !== "cuts" &&
                        !workshopOn && (
                          <SharedBackings
                            hideUpload
                            store={backingStore}
                            onUploadMore={
                              screen === "done" &&
                              effectiveStudioKind === "regular" &&
                              (plan === "active" || demoRemaining > 0)
                                ? () => startReadyUpload.current?.()
                                : undefined
                            }
                          />
                        )}

                      {loaded && isReelsScreen(screen) && (
                        <StudioTypeTabs
                          value={effectiveStudioKind}
                          onChange={changeStudioKind}
                          reachSoon={loaded && !shown.reach}
                          visibleKinds={studioTabs}
                          hideLead={workshopOn}
                        />
                      )}


                      {/* «Цех»: заготовки, которые ещё не собраны (0054). «Собрать ролик» - та же очередь сборки, готовое уходит в «Мой контент». */}
                      {/* Экран «Цеха» живёт в кабинете после первого показа (скрытый вне «Цеха»): заготовки, отметки и идущая сборка не теряются при переходах. */}
                      <KeepMounted on={workshopOn} allowed={loaded && !cabinetClosed} testId="workshop-keep">
                        <WorkshopDrafts
                          key={userIdRef.current ?? "loading"}
                          nativeWizard={{ ownerId: userIdRef.current ?? "", show: productionView === "backing" && effectiveStudioKind === "regular" }}
                          nativeBackingsSlot={<SharedBackings store={backingStore} className="mb-0" wizard remainingParts={plan === "active" || shown.admin ? undefined : demoRemaining} />}
                          authorAccounts={socialAccounts}
                          focusDraft={workshopDraftFocus?.userId === userIdRef.current ? workshopDraftFocus : null}
                          onFocusDraftClose={() => setWorkshopDraftFocus(null)}
                          active={workshopOn && !productionGrid && !factoryGridRequested && !productionEditor}
                          onBusyChange={setWorkshopWorking}
                          autoAccept={autopilotFlags.acceptBackings}
                          demoRemaining={plan === "active" ? undefined : demoRemaining}
                          backings={backingStore.backings}
                          backingsSlot={<SharedBackings store={backingStore} className="mb-0" remainingParts={plan === "active" || shown.admin ? undefined : demoRemaining} />}
                          selected={backingStore.selected}
                          useAllBackings={backingStore.useAllBackings}
                          onUseAllBackings={backingStore.setUseAllBackings}
                          autoBackings={autopilotFlags.acceptBackings}
                          autoBackingsBusy={autoBackingsBusy}
                          onAutoBackings={changeAutoBackings}
                          onMade={(paths) => paths.forEach((path) => backingStore.toggle(path))}
                          brief={brief}
                          activeBatches={activeBatches.length}
                          batches={activeBatches}
                          items={calendarItems}
                          onApprove={async (id) => {
                            const res = await approveOutput({ data: { outputId: id } });
                            if (res.ok) {
                              setCalendarItems((list) =>
                                list.map((it) => (it.id === id ? { ...it, approved: true } : it)),
                              );
                              void planThenRefresh();
                            }
                            return res.ok ? { ok: true as const } : { ok: false as const, error: res.error };
                          }}
                          onSaveCaption={async ({ id, caption, codeWord, reward }) => {
                            const res = await storeReelCaption({
                              data: { outputId: id, caption, codeWord, reward },
                            });
                            if (!res.ok) return { ok: false as const, error: res.error };
                            setCalendarItems((list) =>
                              list.map((it) =>
                                it.id === id
                                  ? { ...it, caption: res.caption, codeWord: res.codeWord, reward: res.reward }
                                  : it,
                              ),
                            );
                            return { ok: true as const, caption: res.caption };
                          }}
                          captionEditable={calendarCaptionEditable}
                          {...(approvalPersistable
                            ? {
                                autoApprove: {
                                  enabled: autoApproveOn,
                                  onChange: async (on: boolean) => {
                                    const res = await storeAutoApprove({ data: { enabled: on } });
                                    if (res.ok) setAutoApproveOn(res.enabled);
                                    return res.ok;
                                  },
                                },
                              }
                            : {})}
                          onOpenLibrary={() => {
                            setLibraryTab("ready");
                            go("calendar", "ready");
                            window.scrollTo({ top: 0 });
                          }}
                          onOpenMediaplan={() => {
                            setLibraryTab("calendar");
                            go("calendar", "calendar");
                            window.scrollTo({ top: 0 });
                          }}
                          retrySignal={buildRetry}
                          onQueued={() => {
                            void refresh(false);
                            void reloadBackings();
                          }}
                          onOpenPlan={() => openProfile("plan")}
                          onOpenUnpack={() => openUnpack()}
                        />
                      </KeepMounted>

                      {/* Готовые ролики живут в «Моём контенте»: в «Цехе» их списка нет (1.164). */}

                      {effectiveStudioKind === "regular" &&
                        loaded &&
                        !studioGated &&
                        screen === "start" &&
                        // В «Цехе» кнопки «К готовым роликам» нет: готовое - в «Ждут проверки» и в «Моём контенте».
                        (latest?.status === "failed" || (batch && !workshopOn)) && (
                          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4 text-sm">
                            {latest?.status === "failed" && (
                              <span className="text-destructive">{t.page.lastFailed}</span>
                            )}
                            {batch && !workshopOn && (
                              <Button variant="outline" size="sm" onClick={() => go("done")}>
                                {t.page.toReady}
                              </Button>
                            )}
                          </div>
                        )}

                      {effectiveStudioKind === "regular" &&
                        loaded &&
                        !studioGated &&
                        screen === "start" &&
                        locked && <DemoPaywall remaining={demoRemaining} onOpenPlan={() => openProfile("plan")} />}

                      {effectiveStudioKind === "regular" &&
                        loaded &&
                        !studioGated &&
                        screen === "hooks" &&
                        clips.length > 0 && (
                          <HookPreview
                            key={userIdRef.current ?? "loading"}
                            authorAccounts={socialAccounts}
                            clips={clips}
                            brief={brief}
                            styles
                            rewardPersistable={calendarRewardEditable}
                            onCodeWord={(patch) => patchBrief(patch)}
                            onQueued={() => {
                              setClips([]);
                              queuedFromGallery();
                            }}
                            onBack={() => {
                              setClips([]);
                              go("start");
                            }}
                          />
                        )}

                      {effectiveStudioKind === "regular" &&
                        loaded &&
                        screen === "queued" &&
                        (activeBatches.length ? (
                          <BatchQueued
                            batches={activeBatches}
                            onNewBatch={() => go("start")}
                            onRefresh={() => void refresh(false)}
                            refreshing={refreshing}
                          />
                        ) : (
                          <section className="max-w-[760px]">
                            <h1 className="text-[32px] leading-tight">{t.page.emptyQueueTitle}</h1>
                            <Button
                              variant="hero"
                              size="xl"
                              className={`mt-6 sm:w-auto ${cabinetCtaClass}`}
                              onClick={() => go("start")}
                            >
                              {t.page.uploadVideo}
                            </Button>
                          </section>
                        ))}

                      {effectiveStudioKind === "regular" && screen === "magic" && (
                        <MagicStep progress={progress} total={delivered} hooks={hooks} />
                      )}

                      {effectiveStudioKind === "regular" &&
                        screen === "done" &&
                        batch && (
                          <BatchReady
                            plan={plan}
                            period={activePeriod}
                            batchId={batch.id}
                            skipped={batch.skippedSources ?? 0}
                            outputs={outputs}
                            totalOutputs={totalOutputs}
                            nicheLabel={nicheLabel}
                            demoRemaining={demoRemaining}
                            autopostActive={autopostActive}
                            instagramConnected={Boolean(instagram)}
                            tiktokConnected={Boolean(tiktok)}
                            onChanged={() => void refresh(false)}
                            onNewBatch={() => go("start")}
                            onOpenProfile={openProfile}
                            onOpenCalendar={() => {
                              setLibraryTab("calendar");
                              go("calendar", "calendar");
                            }}
                            uploadMoreRef={startReadyUpload}
                            renderUpload={(files) => (
                              <StartStep
                                inline
                                initialFiles={files}
                                niche={brief.niche}
                                mode={plan === "active" ? "full" : "demo"}
                                demoRemaining={plan === "active" ? undefined : demoRemaining}
                                codeWord={brief.codeWord}
                                codeWordMode={brief.codeWordMode}
                                codeWordReward={brief.codeWordReward}
                                rewardPersistable={calendarRewardEditable}
                                onCodeWord={persistCodeWord}
                                onQueued={queuedFromGallery}
                                onUploaded={(next) => {
                                  setClips(next);
                                  go("hooks");
                                }}
                              />
                            )}
                          />
                        )}

                      </div>

                      {loaded && screen === "trends" && (
                        <Suspense fallback={<SectionLoading />}>
                          <TrendsSection
                            onOpenInOki={(prompt) => {
                              setOkiPrefill({ id: Date.now(), text: prompt });
                              setStartGuideOpen(false);
                              go("chat");
                              window.scrollTo({ top: 0 });
                            }}
                          />
                        </Suspense>
                      )}

                      {effectiveStudioKind === "expert" &&
                        loaded &&
                        isReelsScreen(screen) &&
                        showTrendExpert && <Suspense fallback={<SectionLoading />}><ExpertReelsStub /></Suspense>}

                      {effectiveStudioKind === "cuts" && loaded && isReelsScreen(screen) && (
                        // Только по подписке; владелец/админ - без неё (в режиме «как пользователь без подписки» - замок).
                        <Suspense fallback={<SectionLoading />}><VideoCutsStudio
                          locked={!legacyProductionAccess}
                          onOpenPlan={() => openProfile("plan")}
                          connected={{
                            instagram,
                            tiktok,
                            facebook: facebook ? { username: facebook.pageName } : null,
                          }}
                          slots={postingSlots}
                          music={musicApi}
                          onOpenNetworks={() => openProfile("instagram")}
                          onOpenCalendar={() => {
                            setLibraryTab("calendar");
                            go("calendar", "calendar");
                          }}
                          onCalendarChanged={() => void refresh(false)}
                        /></Suspense>
                      )}

                      {/* Ниша и Instagram переехали в «Настройки профиля»: в «Студии» только сборка роликов. */}

                      {loaded && screen === "calendar" && (
                        <Suspense fallback={<SectionLoading />}><AutopostCalendar
                          headerRight={<SubscriptionStatus
                            compact
                            active={plan === "active"}
                            tier={effectiveSubscriptionTier}
                            expiresAt={subscriptionExpiresAt}
                            autopilotOn={menuAutopilotOn}
                            autopilotWarning={menuAutopilotWarning}
                            autopilotWarningLabel={menuAutopilotWarningLabel}
                            onSubscribe={openSubscription}
                            onOpenAutopilot={openAutopilotModal}
                          />}
                          admin={Boolean(shown.admin)}
                          tab={libraryTab}
                          contentFilter={contentFilter}
                          onOpenProduction={openProduction}
                          onOpenChat={openNewChat}
                          loadViews={loadReelViews}
                          onTab={(next) => {
                            setLibraryTab(next);
                            // Адрес раздела меняется вместе с вкладкой (день из «Моего контента» открывается в медиаплане).
                            const section = next === "calendar" ? "mediaplan" : "content";
                            const url =
                              window.location.pathname +
                              cabinetSectionSearch(window.location.search, section);
                            if (url !== window.location.pathname + window.location.search) {
                              window.history.replaceState(window.history.state, "", url);
                            }
                          }}
                          items={approvedItems}
                          autopostActive={autopostActive}
                          saveVideoOptions={saveVideoOptions}
                          onPlan={async ({ outputIds, mode, at }) => {
                            const res = await planOutputs({ data: { outputIds, mode, ...(at ? { at } : {}) } });
                            if (!res.ok) return { ok: false as const, error: res.error };
                            const when = new Map(res.placements.map((p) => [p.outputId, p.scheduledFor]));
                            setCalendarItems((list) =>
                              list.map((it) => (when.has(it.id) ? { ...it, scheduledFor: when.get(it.id)! } : it)),
                            );
                            void planThenRefresh();
                            return { ok: true as const };
                          }}
                          onVideoOptionsSaved={(id, options) =>
                            setCalendarItems((list) =>
                              list.map((it) => {
                                if (it.id !== id) return it;
                                const { videoOptions: _old, ...rest } = it;
                                return options ? { ...rest, videoOptions: options } : rest;
                              }),
                            )
                          }
                          subscriptionExpiresAt={subscriptionExpiresAt}
                          username={instagram?.username ?? ""}
                          accounts={connectedHandles}
                          onOpenProfile={openProfile}
                          onOpenStats={() => {
                            go("stats");
                            window.scrollTo({ top: 0 });
                          }}
                          onReelPlanned={(id, scheduledFor) => {
                            setCalendarItems((list) =>
                              list.map((it) => (it.id === id ? { ...it, scheduledFor } : it)),
                            );
                          }}
                          onCreate={() => go("start")}
                          onAddReels={() => {
                            // Пустой день в календаре → «Студия», вкладка «Ролики с заголовками» (по умолчанию).
                            changeStudioKind(DEFAULT_STUDIO_KIND);
                            setProductionView("backing");
                            openSection("start");
                          }}
                          slots={postingSlots}
                          slotsEditable={postingSlotsEditable}
                          captionEditable={calendarCaptionEditable}
                          rewardEditable={calendarRewardEditable}
                          captionTone={brief.tone}
                          onCaptionSaved={({ id, caption, codeWord, reward }) => {
                            setCalendarItems((items) =>
                              items.map((it) =>
                                it.id === id ? { ...it, caption, codeWord, reward } : it,
                              ),
                            );
                          }}
                          onMoveReel={async (id, targetDayKey) => {
                            const current = calendarItems.find((it) => it.id === id);
                            const nextIso = moveScheduledToDay(current?.scheduledFor, targetDayKey, postingSlots[0] ?? "12:00");
                            const res = await moveCalendarReel({ data: { outputId: id, scheduledFor: nextIso } });
                            if (res.ok) {
                              setCalendarItems((list) =>
                                list.map((it) => (it.id === id ? { ...it, scheduledFor: res.scheduledFor } : it)),
                              );
                              return { ok: true as const };
                            }
                            return { ok: false as const, error: res.error };
                          }}
                          onDeleteReel={async (id) => {
                            const res = await removeCalendarReel({ data: { outputId: id } });
                            if (res.ok) {
                              setCalendarItems((items) => items.filter((it) => it.id !== id));
                              setOutputs((list) => list.filter((o) => o.id !== id));
                            }
                            return res;
                          }}
                          onSlotsSaved={(slots) => {
                            setPostingSlots(slots);
                            // Перенесённые ролики — сразу в «Календарь» и «Студию».
                            void refresh(false);
                          }}
                          connected={{
                            instagram,
                            tiktok,
                            facebook: facebook ? { username: facebook.pageName } : null,
                          }}
                          music={musicApi}
                          initialOverlays={myContentOverlays}
                          onOpenOverlays={openOverlaysFromAutopilot}
                          onBackingsUploaded={handleAutopilotBackingsUploaded}
                          {...(autopilotPanel
                            ? {
                                autopilot: {
                                  ...autopilotPanel,
                                  onOpen: () => openProfile("autopilot"),
                                },
                                onOpenAutopilot: () => setAutopilotSheet(true),
                              }
                            : {})}
                          onPublish={publishOne}
                        /></Suspense>
                      )}

                      {loaded && screen === "chat" && startGuideOpen && (
                        <Suspense fallback={<SectionLoading />}><OkiStartGuide
                          initialView={guideView}
                          socialAccounts={[
                            ...socialAccounts,
                            ...(facebook ? [{ id: "facebook-page", platform: "facebook" as const, username: facebook.pageName }] : []),
                          ]}
                          facebookPageName={facebook?.pageName ?? null}
                          autopostActive={autopostActive}
                          onConnectSocial={chatConnectSocial}
                          onPickSubscription={openSubscriptionOverlay}
                          onViewChange={(v) => {
                            setGuideView(v);
                            setShowStartGuideBtn(v.showButton);
                          }}
                          onClose={() => setStartGuideOpen(false)}
                        /></Suspense>
                      )}

                      {loaded && entryNewChatReady && screen === "chat" && !startGuideOpen && (
                        <Suspense fallback={<SectionLoading />}><AssistantChat
                          onReady={onChatReady}
                          onOpenSection={openChatSection}
                          onOpenCapability={openCapability}
                          legacyProductionAccess={legacyProductionAccess}
                          onOpenWorkshopDraft={openWorkshopDraft}
                          onPickSubscription={openSubscriptionOverlay}
                          onOpenCalendarDay={openCalendarDay}
                          plan={plan === "active" ? "active" : "demo"}
                          admin={Boolean(shown.admin)}
                          demoRemaining={plan === "active" || shown.admin ? undefined : demoRemaining}
                          socialAccounts={[
                            ...socialAccounts,
                            ...(facebook
                              ? [{ id: "facebook-page", platform: "facebook" as const, username: facebook.pageName }]
                              : []),
                          ]}
                          facebookPageName={facebook?.pageName ?? null}
                          autopostActive={autopostActive}
                          onConnectSocial={chatConnectSocial}
                          onConnectPlatform={(platform) => {
                            const another = platform !== "facebook" && socialAccounts.some((a) => a.platform === platform);
                            void connectNetwork(
                              platform,
                              "profile",
                              platform === "facebook" ? "facebook" : "instagram",
                              another,
                            );
                          }}
                          subscriptionExpiresAt={subscriptionExpiresAt}
                          prefillPrompt={okiPrefill}
                        /></Suspense>
                      )}

                      {loaded && screen === "analysis" && (
                        <Suspense fallback={<SectionLoading />}><AccountAnalysis
                          load={loadAnalysis}
                          start={runAnalysis}
                          disconnect={disconnectAnalysisAccount}
                          save={saveAnalysis}
                          pack={packAnalysis}
                          connect={connectAnalysis}
                          onOpenKeys={() => {
                            setBillingView(false);
                            go("zernio");
                            window.scrollTo({ top: 0 });
                          }}
                          onSubscribe={openSubscriptionOverlay}
                        /></Suspense>
                      )}
                      <AnalysisPaywallDialog open={analysisPaywall} onOpenChange={setAnalysisPaywall} onSubscribe={openSubscriptionOverlay} />

                      {loaded && screen === "stats" && (
                        <Suspense fallback={<SectionLoading />}>
                          {plan === "active" || shown.admin ? (
                            <StatsScreen
                              load={loadStats}
                              adminHints={shown.admin}
                              onSubscribe={openSubscriptionOverlay}
                            />
                          ) : (
                            <StatsPaywall onSubscribe={openSubscriptionOverlay}>
                              <StatsPreview />
                            </StatsPaywall>
                          )}
                        </Suspense>
                      )}

                      {loaded && screen === "mcp" && (
                        <Suspense fallback={<SectionLoading />}><McpConnect /></Suspense>
                      )}

                      {loaded && screen === "modules" && (
                        <Suspense fallback={<SectionLoading />}><ModulesSection legacyAccess={legacyProductionAccess} /></Suspense>
                      )}

                      {loaded && screen === "zernio" && (
                        <Suspense fallback={<SectionLoading />}><ZernioSection
                          // Одна кнопка «← Модули» (1.640): всегда возвращает в список «Модули».
                          onBack={() => {
                            clearZernioBackMark();
                            go("modules");
                            window.scrollTo({ top: 0 });
                          }}
                        /></Suspense>
                      )}

                      {loaded && screen === "keywords" && (
                        <div data-testid="keywords-section" className="mx-auto w-full max-w-[760px]">
                          <Suspense fallback={<SectionLoading />}><KeywordBotsScreen
                            onConnectInstagram={autopostActive ? () => void connectInstagram("profile") : openSubscription}
                            onConnectFacebook={autopostActive ? () => void connectNetwork("facebook") : openSubscription}
                          /></Suspense>
                        </div>
                      )}

                      {loaded && screen === "socials" && (
                        renderProfileSettings()
                      )}

                      {loaded && screen === "referral" && <ReferralScreen />}

                      {loaded && screen === "history" && <GenerationHistoryScreen />}

                      {loaded && screen === "unpack" && (
                        <Suspense fallback={<SectionLoading />}>
                          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                            <AuthorUnpack
                          socialAccounts={[
                            ...socialAccounts,
                            ...(facebook
                              ? [{ id: "facebook-page", platform: "facebook" as const, username: facebook.pageName }]
                              : []),
                          ]}
                          onOpenStudio={() => openSection("start")}
                          onOpenSubscription={openSubscription}
                          onBriefSaved={(card) =>
                            patchBrief({
                              niche: card.niche,
                              nicheSubtype: card.nicheSubtype,
                              product: card.product,
                              audience: card.audience,
                              about: card.about,
                              site: card.site,
                              tone: card.tone,
                              notes: card.notes,
                            })
                          }
                            />
                          </div>
                        </Suspense>
                      )}

                      {/* Подвала с офертой и политикой в кабинете нет: документы только в «Аккаунт» → «Документы». */}
                    </main>
                    {loaded && !cabinetClosed && screen !== "onboard" && <MobileProductionActionDock />}
                    {/* Окно подписки - поверх любого раздела (чат, статистика, разбор аккаунта), закрывается крестиком или Esc. */}
                    {billingOverlay && (
                      <div
                        className="fixed inset-0 z-[80] flex flex-col bg-background"
                        role="dialog"
                        aria-modal="true"
                        aria-label={t.account.subscription}
                        data-testid="billing-overlay"
                      >
                        <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
                          <span className="text-[16px] font-semibold">{t.locale?.startsWith?.("en") ? "Subscription and credits" : "Подписка и кредиты"}</span>
                          <button
                            type="button"
                            onClick={closeSubscriptionOverlay}
                            aria-label={t.nav.closeMenu}
                            data-testid="billing-overlay-close"
                            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <X className="size-5" aria-hidden="true" />
                          </button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-4">
                          <div className="mx-auto w-full max-w-[760px]">{renderProfileSettings()}</div>
                        </div>
                      </div>
                    )}
                    {loaded && screen !== "onboard" ? (
                      <InsufficientCreditsDialog subscribed={plan === "active"} onPickSubscription={openSubscriptionOverlay} />
                    ) : null}
                    {loaded && screen !== "onboard" ? (
                      <FirstResultOffer enabled={plan !== "active"} onPickSubscription={openSubscriptionOverlay} />
                    ) : null}
                    {settingsSeen && (
<Suspense fallback={null}><CabinetSettingsSheet
                      open={settingsOpen}
                      onClose={() => {
                        setSettingsOpen(false);
                        setSettingsFocus(null);
                        setChangelogOpen(false);
                      }}
                      onSubscription={openSubscription}
                      plan={plan === "active" ? "active" : "demo"}
                      subscriptionTier={effectiveSubscriptionTier}
                      verifyToken={verifyToken}
                      onSupport={openSupportChat}
                      focus={settingsFocus}
                      openChangelog={changelogOpen}
                    /></Suspense>
)}
                    {loaded && !viewAsActive && (
                      <Suspense fallback={null}>
                        <AvatarCreationHost />
                      </Suspense>
                    )}
                    {supportSeen && (
                      <SupportChatSheet
                        open={supportOpen}
                        onClose={() => setSupportOpen(false)}
                      />
                    )}
                    {autopilotPanel && autopilotSheetSeen && (
<Suspense fallback={null}><AutopilotSheet
                        open={autopilotSheet}
                        onClose={() => setAutopilotSheet(false)}
                        accounts={[
                          ...(instagram?.username ? [{ platform: "instagram" as const, username: instagram.username }] : []),
                          ...(tiktok?.username ? [{ platform: "tiktok" as const, username: tiktok.username }] : []),
                          ...(facebook?.pageName ? [{ platform: "facebook" as const, username: facebook.pageName }] : []),
                        ]}
                        state={{
                          ...autopilotPanel,
                          // Из кнопки «Автопилот» в «Медиаплане»: ролики встают в медиаплан; публикует автопилот только с тумблером «Публиковать сам» (1.470).
                          onToggle: (enabled: boolean) => void changeAutopilot(enabled, true),
                          onUploadMore: () => {
                            changeStudioKind(DEFAULT_STUDIO_KIND);
                            setProductionView("backing");
                            openSection("start");
                          },
                        }}
                        onToggle={(enabled: boolean) => void changeAutopilot(enabled, true)}
                        onUploadMore={() => {
                          setAutopilotSheet(false);
                          openOverlaysFromAutopilot();
                        }}
                        onOpenChat={() => {
                          setAutopilotSheet(false);
                          go("chat");
                        }}
                        onOpenPlan={openSubscription}
                        onTogglePublish={changeAutopilotPublish}
                        onToggleGenerateCover={changeAutopilotGenerateCover}
                        onConnectAccount={() => {
                          setAutopilotSheet(false);
                          openChatSection("socials");
                        }}
                      /></Suspense>
)}
                    {directionSeen && (
<Suspense fallback={null}><DirectionDialog
                      open={directionOpen}
                      onOpenChange={setDirectionOpen}
                      onSaved={(card) =>
                        patchBrief({
                          niche: card.niche,
                          nicheSubtype: card.nicheSubtype,
                          product: card.product,
                          audience: card.audience,
                          about: card.about,
                          site: card.site,
                          tone: card.tone,
                          notes: card.notes,
                        })
                      }
                    /></Suspense>
)}
                  </div>
                </div>
              </AutopilotReelTypeApiContext.Provider>
            </AutopilotMusicApiContext.Provider>
          </ReelsModeApiContext.Provider>
        </ReelsModeDefaultContext.Provider>
      </PublishAccessContext.Provider>
    </KeywordBotWordsContext.Provider>
    </ZernioModuleLiveContext.Provider>
    <SocialConnectSetupDialog onOpened={() => { connectPendingRef.current = true; }} />
    </>
  );
}
