import { createFileRoute } from "@tanstack/react-router";
import { PresentationDeck } from "@/components/presentation/PresentationDeck";
import {
  PRESENTATION_DESCRIPTION,
  PRESENTATION_PATH,
  PRESENTATION_TITLE,
} from "@/lib/presentation-content";

/**
 * Публичная презентация платформы xReels: без входа, вне кабинета. Для показа специалистам.
 * Закрыта от индексации (noindex) и не вынесена в меню лендинга: ссылку основатель даёт сам.
 */
export const Route = createFileRoute("/presentation")({
  head: () => ({
    meta: [
      { title: PRESENTATION_TITLE },
      { name: "description", content: PRESENTATION_DESCRIPTION },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: PRESENTATION_TITLE },
      { property: "og:description", content: PRESENTATION_DESCRIPTION },
      { property: "og:site_name", content: "xReels" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `https://trygrowig.com${PRESENTATION_PATH}` },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: PRESENTATION_TITLE },
      { name: "twitter:description", content: PRESENTATION_DESCRIPTION },
      { name: "theme-color", content: "#0a0a0a" },
    ],
  }),
  component: PresentationPage,
});

function PresentationPage() {
  return <PresentationDeck />;
}
