import { createFileRoute } from "@tanstack/react-router";
import { PresentationDeck } from "@/components/presentation/PresentationDeck";
import {
  PRESENTATION_DESCRIPTION,
  PRESENTATION_PATH,
  PRESENTATION_TITLE,
} from "@/lib/presentation-content";
import { HOME_OG_IMAGE, SITE_ORIGIN } from "@/lib/page-meta";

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
      { property: "og:url", content: `${SITE_ORIGIN}${PRESENTATION_PATH}` },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: PRESENTATION_TITLE },
      { name: "twitter:description", content: PRESENTATION_DESCRIPTION },
      { property: "og:image", content: HOME_OG_IMAGE },
      { name: "twitter:image", content: HOME_OG_IMAGE },
      { name: "theme-color", content: "#0a0a0a" },
    ],
  }),
  component: PresentationPage,
});

function PresentationPage() {
  return <PresentationDeck />;
}
