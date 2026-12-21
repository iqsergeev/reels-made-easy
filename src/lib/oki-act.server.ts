import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { parseHelpTurns } from "./chat-help-turns";
import type { OkiActKind } from "./oki-act";

export async function loadOkiActWithoutAsking(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from("profiles").select("oki_act_without_asking").eq("user_id", userId).maybeSingle();
  if (error) {
    // Колонки ещё нет (миграция не применена) - как выключено.
    console.error("oki act setting read failed", error.code ?? "error");
    return false;
  }
  const row = data as { oki_act_without_asking?: boolean } | null;
  return Boolean(row?.oki_act_without_asking);
}
export type PendingOkiAct = {
  action: OkiActKind;
  userText?: string | undefined;
  hasWorkshopReel?: boolean | undefined;
};

export async function loadLastAskAct(userId: string): Promise<PendingOkiAct | null> {
  const { data, error } = await supabaseAdmin.from("onboarding_chats").select("help_turns").eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("oki act pending read failed", error.code ?? "error");
    return null;
  }
  const turns = parseHelpTurns((data as { help_turns?: unknown } | null)?.help_turns);
  const hasWorkshopReel = turns.some((t) => Boolean(t.workshopDraftId));
  for (let i = turns.length - 1; i >= 0; i--) {
    const answer = turns[i]?.answer;
    if (answer && answer.kind === "ask_act") {
      return {
        action: answer.action,
        ...(turns[i]?.user ? { userText: turns[i]!.user } : {}),
        hasWorkshopReel,
      };
    }
    if (turns[i]?.answer) break;
  }
  return null;
}
