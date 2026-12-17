import { ChevronDown, Lock } from "lucide-react";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import type { CapabilityRoute } from "@/lib/capabilities";
import type { Lang } from "@/lib/i18n";
import { ChatSectionText } from "./ChatSectionText";

type Tool = { label: string; route: CapabilityRoute; fallback: ChatSectionId };
type Group = { title: string; text: string; tools?: Tool[] };
const editors = [
  { route: { type: "kind", kind: "backing" }, fallback: "studio" },
  { route: { type: "kind", kind: "images" }, fallback: "studio" },
  { route: { type: "kind", kind: "neural" }, fallback: "studio" },
  { route: { type: "kind", kind: "carousels" }, fallback: "studio" },
  { route: { type: "module", module: "heygen" }, fallback: "modules" },
  { route: { type: "module", module: "elevenlabs" }, fallback: "modules" },
] as const satisfies readonly Omit<Tool, "label">[];

const GROUPS: Record<Lang, Group[]> = {
  ru: [
    {
      title: "Идеи и тексты",
      text: "Расскажи, что продаёшь и кому: в чате можно попросить идеи для Reels, хук, сценарий или подпись. Пиши или диктуй, добавляй фото, файлы и видео через «+». Своё видео можно собрать прямо здесь. Для ответов от модели и диктовки нужен доступ.",
    },
    {
      title: "Создать контент",
      text: "В [Производстве](cabinet:studio) можно собрать ролик из своего видео, сгенерировать картинку или видео по описанию, сделать карусель и поправить её слайды. Доступ к генерации и фонам зависит от подписки и лимитов.",
      tools: [
        { ...editors[0], label: "Видео с подложкой" },
        { ...editors[1], label: "Картинки" },
        { ...editors[2], label: "Видео с нейросетями" },
        { ...editors[3], label: "Карусели" },
      ],
    },
    {
      title: "Готовое и публикации",
      text: "Подтверди ролик, чтобы он появился в [Готовом контенте](cabinet:content) рядом с картинками и каруселями. Можно скрыть лишнее или скачать доступное. В [Медиаплане](cabinet:mediaplan) можно выбрать дату или опубликовать вручную. Нужен подключённый аккаунт и доступ к публикации; автопилот работает, только если он доступен и включён.",
    },
    {
      title: "Разбор аккаунта и продукта",
      text: "Если у тебя есть доступ к разбору, выбери свой Instagram и нажми «Разобрать аккаунт». Когда свежий разбор недоступен, OKI может показать прошлый отчёт, если он есть. Без аккаунта можно описать продукт или пройти распаковку прямо в чате.",
    },
    {
      title: "Модули и автоматизация",
      text: "В [Модулях](cabinet:modules) есть видео с аватаром и озвучка через подключённые сервисы. В [Кодовых словах](cabinet:keywords) можно настроить ответ в личные сообщения на комментарий, если сеть и доступ это поддерживают. В [Подключить MCP](cabinet:mcp) можно связать совместимый ИИ-клиент.",
      tools: [
        { ...editors[4], label: "Видео с аватаром" },
        { ...editors[5], label: "Озвучка" },
      ],
    },
    {
      title: "Подписка и приглашения",
      text: "Условия, оплату и доступ проверь в разделе [Подписка](cabinet:subscription). Ссылка для приглашений - в [Пригласи друга](cabinet:referral).",
    },
  ],
  en: [
    {
      title: "Ideas and copy",
      text: "Tell me what you sell and who it’s for. Ask for Reel ideas, a hook, a script, or a caption. Type or dictate, and attach photos, files, and videos with +. You can start making a Reel from your footage here. Model answers and dictation depend on access.",
    },
    {
      title: "Create content",
      text: "In [Production](cabinet:studio), build a Reel from your footage, generate an image or video from a description, or create a carousel and edit its slides. Generation and AI backgrounds depend on your subscription and limits.",
      tools: [
        { ...editors[0], label: "Video from footage" },
        { ...editors[1], label: "Images" },
        { ...editors[2], label: "AI video" },
        { ...editors[3], label: "Carousels" },
      ],
    },
    {
      title: "Library and publishing",
      text: "Approve a Reel to find it in [Ready content](cabinet:content) alongside images and carousels. Hide or download content as needed. Use the [Media plan](cabinet:mediaplan) to schedule or publish manually. Publishing requires a connected account and publishing access. Autopilot only runs when available and enabled.",
    },
    {
      title: "Account and product analysis",
      text: "If you have analysis access, select your Instagram account and choose Analyze an account. When a fresh analysis is unavailable, OKI can show a previous report if one exists. Without an account, you can describe your product or walk through a brief in chat.",
    },
    {
      title: "Modules and automation",
      text: "Use [Modules](cabinet:modules) for avatar videos and voiceover through connected services. Set up a DM reply to comments in [Keywords](cabinet:keywords) where supported. Link a compatible AI app in [Connect MCP](cabinet:mcp).",
      tools: [
        { ...editors[4], label: "Avatar video" },
        { ...editors[5], label: "Voiceover" },
      ],
    },
    {
      title: "Subscription and invitations",
      text: "Check access, billing and subscription terms in [Subscription](cabinet:subscription). Find your invitation link in [Invite a friend](cabinet:referral).",
    },
  ],
};

/** Обычный ответ-справка в ленте: раскрытие и переходы сами ничего не создают. */
export function ChatStartCapabilities({
  lang,
  onOpenSection,
  onOpenCapability,
  legacyProductionAccess = true,
}: {
  legacyProductionAccess?: boolean;
  lang: Lang;
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  onOpenCapability?: ((route: CapabilityRoute) => void) | undefined;
}) {
  return (
    <div className="space-y-2" data-testid="assistant-start-capability-reply">
      <h2 className="font-semibold">
        {lang === "en" ? "Here’s what you can do in xReels." : "Вот что можно сделать в xReels."}
      </h2>
      <div className="grid gap-1">
        {GROUPS[lang].map((group) => (
          <details key={group.title} className="group min-w-0 rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span>{group.title}</span>
              <ChevronDown
                className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="space-y-2 px-3 pb-3 pt-1">
              <ChatSectionText
                text={!legacyProductionAccess && group.tools?.[0]?.route.type === "kind"
                  ? lang === "en"
                    ? "Use [Production](cabinet:studio) to make a Reel from your own footage. Other formats are coming later."
                    : "В [Производстве](cabinet:studio) можно собрать ролик из своего видео. Другие форматы откроются позже."
                  : !legacyProductionAccess && group.tools?.[0]?.route.type === "module"
                    ? lang === "en"
                      ? "Connect your social account in [Modules](cabinet:modules). Avatar video and voiceover are coming later."
                      : "Подключи соцсеть в [Модулях](cabinet:modules). Видео с аватаром и озвучка откроются позже."
                    : group.text}
                onOpen={onOpenSection}
              />
              {group.tools?.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {group.tools.map((tool) => {
                    const locked = !legacyProductionAccess &&
                      (tool.route.type === "module" || (tool.route.type === "kind" && tool.route.kind !== "backing"));
                    return (
                      <button
                      type="button"
                      key={tool.label}
                      disabled={locked}
                      onClick={() =>
                        onOpenCapability
                          ? onOpenCapability(tool.route)
                          : onOpenSection?.(tool.fallback)
                      }
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border px-3 text-left font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground"
                    >
                      {locked && <Lock className="size-3" aria-hidden="true" />}
                      {tool.label}
                      {locked && <span className="text-xs">{lang === "en" ? "Coming soon" : "Чуть позже"}</span>}
                      </button>
                  );
                })}
                </div>
              ) : null}
            </div>
          </details>
        ))}
      </div>
      <p className="text-muted-foreground">
        {lang === "en"
          ? "Expert video, Trends, and Statistics are not available yet."
          : "Экспертное видео, «В тренде» и «Статистика» пока недоступны."}
      </p>
    </div>
  );
}
