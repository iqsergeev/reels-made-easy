import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileText, Image as ImageIcon, Link2, LoaderCircle, Plus, Video, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  CHAT_ATTACH,
  checkChatAttachment,
  formatSize,
  normalizeContentLink,
  storageRef,
  uploadChatAttachment,
  type ChatAttachKind,
} from "@/lib/chat-attachments";
import {
  clearChatUploadError,
  getChatPendingUploads,
  getChatUploadError,
  setChatUploadError,
  startChatAttachmentUpload,
  useOkiChatActivity,
} from "@/lib/oki-chat-activity";

export type ChatAttachLabels = {
  plus: string;
  image: string;
  imageHint: string;
  file: string;
  fileHint: string;
  video: string;
  videoHint: string;
  content: string;
  contentHint: string;
  linkPlaceholder: string;
  linkAdd: string;
  linkInvalid: string;
  errType: string;
  errSize: (max: string) => string;
  errUpload: string;
  uploading: string;
  remove: string;
  attached: (name: string) => string;
  linkLine: (url: string) => string;
};

export type ChatAttachmentItem = {
  id: string;
  name: string;
  kind: ChatAttachKind;
  url: string | null;
};

type Pending = {
  id: string;
  name: string;
  kind: ChatAttachKind;
  progress: number;
  preview?: string;
};

/** Кнопка «+» в поле ввода чата: меню вложений (картинка, файл, видео, ссылка на контент). */
export function ChatAttachMenu({
  labels,
  chatId,
  onInsert,
  onAttach,
  onUploadingChange,
  buttonClassName,
  testId = "assistant-start-plus",
}: {
  labels: ChatAttachLabels;
  /** ID чата OKI для фоновых загрузок, переживающих переключение чатов. */
  chatId?: string | null | undefined;
  /** Дописать строку в поле сообщения (ссылка на контент). */
  onInsert: (line: string) => void;
  /** Файл загружен: родитель показывает его карточкой над полем, а не длинной ссылкой в тексте. */
  onAttach?: (item: ChatAttachmentItem) => void;
  /** Идёт загрузка файла - отправку лучше подождать. */
  onUploadingChange?: (uploading: boolean) => void;
  buttonClassName?: string;
  testId?: string;
}) {
  const storeBacked = chatId !== undefined;
  const activity = useOkiChatActivity();
  const [open, setOpen] = useState(false);
  const [linkMode, setLinkMode] = useState(false);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState<Pending[]>([]);
  const inputs = {
    image: useRef<HTMLInputElement>(null),
    file: useRef<HTMLInputElement>(null),
    video: useRef<HTMLInputElement>(null),
  };

  const pending: readonly Pending[] = storeBacked
    ? getChatPendingUploads(activity, chatId)
    : localPending;
  const error = storeBacked ? getChatUploadError(activity, chatId) : localError;

  const setErrorMessage = (msg: string | null) => {
    if (storeBacked) {
      if (msg) setChatUploadError(chatId, msg);
      else clearChatUploadError(chatId);
    } else {
      setLocalError(msg);
    }
  };

  const uploading = pending.length > 0;
  useEffect(() => {
    onUploadingChange?.(uploading);
  }, [uploading, onUploadingChange]);

  const pick = (kind: ChatAttachKind) => {
    setErrorMessage(null);
    inputs[kind].current?.click();
  };

  const onFile = async (kind: ChatAttachKind, file: File | undefined) => {
    if (!file) return;
    const bad = checkChatAttachment(kind, file);
    if (bad === "type") {
      setErrorMessage(labels.errType);
      return;
    }
    if (bad === "size") {
      setErrorMessage(labels.errSize(formatSize(CHAT_ATTACH[kind].maxBytes)));
      return;
    }
    if (storeBacked) {
      void startChatAttachmentUpload({
        chatId,
        file,
        kind,
        errorMessage: labels.errUpload,
        ...(onAttach ? { onComplete: onAttach } : {}),
      });
      return;
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const preview =
      kind === "image" && typeof URL !== "undefined" ? URL.createObjectURL(file) : undefined;
    setLocalPending((p) => [
      ...p,
      { id, name: file.name, kind, progress: 0, ...(preview ? { preview } : {}) },
    ]);
    try {
      const res = await uploadChatAttachment(file, (loaded, total) => {
        const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
        setLocalPending((p) => p.map((x) => (x.id === id ? { ...x, progress: pct } : x)));
      });
      if (onAttach)
        onAttach({ id, name: file.name, kind, url: res.path ? storageRef(res.path) : res.url });
      else
        onInsert(
          res.url ? `${labels.attached(file.name)}: ${res.url}` : labels.attached(file.name),
        );
    } catch {
      setLocalError(labels.errUpload);
    } finally {
      setLocalPending((p) => p.filter((x) => x.id !== id));
      if (preview) URL.revokeObjectURL(preview);
    }
  };

  const addLink = () => {
    const url = normalizeContentLink(link);
    if (!url) {
      setLinkError(true);
      return;
    }
    onInsert(labels.linkLine(url));
    setLink("");
    setLinkError(false);
    setLinkMode(false);
    setOpen(false);
  };

  const item = (
    kind: ChatAttachKind | "content",
    icon: ReactNode,
    title: string,
    hint: string,
    onSelect: () => void,
  ) => (
    <DropdownMenuItem
      data-testid={`chat-attach-${kind}`}
      onSelect={(e) => {
        if (kind === "content") e.preventDefault();
        onSelect();
      }}
      className="chat-menu-item flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-foreground [&>svg]:size-5">
        {icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-[15px] font-semibold leading-snug text-foreground">{title}</span>
        <span className="text-[13px] leading-snug text-muted-foreground">{hint}</span>
      </span>
    </DropdownMenuItem>
  );

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            setLinkMode(false);
            setLinkError(false);
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid={testId}
            aria-label={labels.plus}
            title={labels.plus}
            className={cn(
              "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors",
              buttonClassName ?? "chat-round-btn",
            )}
          >
            <Plus
              className={cn("size-5 transition-transform", open && "rotate-45")}
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          data-testid="chat-attach-menu"
          className="chat-menu w-[min(340px,calc(100vw-24px))] rounded-3xl p-2"
        >
          {linkMode ? (
            <div className="space-y-2 p-1" data-testid="chat-attach-link-form">
              <p className="px-1 text-[14px] font-semibold">{labels.content}</p>
              <input
                autoFocus
                type="url"
                inputMode="url"
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setLinkError(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addLink();
                  }
                }}
                placeholder={labels.linkPlaceholder}
                aria-label={labels.linkPlaceholder}
                data-testid="chat-attach-link-input"
                className="h-11 w-full min-w-0 rounded-xl border border-border bg-transparent px-3 text-[16px] text-foreground outline-none placeholder:text-muted-foreground"
              />
              {linkError && (
                <p className="px-1 text-[13px] text-destructive" role="alert">
                  {labels.linkInvalid}
                </p>
              )}
              <button
                type="button"
                onClick={addLink}
                data-testid="chat-attach-link-add"
                className="chat-send-btn inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-full text-[14px] font-semibold"
              >
                {labels.linkAdd}
              </button>
            </div>
          ) : (
            <>
              {item("image", <ImageIcon aria-hidden="true" />, labels.image, labels.imageHint, () =>
                pick("image"),
              )}
              {item("file", <FileText aria-hidden="true" />, labels.file, labels.fileHint, () =>
                pick("file"),
              )}
              {item("video", <Video aria-hidden="true" />, labels.video, labels.videoHint, () =>
                pick("video"),
              )}
              {item(
                "content",
                <Link2 aria-hidden="true" />,
                labels.content,
                labels.contentHint,
                () => setLinkMode(true),
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {(Object.keys(inputs) as ChatAttachKind[]).map((kind) => (
        <input
          key={kind}
          ref={inputs[kind]}
          type="file"
          accept={CHAT_ATTACH[kind].accept}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`chat-attach-input-${kind}`}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            void onFile(kind, f);
          }}
        />
      ))}
      {(pending.length > 0 || error) && (
        <div
          className="chat-attach-status pointer-events-none order-first flex w-full basis-full flex-wrap gap-2 px-1 pb-1 pt-0.5"
          data-testid="chat-attach-status"
        >
          {pending.map((p) => (
            <span
              key={p.id}
              className="chat-menu pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-[13px]"
            >
              {p.preview ? (
                <img src={p.preview} alt="" className="size-6 rounded-md object-cover" />
              ) : (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              )}
              <span className="min-w-0 truncate">{p.name}</span>
              <span className="tabular-nums text-muted-foreground">
                {labels.uploading} {p.progress}%
              </span>
            </span>
          ))}
          {error && (
            <span
              className="chat-menu pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-[13px]"
              role="alert"
              data-testid="chat-attach-error"
            >
              <span className="min-w-0">{error}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label={labels.remove}
                className="shrink-0 cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
      )}
    </>
  );
}
