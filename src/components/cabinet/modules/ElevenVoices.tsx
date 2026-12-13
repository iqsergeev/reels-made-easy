import { Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { listElevenVoicesFn } from "@/lib/modules.functions";
import type { ElevenVoice } from "@/lib/elevenlabs.server";
import { VoiceList } from "./VoicePicker";

/** Голоса ElevenLabs пользователя (у сервиса по запросу): ими озвучиваются видео с аватаром, позже - другие видео с голосом. */
export function ElevenVoices() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ElevenVoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await listElevenVoicesFn({ data: { query: query.trim() || null } });
        if (res.ok) setItems(res.items);
        else setError(res.error === "auth" ? "ElevenLabs не принял ключ. Проверь подключение." : "Не получилось загрузить голоса.");
      } catch {
        setError("Не получилось загрузить голоса.");
      } finally {
        setLoading(false);
      }
    }, query ? 350 : 0);
    return () => clearTimeout(t);
  }, [query]);
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-card p-4 dark:bg-muted" data-testid="eleven-voices">
      <p className="text-[15px] font-semibold">Голоса для озвучки</p>
      <p className="mt-1 text-[13px] text-muted-foreground">Эти голоса доступны при создании видео с аватаром - вкладка «ElevenLabs» в выборе голоса.</p>
      <label className="relative mt-3 block min-w-0">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти голос" className="h-10 w-full min-w-0 rounded-xl border border-input bg-background pl-9 pr-3 text-[16px] md:text-[14px]" />
      </label>
      {error && <p className="mt-2 text-[13px] text-destructive">{error}</p>}
      <VoiceList items={items} />
      {loading && <Loader2 className="mx-auto my-3 size-5 animate-spin text-muted-foreground" />}
    </section>
  );
}
