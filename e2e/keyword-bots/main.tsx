/**
 * Стенд для e2e: раздел «Кодовые слова» на выдуманных данных, без входа, без Zernio и без отправок.
 * Параметры адреса: view=list|wizard|wizard2|wizard3|done|stats, theme=light, lang=ru|en.
 */
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { KeywordBotsScreen } from "@/components/cabinet/keyword-bots/KeywordBotsScreen";
import type { KeywordBotsApi } from "@/components/cabinet/keyword-bots/api";
import { LangProvider } from "@/lib/i18n";
import { defaultKeywordBotDraft, type KeywordBot } from "@/lib/keyword-bots";

const params = new URLSearchParams(location.search);
const lang = params.get("lang") === "en" ? "en" : "ru";
if (params.get("theme") === "light") document.documentElement.dataset["theme"] = "light";

const bot = (id: string, p: Partial<KeywordBot>): KeywordBot => ({
  ...defaultKeywordBotDraft(lang, {
    platform: "instagram",
    id: "acc1",
    username: "alex.sergeev_live",
  }),
  keywords: ["ДОСТУП"],
  linkUrl: "https://trygrowig.com/guide",
  id,
  createdAt: "2026-11-30T10:00:00Z",
  liveKeywords: ["ДОСТУП"],
  syncError: null,
  synced: true,
  summary: { contacts: 128, conversion: 64, runs: 141 },
  ...p,
});

const bots = [
  bot("11111111-1111-4111-8111-111111111111", {}),
  bot("22222222-2222-4222-8222-222222222222", {
    trigger: "dm",
    keywords: ["ЦЕНА", "ХОЧУ"],
    liveKeywords: ["ЦЕНА", "ХОЧУ", "ГАЙД"],
    isActive: false,
    name: "прайс",
    summary: { contacts: 3, conversion: 33, runs: 4 },
    accountUsername: "very_long_instagram_account_name_for_overflow_check_2026",
  }),
];

const chart = Array.from({ length: 30 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
  clients: Math.round(Math.abs(Math.sin(i / 3)) * 9),
}));

const api: KeywordBotsApi = {
  list: async () => ({
    ok: true,
    bots,
    accounts: [
      { platform: "instagram", id: "acc1", username: "alex.sergeev_live" },
      { platform: "facebook", id: "fb1", username: "Хитрые Reels" },
    ],
    workshopWords: ["ГАЙД", "ДОСТУП"],
  }),
  save: async (_id, draft) => ({
    ok: true,
    bot: bot("33333333-3333-4333-8333-333333333333", { ...draft, summary: null }),
  }),
  setActive: async () => ({ ok: true }),
  duplicate: async (id) => ({
    ok: true,
    bot: bot("44444444-4444-4444-8444-444444444444", {
      ...bots.find((b) => b.id === id)!,
      isActive: false,
    }),
  }),
  remove: async () => ({ ok: true }),
  stats: async (_id, period) => ({
    ok: true,
    truncated: false,
    started: 141,
    gotLink: 128,
    opened: 82,
    chart: period === 7 ? chart.slice(-7) : chart,
    contacts: [
      {
        id: "1",
        commenterId: "u1",
        commenterUsername: "anna.fitness",
        commenterName: null,
        commentText: "доступ",
        source: "comment",
        status: "sent",
        audienceOutcome: null,
        clickedAt: "2026-11-30T10:00:00Z",
        createdAt: "2026-11-30T09:00:00Z",
      },
      {
        id: "2",
        commenterId: "u2",
        commenterUsername: "ivan_petrov",
        commenterName: null,
        commentText: "Доступ",
        source: "comment",
        status: "gated",
        audienceOutcome: "gate_sent",
        clickedAt: null,
        createdAt: "2026-11-30T08:00:00Z",
      },
    ],
  }),
  posts: async () => ({ ok: true, posts: [] }),
};

createRoot(document.getElementById("root")!).render(
  <LangProvider initialLang={lang} initialSource="saved">
    <div className="min-h-screen bg-background p-4 text-foreground">
      <KeywordBotsScreen
        onBack={() => {}}
        api={api}
        onConnectInstagram={() => {}}
        onConnectFacebook={() => {}}
      />
    </div>
  </LangProvider>,
);
