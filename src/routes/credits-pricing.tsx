import { createFileRoute } from "@tanstack/react-router";
import { CreditsPricingPage } from "@/components/pricing/CreditsPricingPage";
import { getPublicCreditsPricing } from "@/lib/credits-pricing.functions";
import { langFromHeadMatches, pageHead } from "@/lib/page-meta";

export const Route = createFileRoute("/credits-pricing")({
  loader: async () => getPublicCreditsPricing(),
  head: ({ matches }) => pageHead("credits-pricing", langFromHeadMatches(matches)),
  component: function CreditsPricingRoute() {
    const data = Route.useLoaderData();
    return <CreditsPricingPage data={data} />;
  },
});
