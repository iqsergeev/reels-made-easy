import { getAvatarCreation } from "@/lib/avatar-creation.functions";
import { isActiveAvatarCreation } from "@/lib/avatar-creation";
import { openAvatarCreation } from "@/lib/avatar-creation-events";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Copy,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Pencil,
  Plus,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  resolveBrowserStorageUrl,
  resolveBrowserVideoUrl,
} from "@/integrations/supabase/browser-url";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  CHAT_ATTACH,
  STORAGE_REF_PREFIX,
  checkChatAttachment,
  uploadChatAttachment,
} from "@/lib/chat-attachments";
import { uploadAudioAttachment } from "@/lib/audio-upload-client";
import {
  deleteAvatar,
  importAvatarFile,
  listAvatars,
  saveAvatar,
} from "@/lib/user-avatars.functions";
import { USER_AVATAR_LIMITS, type UserAvatar, type UserAvatarFileKind } from "@/lib/user-avatars";
import type { GeneratedItem } from "@/lib/content.functions";

const COPY = {
  ru: {
    title: "Мои аватары",
    lead: "Храни здесь паспорта персонажей и подставляй их в генерацию одним нажатием.",
    add: "Добавить аватар",
    empty: "Пока нет ни одного аватара. Добавь фото, видео и описание персонажа.",
    loadError: "Не удалось загрузить аватары.",
    retry: "Повторить",
    use: "Использовать как референс",
    forImage: "Для изображения",
    forVideo: "Для видео",
    needPhoto: "Для изображения добавь хотя бы одно фото.",
    needFile: "Сначала добавь фото или видео.",
    edit: "Изменить",
    remove: "Удалить",
    newTitle: "Новый аватар",
    editTitle: "Паспорт аватара",
    formLead: "Фото и видео персонажа, описание и характеристики.",
    name: "Имя",
    namePh: "Например, Аврора",
    description: "Описание",
    descriptionPh: "Кто этот персонаж и где он появляется",
    traits: "Характеристики",
    traitsPh: "Внешность, возраст, одежда, характер, голос",
    photo: "Фото",
    video: "Видео",
    voice: "Голос",
    fromContent: "Из «Моего контента»",
    noContent: "В «Моём контенте» пока нет готовых изображений и видео.",
    save: "Сохранить",
    cancel: "Отмена",
    uploading: "Загружаю...",
    uploadError: "Не удалось загрузить файл. Проверь формат и размер.",
    tooMany: "Больше файлов этого типа добавить нельзя.",
    saveError: "Не удалось сохранить аватар.",
    limit: "Достигнут предел числа аватаров.",
    nameRequired: "Укажи имя аватара.",
    saved: "Аватар сохранён",
    confirmDelete: "Удалить аватар?",
    confirmDeleteLead: "Паспорт пропадёт из «Моих аватаров».",
    deleted: "Аватар удалён",
    deleteError: "Не удалось удалить аватар.",
    ids: "ID для агента",
    avatarId: "ID аватара",
    copied: "ID скопирован",
    removeFile: "Убрать файл",
  },
  en: {
    title: "My avatars",
    lead: "Keep character passports here and add them to a generation in one tap.",
    add: "Add avatar",
    empty: "No avatars yet. Add photos, video and a description of your character.",
    loadError: "Could not load avatars.",
    retry: "Retry",
    use: "Use as reference",
    forImage: "For an image",
    forVideo: "For a video",
    needPhoto: "Add at least one photo to use it for an image.",
    needFile: "Add a photo or a video first.",
    edit: "Edit",
    remove: "Delete",
    newTitle: "New avatar",
    editTitle: "Avatar passport",
    formLead: "Character photos and video, description and traits.",
    name: "Name",
    namePh: "For example, Aurora",
    description: "Description",
    descriptionPh: "Who this character is and where they appear",
    traits: "Traits",
    traitsPh: "Looks, age, outfit, personality, voice",
    photo: "Photo",
    video: "Video",
    voice: "Voice",
    fromContent: "From My content",
    noContent: "No ready images or videos in My content yet.",
    save: "Save",
    cancel: "Cancel",
    uploading: "Uploading...",
    uploadError: "Could not upload the file. Check its format and size.",
    tooMany: "You can't add more files of this type.",
    saveError: "Could not save the avatar.",
    limit: "You have reached the avatar limit.",
    nameRequired: "Enter the avatar name.",
    saved: "Avatar saved",
    confirmDelete: "Delete avatar?",
    confirmDeleteLead: "The passport will be removed from My avatars.",
    deleted: "Avatar deleted",
    deleteError: "Could not delete the avatar.",
    ids: "IDs for your agent",
    avatarId: "Avatar ID",
    copied: "ID copied",
    removeFile: "Remove file",
  },
};

export const avatarBtn =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-4 text-[13.5px] font-semibold text-foreground transition-colors hover:border-foreground/40 disabled:cursor-default disabled:opacity-50";
export const avatarPrimary =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-50";
export const avatarInput =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-[16px] text-foreground outline-none placeholder:text-muted-foreground focus:border-foreground/40 sm:text-[14px]";

type DraftFile = { kind: UserAvatarFileKind; path: string; name: string; url: string | null };
type Draft = { id?: string; name: string; description: string; traits: string; files: DraftFile[] };

function pathOf(ref: string): string {
  return ref.startsWith(STORAGE_REF_PREFIX) ? ref.slice(STORAGE_REF_PREFIX.length) : ref;
}

function Media({
  kind,
  url,
  alt,
  controls,
}: {
  kind: UserAvatarFileKind;
  url: string | null;
  alt: string;
  controls?: boolean;
}) {
  if (!url)
    return (
      <div className="flex size-full items-center justify-center bg-muted">
        <UserRound className="size-6 text-muted-foreground" aria-hidden="true" />
      </div>
    );
  if (kind === "image")
    return (
      <img
        src={resolveBrowserStorageUrl(url)}
        alt={alt}
        loading="lazy"
        className="size-full object-cover"
      />
    );
  if (kind === "video")
    return (
      <video
        src={resolveBrowserVideoUrl(url) + (controls ? "" : "#t=0.1")}
        muted={!controls}
        controls={controls}
        playsInline
        preload="metadata"
        className="size-full bg-black object-cover"
      />
    );
  return (
    <div className="flex size-full items-center justify-center bg-muted">
      <Mic className="size-5 text-muted-foreground" aria-hidden="true" />
    </div>
  );
}

export function MyAvatars({
  onUse,
  gallery = [],
  headerAction,
  reloadKey = 0,
}: {
  onUse: (avatar: UserAvatar, target: "image" | "video") => void;
  gallery?: GeneratedItem[];
  headerAction?: ReactNode;
  reloadKey?: number;
}) {
  const { lang } = useLang();
  const c = COPY[lang === "en" ? "en" : "ru"];
  const [items, setItems] = useState<UserAvatar[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [toDelete, setToDelete] = useState<UserAvatar | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [useOpen, setUseOpen] = useState<string | null>(null);
  const [open, setOpen] = useState<UserAvatar | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const voiceRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await listAvatars();
      if (!res.ok) setFailed(true);
      setItems(res.items);
    } catch {
      setFailed(true);
      setItems((cur) => cur ?? []);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);
  const [inProgress, setInProgress] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getAvatarCreation()
      .then((r) => {
        if (alive)
          setInProgress(
            r.creation && isActiveAvatarCreation(r.creation.status) ? r.creation.name : null,
          );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const startNew = () => {
    setPicking(false);
    setDraft({ name: "", description: "", traits: "", files: [] });
  };
  const startEdit = (a: UserAvatar) => {
    setPicking(false);
    setOpen(null);
    setDraft({
      id: a.id,
      name: a.name,
      description: a.description,
      traits: a.traits,
      files: a.files.map((f) => ({ kind: f.kind, path: pathOf(f.ref), name: f.name, url: f.url })),
    });
  };

  const addFiles = async (kind: UserAvatarFileKind, list: FileList | null) => {
    if (!list?.length || !draft) return;
    const room = USER_AVATAR_LIMITS[kind] - draft.files.filter((f) => f.kind === kind).length;
    const files = Array.from(list);
    if (files.length > room) toast.error(c.tooMany);
    const take = files.slice(0, Math.max(0, room));
    if (!take.length) return;
    setUploading(true);
    for (const file of take) {
      try {
        if (kind !== "audio" && checkChatAttachment(kind, file)) throw new Error("bad");
        const up =
          kind === "audio" ? await uploadAudioAttachment(file) : await uploadChatAttachment(file);
        const entry: DraftFile = {
          kind,
          path: up.path,
          name: file.name.slice(0, 120),
          url: up.url,
        };
        setDraft((d) => (d ? { ...d, files: [...d.files, entry] } : d));
      } catch {
        toast.error(c.uploadError);
      }
    }
    setUploading(false);
  };

  const importFromContent = async (g: GeneratedItem) => {
    if (!draft || uploading) return;
    const kind: UserAvatarFileKind = g.kind === "image" ? "image" : "video";
    if (draft.files.filter((f) => f.kind === kind).length >= USER_AVATAR_LIMITS[kind]) {
      toast.error(c.tooMany);
      return;
    }
    setUploading(true);
    try {
      const res = await importAvatarFile({ data: { contentId: g.id } });
      if (!res.ok) throw new Error("bad");
      setDraft((d) =>
        d && !d.files.some((f) => f.path === res.file.path)
          ? { ...d, files: [...d.files, res.file] }
          : d,
      );
      setPicking(false);
    } catch {
      toast.error(c.uploadError);
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (!draft || saving || uploading) return;
    if (!draft.name.trim()) {
      toast.error(c.nameRequired);
      return;
    }
    setSaving(true);
    try {
      const res = await saveAvatar({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          name: draft.name.trim(),
          description: draft.description,
          traits: draft.traits,
          files: draft.files.map((f) => ({ kind: f.kind, path: f.path, name: f.name })),
        },
      });
      if (!res.ok) {
        toast.error(
          res.error === "limit" ? c.limit : res.error === "files" ? c.uploadError : c.saveError,
        );
        return;
      }
      setItems((cur) => {
        const list = cur ?? [];
        return list.some((a) => a.id === res.avatar.id)
          ? list.map((a) => (a.id === res.avatar.id ? res.avatar : a))
          : [res.avatar, ...list];
      });
      setDraft(null);
      toast(c.saved);
    } catch {
      toast.error(c.saveError);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await deleteAvatar({ data: { id: toDelete.id } });
      if (!res.ok) throw new Error("bad");
      setItems((cur) => (cur ?? []).filter((a) => a.id !== toDelete.id));
      setToDelete(null);
      toast(c.deleted);
    } catch {
      toast.error(c.deleteError);
    } finally {
      setDeleting(false);
    }
  };

  const use = (a: UserAvatar, target: "image" | "video") => {
    setUseOpen(null);
    if (target === "image" && !a.files.some((f) => f.kind === "image")) {
      toast.error(c.needPhoto);
      return;
    }
    if (!a.files.some((f) => f.kind !== "audio")) {
      toast.error(c.needFile);
      return;
    }
    setOpen(null);
    onUse(a, target);
  };

  const copyId = (id: string) => {
    void navigator.clipboard
      ?.writeText(id)
      .then(() => toast(c.copied))
      .catch(() => undefined);
  };

  const kindLabel = (k: UserAvatarFileKind) =>
    k === "image" ? c.photo : k === "video" ? c.video : c.voice;
  const pickable = gallery
    .filter(
      (g) =>
        g.status === "ready" &&
        g.url &&
        !g.hidden &&
        (g.kind === "image" || g.kind === "video" || g.kind === "avatar"),
    )
    .slice(0, 60);

  const renderUseButton = (a: UserAvatar, key: string) => (
    <Popover open={useOpen === key} onOpenChange={(o) => setUseOpen(o ? key : null)}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(avatarPrimary, "w-full px-3")} data-testid="avatar-use">
          {c.use}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <button
          type="button"
          data-testid="avatar-use-image"
          onClick={() => use(a, "image")}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] font-semibold hover:bg-muted"
        >
          <ImageIcon className="size-4" aria-hidden="true" />
          {c.forImage}
        </button>
        <button
          type="button"
          data-testid="avatar-use-video"
          onClick={() => use(a, "video")}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] font-semibold hover:bg-muted"
        >
          <Film className="size-4" aria-hidden="true" />
          {c.forVideo}
        </button>
      </PopoverContent>
    </Popover>
  );

  return (
    <section className="mt-5 w-full min-w-0 pb-6" data-testid="my-avatars">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-[20px] font-semibold leading-tight">{c.title}</h2>
          <p className="mt-1 text-[14px] text-muted-foreground">{c.lead}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {headerAction}
          <button
            type="button"
            className={headerAction ? avatarBtn : avatarPrimary}
            onClick={startNew}
            data-testid="avatar-add"
          >
            <Plus className="size-4" aria-hidden="true" />
            {c.add}
          </button>
        </div>
      </div>

      {inProgress && (
        <button
          type="button"
          onClick={openAvatarCreation}
          data-testid="avatar-in-progress"
          className="mt-4 flex w-full max-w-[520px] cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left text-[13.5px]"
        >
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          <span className="min-w-0 break-words">
            {lang === "en" ? "Creating avatar: " : "Создаём аватар: "}
            {inProgress}
          </span>
        </button>
      )}

      {items === null ? (
        <div className="mt-6 flex justify-center py-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      ) : failed && !items.length ? (
        <div className="mt-5 max-w-[520px] rounded-2xl border border-border bg-card p-5">
          <p className="text-[14px] text-muted-foreground">{c.loadError}</p>
          <button type="button" className={cn(avatarBtn, "mt-3")} onClick={() => void load()}>
            {c.retry}
          </button>
        </div>
      ) : !items.length ? (
        <div
          className="mt-5 max-w-[520px] rounded-2xl border border-border bg-card p-5"
          data-testid="avatars-empty"
        >
          <p className="text-[14px] leading-relaxed text-muted-foreground">{c.empty}</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((a) => {
            const cover =
              a.files.find((f) => f.kind === "image") ?? a.files.find((f) => f.kind === "video");
            const counts = (["image", "video", "audio"] as const)
              .map((k) => [k, a.files.filter((f) => f.kind === k).length] as const)
              .filter(([, n]) => n > 0);
            return (
              <article
                key={a.id}
                className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
                data-testid="avatar-card"
              >
                <button
                  type="button"
                  onClick={() => setOpen(a)}
                  className="relative block aspect-[4/3] w-full cursor-pointer overflow-hidden bg-muted"
                  aria-label={a.name}
                >
                  <Media kind={cover?.kind ?? "image"} url={cover?.url ?? null} alt={a.name} />
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words text-[16px] font-semibold">{a.name}</h3>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(a)}
                        aria-label={c.edit}
                        title={c.edit}
                        data-testid="avatar-edit"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setToDelete(a)}
                        aria-label={c.remove}
                        title={c.remove}
                        data-testid="avatar-delete"
                        className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {counts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {counts.map(([k, n]) => (
                        <span
                          key={k}
                          className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11.5px] font-medium text-foreground"
                        >
                          {kindLabel(k)}: {n}
                        </span>
                      ))}
                    </div>
                  )}
                  {a.description && (
                    <p className="line-clamp-3 whitespace-pre-line break-words text-[13.5px] text-muted-foreground">
                      {a.description}
                    </p>
                  )}
                  {a.traits && (
                    <p className="line-clamp-2 whitespace-pre-line break-words text-[13px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{c.traits}: </span>
                      {a.traits}
                    </p>
                  )}
                  <div className="mt-auto pt-2">{renderUseButton(a, "card-" + a.id)}</div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto overflow-x-hidden rounded-2xl">
          {open && (
            <div className="min-w-0 space-y-4">
              <DialogTitle className="break-words pr-8 text-[20px]">{open.name}</DialogTitle>
              <DialogDescription className="sr-only">{c.editTitle}</DialogDescription>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {open.files
                  .filter((f) => f.kind !== "audio")
                  .map((f) => (
                    <div
                      key={f.id}
                      className={cn(
                        "overflow-hidden rounded-xl bg-muted",
                        f.kind === "video"
                          ? "col-span-2 aspect-video sm:col-span-3"
                          : "aspect-square",
                      )}
                    >
                      <Media kind={f.kind} url={f.url} alt={open.name} controls />
                    </div>
                  ))}
              </div>
              {open.files
                .filter((f) => f.kind === "audio" && f.url)
                .map((f) => (
                  <audio
                    key={f.id}
                    controls
                    preload="metadata"
                    src={resolveBrowserStorageUrl(f.url!)}
                    className="w-full"
                  />
                ))}
              {open.description && (
                <p className="whitespace-pre-line break-words text-[14px]">{open.description}</p>
              )}
              {open.traits && (
                <div>
                  <p className="text-[13px] font-semibold">{c.traits}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-[14px] text-muted-foreground">
                    {open.traits}
                  </p>
                </div>
              )}
              <details className="rounded-xl border border-border p-3">
                <summary className="cursor-pointer text-[13px] font-semibold">{c.ids}</summary>
                <div className="mt-2 space-y-1.5">
                  {[
                    { label: c.avatarId, id: open.id },
                    ...open.files.map((f, i) => ({
                      label: kindLabel(f.kind) + " " + (i + 1),
                      id: f.id,
                    })),
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => copyId(r.id)}
                      className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-left text-[12px] hover:bg-muted"
                    >
                      <span className="shrink-0 font-semibold">{r.label}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground">
                        {r.id}
                      </span>
                      <Copy className="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </details>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">{renderUseButton(open, "open-" + open.id)}</div>
                <button type="button" className={avatarBtn} onClick={() => startEdit(open)}>
                  {c.edit}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(draft)}
        onOpenChange={(o) => !o && !saving && !uploading && setDraft(null)}
      >
        <DialogContent
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto overflow-x-hidden rounded-2xl"
          data-testid="avatar-form"
        >
          {draft && (
            <div className="min-w-0 space-y-4">
              <div className="pr-8">
                <DialogTitle className="text-[20px]">
                  {draft.id ? c.editTitle : c.newTitle}
                </DialogTitle>
                <DialogDescription className="mt-1 text-[13.5px]">{c.formLead}</DialogDescription>
              </div>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">{c.name}</span>
                <input
                  className={avatarInput}
                  data-testid="avatar-name"
                  maxLength={USER_AVATAR_LIMITS.name}
                  value={draft.name}
                  placeholder={c.namePh}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="space-y-2">
                {draft.files.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {draft.files.map((f) => (
                      <div
                        key={f.path}
                        className="relative aspect-square overflow-hidden rounded-xl bg-muted"
                      >
                        <Media
                          kind={f.kind}
                          url={f.url ?? (f.kind === "audio" ? "-" : null)}
                          alt={f.name}
                        />
                        {f.kind === "video" && (
                          <Film
                            className="absolute bottom-1 left-1 size-4 text-white drop-shadow"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          aria-label={c.removeFile}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              files: draft.files.filter((x) => x.path !== f.path),
                            })
                          }
                          className="absolute right-1 top-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={avatarBtn}
                    disabled={uploading}
                    onClick={() => photoRef.current?.click()}
                  >
                    <ImageIcon className="size-4" aria-hidden="true" />
                    {c.photo}
                  </button>
                  <button
                    type="button"
                    className={avatarBtn}
                    disabled={uploading}
                    onClick={() => videoRef.current?.click()}
                  >
                    <Film className="size-4" aria-hidden="true" />
                    {c.video}
                  </button>
                  <button
                    type="button"
                    className={avatarBtn}
                    disabled={uploading}
                    onClick={() => voiceRef.current?.click()}
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    {c.voice}
                  </button>
                  {pickable.length > 0 && (
                    <button
                      type="button"
                      className={avatarBtn}
                      disabled={uploading}
                      onClick={() => setPicking((v) => !v)}
                    >
                      {c.fromContent}
                    </button>
                  )}
                </div>
                {uploading && (
                  <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {c.uploading}
                  </p>
                )}
                {picking && (
                  <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto rounded-xl border border-border p-2">
                    {pickable.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        disabled={uploading}
                        onClick={() => void importFromContent(g)}
                        className="relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-muted"
                      >
                        <Media
                          kind={g.kind === "image" || g.posterUrl ? "image" : "video"}
                          url={g.posterUrl ?? g.url}
                          alt=""
                        />
                        {g.kind !== "image" && (
                          <Film
                            className="absolute bottom-1 left-1 size-4 text-white drop-shadow"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  ref={photoRef}
                  type="file"
                  hidden
                  multiple
                  accept={CHAT_ATTACH.image.accept}
                  data-testid="avatar-photo-input"
                  onChange={(e) => {
                    void addFiles("image", e.target.files);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={videoRef}
                  type="file"
                  hidden
                  accept={CHAT_ATTACH.video.accept}
                  data-testid="avatar-video-input"
                  onChange={(e) => {
                    void addFiles("video", e.target.files);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={voiceRef}
                  type="file"
                  hidden
                  accept="audio/*"
                  data-testid="avatar-voice-input"
                  onChange={(e) => {
                    void addFiles("audio", e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">{c.description}</span>
                <textarea
                  className={cn(avatarInput, "min-h-20 resize-y")}
                  data-testid="avatar-description"
                  maxLength={USER_AVATAR_LIMITS.description}
                  value={draft.description}
                  placeholder={c.descriptionPh}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">{c.traits}</span>
                <textarea
                  className={cn(avatarInput, "min-h-20 resize-y")}
                  data-testid="avatar-traits"
                  maxLength={USER_AVATAR_LIMITS.traits}
                  value={draft.traits}
                  placeholder={c.traitsPh}
                  onChange={(e) => setDraft({ ...draft, traits: e.target.value })}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={avatarBtn}
                  disabled={saving || uploading}
                  onClick={() => setDraft(null)}
                >
                  {c.cancel}
                </button>
                <button
                  type="button"
                  className={avatarPrimary}
                  disabled={saving || uploading}
                  onClick={() => void submit()}
                  data-testid="avatar-save"
                >
                  {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {c.save}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(toDelete)} onOpenChange={(o) => !o && !deleting && setToDelete(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-sm rounded-2xl">
          <DialogTitle>{c.confirmDelete}</DialogTitle>
          <DialogDescription>{c.confirmDeleteLead}</DialogDescription>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={avatarBtn}
              disabled={deleting}
              onClick={() => setToDelete(null)}
            >
              {c.cancel}
            </button>
            <button
              type="button"
              className={avatarPrimary}
              disabled={deleting}
              onClick={() => void confirmDelete()}
              data-testid="avatar-delete-confirm"
            >
              {c.remove}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
