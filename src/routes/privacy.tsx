import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { PRIVACY, PRIVACY_EN } from "@/lib/legal-content";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Политика конфиденциальности — Хитрые Reels" },
      {
        name: "description",
        content: "Какие данные собирает сервис «Хитрые Reels» и как они используются.",
      },
      { property: "og:title", content: "Политика конфиденциальности — Хитрые Reels" },
      { property: "og:description", content: "Какие данные собирает сервис «Хитрые Reels» и как они используются." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <LegalPage docRu={PRIVACY} docEn={PRIVACY_EN} />,
});
