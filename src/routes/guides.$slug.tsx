import { createFileRoute, notFound } from "@tanstack/react-router";
import { GuideArticle } from "@/components/guides/GuidePage";
import { guideFor } from "@/lib/guides-meta";

// Тексты статей (около 100 КБ gzip) подгружаем только на страницах статей и FAQ, а не в общий бандл сайта.
export const Route = createFileRoute("/guides/$slug")({
  loader: async ({ params }) => {
    const meta = await import("@/lib/guides-meta");
    const guide = meta.guideFor("ru", params.slug);
    if (!guide) throw notFound();
    return { slug: params.slug, head: meta.guideHead(guide) };
  },
  head: ({ loaderData }) => loaderData?.head ?? {},
  component: GuidePageRoute,
});

function GuidePageRoute() {
  const { slug } = Route.useParams();
  const guide = guideFor("ru", slug);
  if (!guide) return null;
  return <GuideArticle guide={guide} />;
}
