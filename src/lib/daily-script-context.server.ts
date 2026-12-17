import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthorContextInput } from "./author-context";
import { loadAuthorContext } from "./author-context.server";
import { loadRecentProductionInstagramContext } from "./production-text-context.server";

/** A new daily script must honor the same report freshness as manual Production text. */
export async function loadDailyScriptContext(db: SupabaseClient, req: AuthorContextInput) {
  if (req.accountId === null) return loadAuthorContext(db, req);
  return (
    (await loadRecentProductionInstagramContext(db, { ...req, accountId: req.accountId }))
      ?.author ?? null
  );
}
