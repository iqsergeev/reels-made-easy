import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { OFERTA, OFERTA_EN } from "@/lib/legal-content";

export const Route = createFileRoute("/oferta")({
  head: () => ({
    meta: [
      { title: "Публичная оферта — Хитрые Reels" },
      { name: "description", content: "Условия оказания услуг сервиса «Хитрые Reels»." },
      { property: "og:title", content: "Публичная оферта — Хитрые Reels" },
      { property: "og:description", content: "Условия оказания услуг сервиса «Хитрые Reels»." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <LegalPage docRu={OFERTA} docEn={OFERTA_EN} />,
});
