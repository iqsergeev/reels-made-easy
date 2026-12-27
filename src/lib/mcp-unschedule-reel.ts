import { z } from "zod";
import type { UnscheduleResult } from "./reel-unschedule.server";

export const mcpUnscheduleReelArgs = z
  .object({
    reelId: z.string().uuid(),
  })
  .strict();

export type McpUnscheduleReelArgs = { reelId: string };

export type McpUnscheduleReelDeps = {
  unschedule: (userId: string, reelId: string) => Promise<UnscheduleResult>;
};

export async function realUnscheduleReelDeps(): Promise<McpUnscheduleReelDeps> {
  return {
    unschedule: async (userId, reelId) => {
      const { unscheduleReelForUser } = await import("./reel-unschedule.server");
      return unscheduleReelForUser(userId, reelId);
    },
  };
}

/** MCP unschedule_reel / cancel_reel: снять ролик с медиаплана и отменить отложенную публикацию, файл остаётся. */
export async function unscheduleReelForMcp(
  userId: string,
  args: McpUnscheduleReelArgs,
  deps: McpUnscheduleReelDeps,
): Promise<{ ok: true; payload: Record<string, unknown> } | { ok: false; text: string }> {
  const res = await deps.unschedule(userId, args.reelId);
  if (!res.ok) {
    const text =
      res.error === "notFound"
        ? "Ролик не найден среди твоих роликов. Возьми id из get_calendar или list_library."
        : res.error === "locked"
          ? "Этот ролик уже опубликован или сейчас публикуется, снять его с плана нельзя."
          : res.error === "publish"
            ? "Не получилось отменить отложенную публикацию. Ролик остался в плане, попробуй ещё раз."
            : "Не получилось сохранить изменения. Попробуй ещё раз.";
    return { ok: false, text };
  }
  return {
    ok: true,
    payload: {
      reelId: res.reelId,
      source: res.source,
      planStatus: "unplanned",
      planStatusLabel: "не в плане",
      alreadyUnplanned: res.alreadyUnplanned,
      externalScheduled: res.externalScheduled,
      externalCancelled: res.externalCancelled,
      cancelledExternalPosts: res.cancelledPostIds.length,
      previousScheduledFor: res.previousScheduledFor,
      publishStatus: res.publishStatus,
      fileKept: true,
      message: res.alreadyUnplanned
        ? "Ролик и так не стоял в плане. Файл остаётся в «Моём контенте»."
        : res.externalScheduled
          ? "Отложенная публикация отменена, ролик снят с плана. Файл остаётся в «Моём контенте»."
          : "Ролик снят с плана. Файл остаётся в «Моём контенте».",
    },
  };
}
