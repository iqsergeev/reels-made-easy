import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getYapingProductionAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { readYapingEntitlement } = await import("./yaping-entitlement.server");
    const { canUseLegacyProduction } = await import("./production-launch.server");
    const [yaping, fullToolsAllowed] = await Promise.all([
      readYapingEntitlement(context.userId),
      canUseLegacyProduction(context.userId),
    ]);
    return { ...yaping, fullToolsAllowed };
  });
