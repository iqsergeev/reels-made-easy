import { GUIDES_UPDATED, type GuideLang } from "./guides-content";

/** Даты ежедневных статей по ИИ-новостям (совпадают с lastmod в sitemap.xml). Остальные статьи - GUIDES_UPDATED. */
const NEWS_DATES: Record<string, string> = {
  "google-ai-studio-publikaciya-prilozheniy-iz-koding-agentov": "2026-12-28",
  "perplexity-besplatnyy-koding-do-31-yanvarya-i-prodvizhenie-produkta": "2026-12-28",
  "codex-cloud-sozdanie-i-prevyu-prilozheniy-iphone-s-telefona": "2026-12-29",
  "magi-2-sand-ai-otkrytye-vesa-generaciya-video-so-zvukom": "2026-12-29",
  "bytedance-seedworld-interaktivnye-miry-upravlenie-kameroy": "2026-12-30",
  "minicpm-o-5-5-otkrytaya-model-golosovoy-ii-agent": "2026-12-30",
  "qwen-image-3-5-redaktirovanie-izobrazheniy-prozrachnyy-fon": "2026-12-31",
  "qwen-audio-4-ozvuchka-raspoznavanie-rechi-dlya-video": "2026-12-31",
  "grok-5-beta-vayb-koding-ii-agenty-korotkie-video": "2027-01-01",
  "kaliforniya-ab-1709-ogranicheniya-reels-tiktok-shorts-mladshe-16": "2027-01-01",
  "anthropic-claude-peredacha-nazvaniy-chatov-i-geolokacii": "2027-01-02",
  "kaliforniya-ab-2713-prosmotr-dannyh-o-proishozhdenii-ii-video": "2027-01-02",
};

export function guideUpdated(slug: string): string {
  return NEWS_DATES[slug] ?? GUIDES_UPDATED;
}

export function formatGuideDate(iso: string, lang: GuideLang): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString(lang === "en" ? "en-US" : "ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
