import { Loader2, Pause, Play, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { listElevenVoicesFn, listHeygenVoicesFn } from "@/lib/modules.functions";

export type PickedVoice = { kind: "heygen" | "eleven" | "audio"; id: string; name: string; professional?: boolean | undefined };
type VoiceRow = { id: string; name: string; language: string | null; gender: string | null; preview: string | null; professional?: boolean | undefined };

const LANGS: { id: string; label: string }[] = [
  { id: "", label: "Все языки" },
  { id: "Russian", label: "Русский" },
  { id: "English", label: "Английский" },
];
const GENDERS: { id: string; label: string }[] = [
  { id: "", label: "Любой" },
  { id: "female", label: "Женский" },
  { id: "male", label: "Мужской" },
];

/** ▶ превью голоса: один плеер на список. */
export function usePreview() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = (id: string, url: string | null) => {
    if (!url) return;
    if (playing === id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    const a = new Audio(url);
    audio.current = a;
    a.onended = () => setPlaying(null);
    void a.play().catch(() => setPlaying(null));
    setPlaying(id);
  };
  return { playing, toggle };
}

export function VoiceList({ items, selected, onPick, testId }: { items: VoiceRow[]; selected?: string | null; onPick?: (v: VoiceRow) => void; testId?: string }) {
  const { playing, toggle } = usePreview();
  return (
    <ul className="min-w-0 divide-y divide-border" data-testid={testId}>
      {items.map((v) => (
        <li key={v.id} className={cn("flex min-w-0 items-center gap-2 py-2", selected === v.id && "bg-primary/10")}>
          <button
            type="button"
            aria-label={playing === v.id ? "Пауза" : "Послушать"}
            onClick={() => toggle(v.id, v.preview)}
            disabled={!v.preview}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border disabled:opacity-40"
          >
            {playing === v.id ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <button type="button" onClick={() => onPick?.(v)} disabled={!onPick} className="min-w-0 flex-1 text-left">
            <span className="block truncate text-[14px] font-medium">{v.name}</span>
            <span className="block truncate text-[12px] text-muted-foreground">{[v.language, v.gender].filter(Boolean).join(" · ") || "\u00a0"}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type Tab = "heygen" | "eleven" | "upload";

/** Выбор голоса: голоса HeyGen, вкладка ElevenLabs (если подключён) и своя запись. Всё - у сервиса по запросу. */
export function VoicePicker({
  open,
  onOpenChange,
  elevenConnected,
  onConnectEleven,
  onPick,
  onUpload,
  selected,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  elevenConnected: boolean;
  onConnectEleven: () => void;
  onPick: (v: PickedVoice) => void;
  onUpload: (file: File) => Promise<boolean>;
  selected: string | null;
}) {
  const [tab, setTab] = useState<Tab>("heygen");
  const [query, setQuery] = useState("");
  const [lang, setLang] = useState("Russian");
  const [gender, setGender] = useState("");
  const [own, setOwn] = useState(false);
  const [items, setItems] = useState<VoiceRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = async (more = false) => {
    if (tab === "upload" || (tab === "eleven" && !elevenConnected)) return;
    setLoading(true);
    setError(null);
    try {
      const token = more ? next : null;
      const res =
        tab === "heygen"
          ? await listHeygenVoicesFn({ data: { own, language: lang || null, gender: gender || null, query: query.trim() || null, token } })
          : await listElevenVoicesFn({ data: { query: query.trim() || null, token } });
      if (!res.ok) {
        setError(res.error === "auth" ? "Сервис не принял ключ. Проверь подключение в «Модулях»." : "Не получилось загрузить голоса. Попробуй ещё раз.");
        if (!more) setItems([]);
      } else {
        let list: VoiceRow[] = res.items;
        if (tab === "eleven") {
          list = list.filter((v) => (!gender || (v.gender ?? "").toLowerCase() === gender));
        }
        setItems(more ? [...items, ...list] : list);
        setNext(res.next);
      }
    } catch {
      setError("Не получилось загрузить голоса. Попробуй ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(false), query ? 350 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, lang, gender, own, query, elevenConnected]);

  const chip = (on: boolean) =>
    cn("inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[13px] font-medium", on ? "border-foreground bg-foreground text-background" : "border-border");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="flex max-h-[88dvh] flex-col gap-3 overflow-hidden rounded-t-2xl p-4 sm:mx-auto sm:max-w-[560px]" data-testid="voice-picker">
        <SheetTitle className="text-[17px]">Выбери голос</SheetTitle>
        <div className="flex min-w-0 gap-1.5 overflow-x-auto" role="tablist">
          {(["heygen", "eleven", "upload"] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={chip(tab === t)} onClick={() => setTab(t)} data-testid={"voice-tab-" + t}>
              {t === "heygen" ? "HeyGen" : t === "eleven" ? "ElevenLabs" : "Свой файл"}
            </button>
          ))}
        </div>
        {tab === "upload" ? (
          <div className="rounded-xl border border-dashed border-border p-4 text-center">
            <p className="text-[14px]">Загрузи запись речи: mp3, wav или m4a до 10 МБ. Аватар повторит её как есть.</p>
            <input
              ref={fileRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setUploading(true);
                const ok = await onUpload(f);
                setUploading(false);
                if (ok) onOpenChange(false);
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground disabled:opacity-50"
              data-testid="voice-upload"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              Загрузить файл
            </button>
          </div>
        ) : tab === "eleven" && !elevenConnected ? (
          <div className="rounded-xl border border-border p-4" data-testid="voice-eleven-connect">
            <p className="text-[14px]">Подключи свой ElevenLabs в «Модулях» - здесь появятся твои голоса и голоса библиотеки.</p>
            <button type="button" onClick={onConnectEleven} className="mt-3 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-[14px] font-semibold text-primary-foreground">
              Подключи
            </button>
          </div>
        ) : (
          <>
            <label className="relative block min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Найти голос"
                className="h-10 w-full min-w-0 rounded-xl border border-input bg-background pl-9 pr-3 text-[16px] md:text-[14px]"
                data-testid="voice-search"
              />
            </label>
            <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-0.5">
              {tab === "heygen" && (
                <button type="button" className={chip(own)} onClick={() => setOwn(!own)}>
                  Мои голоса
                </button>
              )}
              {tab === "heygen" && !own && LANGS.map((l) => (
                <button key={l.id || "all"} type="button" className={chip(lang === l.id)} onClick={() => setLang(l.id)}>
                  {l.label}
                </button>
              ))}
              {GENDERS.map((g) => (
                <button key={g.id || "any"} type="button" className={chip(gender === g.id)} onClick={() => setGender(g.id)}>
                  {g.label}
                </button>
              ))}
            </div>
            <div className="min-h-[120px] min-w-0 flex-1 overflow-y-auto overscroll-contain">
              {error && <p className="py-3 text-[13px] text-destructive">{error}</p>}
              <VoiceList
                items={items}
                selected={selected}
                testId="voice-list"
                onPick={(v) => {
                  onPick({ kind: tab === "heygen" ? "heygen" : "eleven", id: v.id, name: v.name, professional: v.professional });
                  onOpenChange(false);
                }}
              />
              {loading && <Loader2 className="mx-auto my-3 size-5 animate-spin text-muted-foreground" />}
              {!loading && !error && !items.length && <p className="py-3 text-center text-[13px] text-muted-foreground">Голосов не нашлось</p>}
              {next && !loading && (
                <button type="button" onClick={() => void load(true)} className="mx-auto my-2 block h-9 rounded-xl border border-border px-4 text-[13px]">
                  Показать ещё
                </button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
