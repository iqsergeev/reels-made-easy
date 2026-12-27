import { createFileRoute } from "@tanstack/react-router";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";
import { generationUsdRubRate } from "@/lib/providers/generation-pricing";
import { getActiveProviders } from "@/lib/providers/generation-router.server";

/**
 * Публичный JSON актуального прайса моделей xReels в кредитах на текущий день.
 * Без секретов, закупочных цен и внутренних названий провайдеров.
 */
export const Route = createFileRoute("/api/public/credits-pricing")({
  server: {
    handlers: {
      GET: () => {
        const activeProviders = getActiveProviders(process.env);
        const fxRate = generationUsdRubRate(process.env);
        const payload = buildPublicCreditsPricingCatalog({
          activeProviders: activeProviders.length > 0 ? activeProviders : ["kie"],
          fxRate,
        });
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
