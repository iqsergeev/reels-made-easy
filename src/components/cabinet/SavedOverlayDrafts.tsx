import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listSavedOverlayDrafts, type SavedOverlayDraft } from "@/lib/overlay-source-copy.functions";
import { buildWorkshopDrafts, deleteWorkshopDraft, getWorkshopPlayback } from "@/lib/workshop-drafts.functions";
import { approveReel } from "@/lib/reel-approval.functions";
import { scenarioScreenParagraphs, SCENARIO_TEXT_MAX } from "@/lib/scenario-samples";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { OverlayPreviewDialog } from "./OverlayPreviewDialog";

/** Черновики подложек, сохранённые из чата OKI. */
export function SavedOverlayDrafts() {
  const list = useServerFn(listSavedOverlayDrafts);
  const build = useServerFn(buildWorkshopDrafts);
  const remove = useServerFn(deleteWorkshopDraft);
  const playback = useServerFn(getWorkshopPlayback);
  const approve = useServerFn(approveReel);
  const [items, setItems] = useState<SavedOverlayDraft[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    let alive = true;
    void list().then((r) => alive && setItems(r.items)).catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!items.length && !note) return null;

  const assemble = async (d: SavedOverlayDraft) => {
    setBusy(d.id);
    setNote("");
    try {
      const hookText = scenarioScreenParagraphs(d.hookText, 3).join("\n\n").slice(0, SCENARIO_TEXT_MAX);
      const res = await build({
        data: {
          ids: [d.id],
          niche: null,
          lang: "ru",
          ...(d.style === "scenario" ? { approvedScenarios: { [d.id]: { hookText, caption: d.caption || hookText } } } : {}),
        },
      });
      if (res.ok) {
        setItems((l) => l.filter((x) => x.id !== d.id));
        setNote("Ролик собирается и появится в «Мой контент».");
        void (async () => {
          for (let i = 0; i < 60; i++) {
            await new Promise((r) => setTimeout(r, 4000));
            const p = await playback({ data: { id: d.id } }).catch(() => null);
            if (p?.state === "ready") {
              if (p.outputId) await approve({ data: { outputId: p.outputId } }).catch(() => undefined);
              window.dispatchEvent(new CustomEvent("xreels:content-changed"));
              setNote("Ролик готов и лежит в «Мой контент».");
              return;
            }
            if (p?.state === "failed") {
              setNote("Ролик не собрался. Попробуй ещё раз.");
              return;
            }
          }
        })();
      } else setNote(res.error);
    } catch {
      setNote("Не удалось начать сборку. Попробуй ещё раз.");
    } finally {
      setBusy(null);
    }
  };

  const drop = async (id: string) => {
    setBusy(id);
    try {
      const res = await remove({ data: { id } });
      if (res.ok) setItems((l) => l.filter((x) => x.id !== id));
      else setNote(res.error ?? "");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-w-0 space-y-3" data-testid="saved-overlay-drafts">
      <h3 className="text-sm font-semibold text-foreground">Черновики{items.length ? `: ${items.length}` : ""}</h3>
      {note && <p className="text-xs text-foreground" role="status">{note}</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((d) => (
          <li key={d.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-2" data-testid={`saved-overlay-draft-${d.id}`}>
<SavedDraftPreview draft={d} />
            <p className="line-clamp-3 text-[11px] text-muted-foreground">{d.caption}</p>
            <div className="mt-auto flex flex-wrap gap-1.5">
              <button type="button" disabled={busy !== null} onClick={() => void assemble(d)} className="h-8 cursor-pointer rounded-full bg-foreground px-3 text-[11px] font-semibold text-background disabled:opacity-50">
                Собрать
              </button>
              <button type="button" disabled={busy !== null} onClick={() => void drop(d.id)} className="h-8 cursor-pointer rounded-full border border-border px-3 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50">
                Удалить
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SavedDraftPreview({ draft }: { draft: SavedOverlayDraft }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={"Смотреть подложку: " + draft.name}
        className="block w-full cursor-pointer rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen(true)}
      >
        <PodlozhkaPreview videoUrl={draft.videoUrl} text={draft.hookText} mode={draft.style} testId={"saved-overlay-preview-" + draft.id} />
      </button>
      {open ? <OverlayPreviewDialog title={draft.name} videoUrl={draft.videoUrl} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
