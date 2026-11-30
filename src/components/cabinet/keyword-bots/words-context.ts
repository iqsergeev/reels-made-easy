import { createContext, useContext } from "react";
import { normalizeKeyword } from "@/lib/keyword-bots";

/** Слова, на которые сейчас отвечают включённые боты «Кодовых слов» (метка «бот» в «Календаре»). */
export type KeywordBotWords = { words: ReadonlySet<string>; any: boolean };
export const KeywordBotWordsContext = createContext<KeywordBotWords>({
  words: new Set(),
  any: false,
});

export function useKeywordBotCovers(codeWord: string | null | undefined): boolean {
  const ctx = useContext(KeywordBotWordsContext);
  if (!codeWord) return false;
  return ctx.any || ctx.words.has(normalizeKeyword(codeWord));
}
