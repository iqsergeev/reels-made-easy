import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";

function safeTokenEqual(a: string, b: string): boolean {
  const ha = createHmac("sha256", "tok").update(a).digest();
  const hb = createHmac("sha256", "tok").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

function authorized(request: Request, expected: string | undefined): boolean {
  if (!expected) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const headerTok = request.headers.get("x-worker-token")?.trim() ?? "";
  const provided = bearer || headerTok;
  return Boolean(provided) && safeTokenEqual(provided, expected);
}

async function handleTick(request: Request): Promise<Response> {
  if (!authorized(request, process.env["RENDER_WORKER_TOKEN"])) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const [{ supabaseAdmin }, srv] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/lib/comment-autoreplies.server"),
  ]);

  const url = new URL(request.url);
  const skipPoll = url.searchParams.get("poll") === "0";
  const poll = skipPoll
    ? { polledAccounts: 0, enqueued: 0 }
    : await srv.pollEnabledAccountsForNewComments(supabaseAdmin);
  const processed = await srv.processPendingAutoreplies(supabaseAdmin);

  return Response.json(
    { ok: true, poll, ...processed },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/public/worker/comment-autoreplies")({
  server: {
    handlers: {
      POST: ({ request }) => handleTick(request),
      GET: ({ request }) => handleTick(request),
    },
  },
});
