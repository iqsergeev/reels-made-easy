import { createFileRoute, notFound } from "@tanstack/react-router";
import { GuideArticle } from "@/components/guides/GuidePage";
import { guideFor, guideHead } from "@/lib/guides-meta";

export const Route = createFileRoute("/en/guides/$slug")({
  loader: ({ params }) => {
    if (!guideFor("en", params.slug)) throw notFound();
    return { slug: params.slug };
  },
  head: ({ params }) => {
    const guide = guideFor("en", params.slug);
    return guide ? guideHead(guide) : {};
  },
  component: GuidePageRoute,
});

function GuidePageRoute() {
  const { slug } = Route.useParams();
  const guide = guideFor("en", slug);
  if (!guide) return null;
  return <GuideArticle guide={guide} />;
}
