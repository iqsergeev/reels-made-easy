import type {
  KeywordBotStatsResult,
  ListKeywordBotsResult,
  SaveKeywordBotResult,
} from "@/lib/keyword-bots.functions";
import type { KeywordBotDraft, KeywordBotPeriod } from "@/lib/keyword-bots";
import type { KeywordBotPost } from "@/lib/keyword-bots.server";

export type KeywordBotsApi = {
  list: () => Promise<ListKeywordBotsResult>;
  save: (id: string | null, draft: KeywordBotDraft) => Promise<SaveKeywordBotResult>;
  setActive: (id: string, active: boolean) => Promise<{ ok: true } | { ok: false; error: string }>;
  duplicate: (id: string, copySuffix: string) => Promise<SaveKeywordBotResult>;
  remove: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  stats: (id: string, period: KeywordBotPeriod) => Promise<KeywordBotStatsResult>;
  posts: (accountId: string) => Promise<{ ok: true; posts: KeywordBotPost[] } | { ok: false }>;
};

/** Серверные функции подгружаются при первом обращении: раздел открывают не все. */
const fns = () => import("@/lib/keyword-bots.functions");

export const defaultKeywordBotsApi: KeywordBotsApi = {
  list: async () => (await fns()).listKeywordBots(),
  save: async (id, draft) => (await fns()).saveKeywordBot({ data: { id, draft } }),
  setActive: async (id, active) => (await fns()).setKeywordBotActive({ data: { id, active } }),
  duplicate: async (id, copySuffix) =>
    (await fns()).duplicateKeywordBot({ data: { id, copySuffix } }),
  remove: async (id) => (await fns()).deleteKeywordBot({ data: { id } }),
  stats: async (id, period) => (await fns()).keywordBotStats({ data: { id, period } }),
  posts: async (accountId) => (await fns()).keywordBotPosts({ data: { accountId } }),
};
