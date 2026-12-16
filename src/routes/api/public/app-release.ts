import { createFileRoute } from "@tanstack/react-router";
import { deployedAppReleaseResponse } from "@/lib/app-release";

/** Public build ID only. No account lookup, runtime secret or environment data. */
export const Route = createFileRoute("/api/public/app-release")({
  server: { handlers: { GET: deployedAppReleaseResponse } },
});
