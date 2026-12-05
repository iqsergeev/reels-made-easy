import { createFileRoute, notFound } from "@tanstack/react-router";
import { GuideArticle } from "@/components/guides/GuidePage";
import { guideFor, guideHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/guides/$slug")({
  loader: ({ params }) => {
    if (!guideFor("ru", params.slug)) throw notFound();
    return { slug: params.slug };
  },
  head: ({ params }) => {
    const guide = guideFor("ru", params.slug);
    return guide ? guideHead(guide) : {};
  },
  component: GuidePageRoute,
});

function GuidePageRoute() {
  const { slug } = Route.useParams();
  const guide = guideFor("ru", slug);
  if (!guide) return null;
  return <GuideArticle guide={guide} />;
}
