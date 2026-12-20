/** Стенд: главный чат кабинета. scene=start | unpack-mid | unpack-review | unpack-done | chat; lang=ru|en. */
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { AssistantChat, type AssistantTurn } from "@/components/cabinet/AssistantChat";
import { LangProvider } from "@/lib/i18n";
import { CabinetSidebar, type SidebarItem } from "@/components/cabinet/CabinetSidebar";
import { BarChart3, CalendarDays, Library, MessageCircle, Plug, ScanSearch, Settings as SettingsIcon, Sparkles, Wand2 } from "lucide-react";
import { SubscriptionStatus } from "@/components/cabinet/SubscriptionStatus";

const params = new URLSearchParams(location.search);
const scene = params.get("scene") ?? "start";
document.documentElement.setAttribute("data-theme", params.get("theme") ?? "dark");
const long = `**С чего начать съёмки**\n\nВот короткий план на неделю:\n\n- **Хук.** Первые три секунды решают всё: начни с боли клиента.\n- **Подложка.** Короткое видео с тобой в кадре.\n  - один ракурс\n  - без монтажа\n- **Призыв.** Одна фраза в конце.\n\n1. Сними три подложки\n2. Напиши хуки в «Цехе»\n\n\`\`\`\nхук + подложка + призыв\n\`\`\`\n\nЕсли что-то непонятно - спроси.`;
const mockupReply =
  "Сейчас придумаю идеи Reels. Напиши, что продаёшь или про какую тему снимать - сразу предложу несколько идей.";
const turns: AssistantTurn[] =
  scene === "chat"
    ? [
        { id: "1", at: Date.now() - 60000, user: "Как собрать первый ролик?", answer: { kind: "text", text: long } },
        { id: "2", at: Date.now() - 30000, user: "А сколько подложек нужно?", answer: { kind: "text", text: "Для начала хватит **трёх**: [Цех](cabinet:studio) подскажет, что снять." } },
        { id: "3", at: Date.now() - 1000, user: "Спасибо, теперь распиши подробнее", pending: true },
      ]
    : scene === "mockup"
      ? [{ id: "m1", at: Date.now() - 1000, user: "Придумать Reels", answer: { kind: "text", text: mockupReply } }]
      : scene === "retry"
        ? [{ id: "r1", at: Date.now() - 1000, user: "Придумать Reels", answer: { kind: "text", cta: "retry_help", text: "Не получилось подготовить ответ. Нажми «Попробовать ещё раз» - продолжу с твоего запроса." } }]
        : [];
const mk = (id: string, label: string, icon: SidebarItem["icon"], active = false, group?: string): SidebarItem => ({
  id, label, icon, active, onSelect: () => {}, ...(group ? { group } : {}),
});
const sidebarItems: SidebarItem[] = [
  mk("chat", "Чат", MessageCircle, true),
  mk("start", "Цех", Wand2),
  mk("calendar", "Медиаплан", CalendarDays, false, "Контент"),
  mk("library", "Мой контент", Library, false, "Контент"),
  mk("stats", "Статистика", BarChart3, false, "Контент"),
  mk("unpack", "Распаковка", ScanSearch, false, "Настройки"),
  mk("modules", "Модули", Sparkles, false, "Настройки"),
  mk("mcp", "Подключить MCP", Plug, false, "Настройки"),
  mk("settings", "Настройки", SettingsIcon, false, "Настройки"),
];
const Account = () => (
  <div className="flex items-center gap-3 px-1" data-testid="demo-account">
    <span className="grid size-9 place-items-center rounded-full bg-[#2a2a2a] text-[14px]">А</span>
    <span className="min-w-0 flex-1 truncate text-[16px]">Александр Сергеев</span>
    <span className="grid size-9 place-items-center rounded-full bg-[#2a2a2a]"><SettingsIcon className="size-4" /></span>
  </div>
);
const pageTitle = params.get("title") ?? "Статистика";
const pageItems: SidebarItem[] = sidebarItems.map((item) => ({
  ...item,
  active: item.label === pageTitle || (pageTitle === "Медиаплан" && item.id === "calendar") || (pageTitle === "Настройки" && item.id === "settings") || (pageTitle === "Статистика" && item.id === "stats") || (pageTitle === "Цех" && item.id === "start"),
}));
const App = () => scene === "sidebar" ? (
  <LangProvider>
    <div style={{ height: "100dvh", display: "flex" }}>
      <CabinetSidebar items={sidebarItems} account={<Account />} onNewChat={() => {}} />
      <div className="flex-1" />
    </div>
  </LangProvider>
) : scene === "page" ? (
  <LangProvider initialLang={params.get("lang") === "en" ? "en" : "ru"} initialSource="saved">
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column" }} data-testid="cabinet-shell">
      <CabinetSidebar
        items={pageItems}
        headerAccount={
          <SubscriptionStatus
            compact
            active={params.get("paid") === "1"}
            expiresAt={params.get("paid") === "1" ? "2027-01-14T00:00:00+03:00" : null}
            onSubscribe={() => {}}
            onOpenAutopilot={() => {}}
          />
        }
        onNewChat={() => {}}
      />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-4 py-4" data-testid="cabinet-main">
        <h1 className="text-[22px] font-semibold">{pageTitle}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground">Раздел кабинета для проверки верхней шапки.</p>
        <div className="mt-4 space-y-3">
          {["Карточка раздела", "Ещё одна карточка", "Нижняя карточка"].map((label) => (
            <div key={label} className="rounded-2xl border border-border bg-card px-4 py-5 text-[15px]">{label}</div>
          ))}
        </div>
      </div>
    </div>
  </LangProvider>
) : (
  <LangProvider initialLang={params.get("lang") === "en" ? "en" : "ru"} initialSource="saved">
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column" }} data-testid="cabinet-shell">
      <CabinetSidebar
        items={sidebarItems}
        okiChatHeader={{ subscriptionLabel: params.get("paid") === "1" ? "Подписка активна" : "Подписка не оплачена" }}
        onNewChat={() => {}}
      />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" data-testid="cabinet-column">
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }} data-testid="cabinet-main">
          <div id="oki-voice-bar-slot" />
          <AssistantChat
            {...(scene === "chat" || scene === "mockup" || scene === "retry" ? { initialTurns: turns } : {})}
            plan={params.get("paid") === "1" ? "active" : "demo"}
            onOpenSection={() => {}}
          />
        </div>
      </div>
    </div>
  </LangProvider>
);
createRoot(document.getElementById("root")!).render(<App />);
