import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileVideo, LoaderCircle, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { Lead } from "./ChoiceChip";
import type { NicheId } from "@/lib/cabinet-content";

const STEPS = [
  { n: "01", title: "Сортировка", note: "Сами разложим по сюжетам и уберём брак" },
  { n: "02", title: "Хуки под нишу", note: "Напишем по механикам из роликов-миллионников" },
  { n: "03", title: "Монтаж", note: "Соберём столько роликов, сколько нужно на период" },
];

const MAX_VIDEOS = 50;
const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
const VIDEO_BUCKET = "reel-source-videos";

type UploadStatus = "queued" | "uploading" | "uploaded" | "error";
type VideoFile = { file: File; id: string; status: UploadStatus; path?: string };

function fileLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function StartStep({ onQueued, niche }: { onQueued: () => void; niche: NicheId | "" }) {
  const input = useRef<HTMLInputElement>(null);
  const queueBatch = useServerFn(createReelBatch);
  const [files, setFiles] = useState<VideoFile[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    const picked = Array.from(fileList);
    const invalid = picked.find((file) => !file.type.startsWith("video/"));
    if (invalid) {
      setError("Выбери видеофайлы: MP4, MOV или другой поддерживаемый формат.");
      return;
    }
    const tooLarge = picked.find((file) => file.size > MAX_VIDEO_SIZE);
    if (tooLarge) {
      setError("Один файл может весить до 500 МБ.");
      return;
    }
    setFiles((current) => {
      const known = new Set(
        current.map(({ file }) => `${file.name}:${file.size}:${file.lastModified}`),
      );
      const next = picked.filter(
        (file) => !known.has(`${file.name}:${file.size}:${file.lastModified}`),
      );
      if (current.length + next.length > MAX_VIDEOS) {
        setError(`За одну партию можно добавить до ${MAX_VIDEOS} видео.`);
        return current;
      }
      setError("");
      return [
        ...current,
        ...next.map((file) => ({ file, id: crypto.randomUUID(), status: "queued" as const })),
      ];
    });
  }

  function updateFile(id: string, patch: Partial<VideoFile>) {
    setFiles((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  async function uploadAndStart() {
    setError("");
    setUploading(true);
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setUploading(false);
      setError("Сессия закончилась. Войди в кабинет ещё раз и повтори загрузку.");
      return;
    }

    const failures: string[] = [];
    const uploaded = new Map(
      files.filter((item) => item.path).map((item) => [item.id, item.path!]),
    );
    for (const item of files) {
      if (item.status === "uploaded" && item.path) continue;
      updateFile(item.id, { status: "uploading" });
      const fileName = item.file.name.replaceAll(/[\\/]/g, "_");
      const path = `${data.user.id}/${item.id}-${fileName}`;
      const { error: uploadError } = await supabase.storage
        .from(VIDEO_BUCKET)
        .upload(path, item.file, {
          cacheControl: "3600",
          contentType: item.file.type,
          upsert: false,
        });
      if (uploadError) {
        updateFile(item.id, { status: "error" });
        failures.push(item.file.name);
      } else {
        uploaded.set(item.id, path);
        updateFile(item.id, { status: "uploaded", path });
      }
    }
    setUploading(false);
    if (failures.length > 0) {
      setError(
        `Не удалось загрузить: ${failures.join(", ")}. Проверь соединение и попробуй ещё раз.`,
      );
      return;
    }
    const result = await queueBatch({
      data: {
        assets: files.map((item) => ({
          path: uploaded.get(item.id) ?? item.path ?? "",
          name: item.file.name,
          size: item.file.size,
          contentType: item.file.type,
        })),
        niche: niche || null,
        lang: (localStorage.getItem("reels-lang") ?? navigator.language).toLowerCase().startsWith("en") ? "en" : "ru",
      },
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onQueued();
  }

  return (
    <>
      <h1 className="text-[32px] leading-tight">Новая партия Reels</h1>
      <Lead>
        Закинь видео — остальное сделаем сами: отсортируем, напишем хуки под твою нишу и смонтируем
        партию роликов на две недели вперёд.
      </Lead>

      <input
        ref={input}
        type="file"
        accept="video/*"
        multiple
        className="sr-only"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />

      <div
        className={`mt-6 flex flex-col items-center gap-3 rounded-lg border-2 border-dashed bg-stage px-6 py-12 text-center transition-colors ${
          dragging ? "border-brand" : "border-input"
        }`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <svg
          width="44"
          height="44"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="text-brand"
        >
          <path d="M12 16V4" />
          <path d="M7 9l5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <div className="font-display text-[19px] font-semibold">Перетащи сюда видео из галереи</div>
        <div className="text-sm text-muted-foreground">
          Прогулки, кафе, дорога, работа. Снимать ничего не нужно.
        </div>
        <Button variant="hero" size="xl" className="mt-2" onClick={() => input.current?.click()}>
          <Upload aria-hidden="true" />
          Выбрать файлы
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {files.length > 0 && (
        <section className="mt-4 max-w-[820px] rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">Выбрано видео: {files.length}</p>
            <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
              Добавить ещё
            </Button>
          </div>
          <ul className="mt-3 divide-y divide-border">
            {files.map((item, index) => (
              <li key={item.id} className="flex min-w-0 items-center gap-3 py-2">
                <FileVideo className="size-5 shrink-0 text-brand" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm">{item.file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {item.status === "uploaded"
                    ? "Загружено"
                    : item.status === "uploading"
                      ? "Загружаем…"
                      : item.status === "error"
                        ? "Ошибка"
                        : fileLabel(item.file.size)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Убрать ${item.file.name}`}
                  disabled={uploading}
                  onClick={() =>
                    setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))
                  }
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="hero"
            size="xl"
            className="mt-5"
            onClick={() => void uploadAndStart()}
            disabled={uploading}
          >
            {uploading && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {uploading ? "Загружаем видео…" : "Загрузить и собрать партию"}
          </Button>
        </section>
      )}

      <div className="mt-9 grid max-w-[820px] gap-3 sm:grid-cols-3">
        {STEPS.map((s) => (
          <div key={s.n} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="font-display text-[13px] text-brand">{s.n}</div>
            <div className="mt-2 font-semibold">{s.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{s.note}</div>
          </div>
        ))}
      </div>
    </>
  );
}
