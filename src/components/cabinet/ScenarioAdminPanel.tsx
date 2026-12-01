import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, Music, RefreshCw, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import {
  scenarioAdminAddTrack,
  scenarioAdminOverview,
  scenarioAdminSync,
  scenarioAdminTrackUpload,
  scenarioAdminUpdateTrack,
  type ScenarioAdminOverview,
} from "@/lib/scenario-samples.functions";

const STATUS_LABEL: Record<string, string> = {
  active: "активны",
  pending: "ждут сбора",
  review: "нужна проверка",
  inactive: "неактивны",
};

const AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
] as const;
type AudioType = (typeof AUDIO_TYPES)[number];

function today(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function when(iso: string | null): string {
  if (!iso) return "ещё не было";
  return (
    new Date(iso).toLocaleString("ru-RU", {
      timeZone: "Europe/Moscow",
      dateStyle: "short",
      timeStyle: "short",
    }) + " МСК"
  );
}

/**
 * Админка «Сценарных роликов» (1.168, только администратор): образцы из таблицы владельца
 * и подборка трендовых треков, которые воркер вшивает в сценарные ролики.
 */
export function ScenarioAdminPanel() {
  const load = useServerFn(scenarioAdminOverview);
  const sync = useServerFn(scenarioAdminSync);
  const uploadUrl = useServerFn(scenarioAdminTrackUpload);
  const addTrack = useServerFn(scenarioAdminAddTrack);
  const updateTrack = useServerFn(scenarioAdminUpdateTrack);
  const [view, setView] = useState<ScenarioAdminOverview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState("");

  const reload = useCallback(async () => {
    try {
      setView(await load());
    } catch {
      setView({ ok: false, error: "Не удалось загрузить." });
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runSync = async () => {
    setBusy("sync");
    setNote("");
    try {
      const res = await sync();
      setView(res);
      if ("sync" in res && res.sync) setNote(res.sync);
    } finally {
      setBusy(null);
    }
  };

  const upload = async () => {
    if (!file) return;
    const type = (AUDIO_TYPES as readonly string[]).includes(file.type)
      ? (file.type as AudioType)
      : "audio/mpeg";
    setBusy("upload");
    setNote("");
    try {
      const signed = await uploadUrl({
        data: { name: file.name, contentType: type, size: file.size },
      });
      if (!signed.ok) {
        setNote(signed.error);
        return;
      }
      const { error } = await supabase.storage
        .from("scenario-music")
        .uploadToSignedUrl(signed.path, signed.token, file, { contentType: type });
      if (error) {
        setNote("Файл не загрузился. Попробуй ещё раз.");
        return;
      }
      const res = await addTrack({
        data: {
          path: signed.path,
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          contentType: type,
          size: file.size,
          actualFrom: from || today(),
          actualUntil: until || null,
        },
      });
      setView(res);
      if (res.ok) {
        setFile(null);
        setTitle("");
        setUntil("");
        setNote("Трек добавлен.");
      } else setNote(res.error);
    } finally {
      setBusy(null);
    }
  };

  const change = async (id: string, patch: { enabled?: boolean; remove?: boolean }) => {
    setBusy(id);
    try {
      setView(await updateTrack({ data: { id, ...patch } }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      className="mb-8 min-w-0 max-w-[1100px] rounded-lg border border-dashed border-border bg-card p-4"
      data-testid="scenario-admin"
      aria-labelledby="scenario-admin-title"
    >
      <h2 id="scenario-admin-title" className="text-lg font-semibold">
        Админка: сценарные ролики
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Видно только администратору.</p>
      {!view && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" /> Загружаю…
        </p>
      )}
      {view && !view.ok && <p className="mt-3 text-sm text-destructive">{view.error}</p>}
      {view?.ok && (
        <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Образцы из таблицы</h3>
            <p className="mt-1 text-sm">
              В генерации: <b>{view.usable}</b>
              {Object.entries(view.counts).map(([k, v]) => (
                <span key={k} className="ml-2 text-muted-foreground">
                  {STATUS_LABEL[k] ?? k}: {v}
                </span>
              ))}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Последнее обновление: {when(view.lastSyncAt)}. Само - раз в сутки.
            </p>
            {view.lastError && <p className="mt-1 text-xs text-destructive">{view.lastError}</p>}
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={busy !== null}
              onClick={() => void runSync()}
            >
              {busy === "sync" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />} Обновить
              сейчас
            </Button>
            {note && (
              <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
                {note}
              </p>
            )}
            {view.samples.some((s) => s.status === "review" || s.status === "pending") && (
              <ul className="mt-2 space-y-1 text-xs">
                {view.samples
                  .filter((s) => s.status === "review" || s.status === "pending")
                  .slice(0, 20)
                  .map((s) => (
                    <li key={s.code} className="min-w-0 break-words">
                      <a href={s.url} target="_blank" rel="noreferrer" className="underline">
                        {s.code}
                      </a>{" "}
                      - {STATUS_LABEL[s.status] ?? s.status}
                      {s.lastError ? ` (${s.lastError})` : ""}
                    </li>
                  ))}
              </ul>
            )}
          </div>
          <div className="min-w-0">
            <h3 className="flex items-center gap-1 text-sm font-semibold">
              <Music className="size-4" aria-hidden="true" /> Трендовые треки
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Воркер вшивает актуальный трек в каждый сценарный ролик. Нет актуальных - ролик
              собирается со своим звуком.
            </p>
            {view.tracks.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">Подборка пустая.</p>
            )}
            <ul className="mt-2 space-y-2">
              {view.tracks.map((t) => (
                <li key={t.id} className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate" title={t.title}>
                    {t.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t.actualFrom} - {t.actualUntil ?? "без срока"}
                    {t.current ? " · актуален" : ""}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void change(t.id, { enabled: !t.enabled })}
                  >
                    {t.enabled ? "Выключить" : "Включить"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Удалить ${t.title}`}
                    disabled={busy !== null}
                    onClick={() => void change(t.id, { remove: true })}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2">
              <Input
                type="file"
                accept="audio/*"
                className="min-w-0 sm:col-span-2"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                aria-label="Файл трека"
              />
              <Input
                placeholder="Название"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-w-0 sm:col-span-2"
              />
              <label className="min-w-0 text-xs text-muted-foreground">
                Актуален с
                <Input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="mt-1"
                />
              </label>
              <label className="min-w-0 text-xs text-muted-foreground">
                по (пусто - без срока)
                <Input
                  type="date"
                  value={until}
                  onChange={(e) => setUntil(e.target.value)}
                  className="mt-1"
                />
              </label>
            </div>
            <Button
              size="sm"
              className="mt-2"
              disabled={!file || busy !== null}
              onClick={() => void upload()}
            >
              {busy === "upload" ? <LoaderCircle className="animate-spin" /> : <Upload />} Загрузить
              трек
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
