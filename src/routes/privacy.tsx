import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { PRIVACY, PRIVACY_EN } from "@/lib/legal-content";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/privacy")({
  head: ({ matches }) => pageHead("privacy", langFromHeadMatches(matches)),
  component: () => <LegalPage docRu={PRIVACY} docEn={PRIVACY_EN} />,
});
