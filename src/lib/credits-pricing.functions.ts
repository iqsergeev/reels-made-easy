import { createServerFn } from "@tanstack/react-start";
import {
  buildPublicCreditsPricingCatalog,
  type PublicCreditsPricingPayload,
} from "./credits-pricing-catalog";

/** Публичная серверная функция актуального прайса моделей в кредитах на текущий день. */
export const getPublicCreditsPricing = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicCreditsPricingPayload> => {
    const [{ getActiveProviders }, { generationUsdRubRate }] = await Promise.all([
      import("./providers/generation-router.server"),
      import("./providers/generation-pricing"),
    ]);
    const activeProviders = getActiveProviders(process.env);
    const fxRate = generationUsdRubRate(process.env);
    return buildPublicCreditsPricingCatalog({
      activeProviders: activeProviders.length > 0 ? activeProviders : ["kie"],
      fxRate,
    });
  },
);
