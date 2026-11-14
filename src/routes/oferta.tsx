import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/legal/LegalPage";
import { OFERTA, OFERTA_EN } from "@/lib/legal-content";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/oferta")({
  head: ({ matches }) => pageHead("oferta", langFromHeadMatches(matches)),
  component: () => <LegalPage docRu={OFERTA} docEn={OFERTA_EN} />,
});
