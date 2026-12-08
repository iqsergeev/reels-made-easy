/**
 * Сохранённый выбор модели ИИ в «Чате»: localStorage для мгновенного показа
 * и user_metadata.chat_ai_model в аккаунте, чтобы выбор ехал за человеком на другие устройства
 * (так же, как язык кабинета - auth.ts savedLocale/saveLocale).
 */
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/auth-user";
import { AI_MODEL_METADATA_KEY, SMART_MODEL_ID, normalizeAiModelChoice } from "./ai-models";

const LS_KEY = "xreels.chat_ai_model";

export function readLocalAiModel(): string {
  try {
    return normalizeAiModelChoice(localStorage.getItem(LS_KEY));
  } catch {
    return SMART_MODEL_ID;
  }
}

export function writeLocalAiModel(id: string): void {
  try {
    localStorage.setItem(LS_KEY, normalizeAiModelChoice(id));
  } catch {
    /* приватный режим - просто не запоминаем локально */
  }
}

export async function loadAccountAiModel(): Promise<string | null> {
  try {
    const { data } = await getAuthUser(supabase);
    if (!data.user) return null;
    const v: unknown = data.user.user_metadata?.[AI_MODEL_METADATA_KEY];
    return typeof v === "string" ? normalizeAiModelChoice(v) : null;
  } catch {
    return null;
  }
}

export async function saveAccountAiModel(id: string): Promise<boolean> {
  try {
    const { error } = await supabase.auth.updateUser({
      data: { [AI_MODEL_METADATA_KEY]: normalizeAiModelChoice(id) },
    });
    if (error) console.error("save ai model failed", error.message);
    return !error;
  } catch {
    return false;
  }
}

/** Хук выбора модели: локально сразу, из аккаунта - после загрузки. */
export function useChatAiModel(): [string, (id: string) => void] {
  const [choice, setChoice] = useState<string>(SMART_MODEL_ID);
  useEffect(() => {
    setChoice(readLocalAiModel());
    let alive = true;
    void loadAccountAiModel().then((v) => {
      if (alive && v) {
        setChoice(v);
        writeLocalAiModel(v);
      }
    });
    return () => {
      alive = false;
    };
  }, []);
  const update = (id: string) => {
    setChoice(id);
    writeLocalAiModel(id);
    void saveAccountAiModel(id);
  };
  return [choice, update];
}
