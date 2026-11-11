import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { OFERTA } from "@/lib/legal-content";

export const Route = createFileRoute("/oferta")({
  head: () => ({
    meta: [
      { title: "Публичная оферта — Хитрые Reels" },
      { name: "description", content: "Условия оказания услуг сервиса «Хитрые Reels»." },
    ],
  }),
  component: () => <LegalPage doc={OFERTA} />,
});
