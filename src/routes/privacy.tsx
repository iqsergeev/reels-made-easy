import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { PRIVACY } from "@/lib/legal-content";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Политика конфиденциальности — Хитрые Reels" },
      {
        name: "description",
        content: "Какие данные собирает сервис «Хитрые Reels» и как они используются.",
      },
    ],
  }),
  component: () => <LegalPage doc={PRIVACY} />,
});
