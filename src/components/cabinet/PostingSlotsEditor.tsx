import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/cabinet-i18n";
import {
  DEFAULT_SLOT_TIMES,
  formatSlotList,
  sameSlots,
  validatePostingSlots,
  type SlotTimes,
} from "@/lib/calendar-slots";
import { savePostingSlots } from "@/lib/posting-slots.functions";

type Notice = { kind: "ok" | "error"; text: string } | null;

/**
 * «Время публикации» прямо в «Календаре»: три слота в день по Москве.
 * Сохранение — savePostingSlots (profiles.posting_slots, 0015); будущие
 * неотправленные ролики переезжают на новое время в тот же день.
 */
export function PostingSlotsEditor({
  slots,
  editable,
  onSaved,
  onClose,
  className = "",
}: {
  slots: SlotTimes;
  /** false — колонки posting_slots нет: показываем время по умолчанию без сохранения. */
  editable: boolean;
  onSaved: (slots: string[]) => void;
  onClose: () => void;
  className?: string;
}) {
  const t = useT();
  const save = useServerFn(savePostingSlots);
  const [draft, setDraft] = useState<string[]>([...slots]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setDraft([...slots]);
  }, [slots]);

  async function submit(next: string[] | null) {
    setNotice(null);
    let payload: string[] | null = null;
    if (next) {
      const checked = validatePostingSlots(next);
      if (!checked.ok) {
        setNotice({
          kind: "error",
          text:
            checked.error === "duplicate"
              ? t.calendar.slotsErrorDuplicate
              : t.calendar.slotsErrorFormat,
        });
        return;
      }
      payload = checked.slots;
      setDraft(checked.slots);
    }
    setBusy(true);
    try {
      const res = await save({ data: { slots: payload } });
      if (!res.ok) {
        setNotice({
          kind: "error",
          text:
            res.error === "duplicate"
              ? t.calendar.slotsErrorDuplicate
              : res.error === "format" || res.error === "count"
                ? t.calendar.slotsErrorFormat
                : t.calendar.slotsErrorSave,
        });
        return;
      }
      setDraft(res.slots);
      onSaved(res.slots);
      setNotice({ kind: "ok", text: t.calendar.slotsSaved(res.moved) });
    } catch (e) {
      console.error("save posting slots failed", e);
      setNotice({ kind: "error", text: t.calendar.slotsErrorSave });
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(draft);
  }

  const defaults = formatSlotList(DEFAULT_SLOT_TIMES, t.calendar.slotsAnd);
  const isDefault = sameSlots(slots, DEFAULT_SLOT_TIMES);
  const dirty = !sameSlots(draft, slots);

  return (
    <form
      className={`rounded-2xl border border-border bg-card p-4 ${className}`}
      onSubmit={onSubmit}
      noValidate
      aria-label={t.calendar.slotsTitle}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[17px]">{t.calendar.slotsTitle}</h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-2 -mt-2 shrink-0"
          aria-label={t.calendar.slotsClose}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {editable ? t.calendar.slotsHelp : t.calendar.slotsNotReady}
      </p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {draft.map((value, i) => (
          <label
            key={i}
            className="flex min-w-0 flex-col gap-1.5 text-[13px] text-muted-foreground"
          >
            {t.calendar.slotLabel(i + 1)}
            <Input
              type="time"
              step={60}
              required
              value={value}
              disabled={!editable || busy}
              onChange={(event) => {
                const next = [...draft];
                next[i] = event.target.value;
                setDraft(next);
              }}
              className="h-12 min-w-0 px-2 text-center text-[15px] tabular-nums"
            />
          </label>
        ))}
      </div>
      {editable && (
        <div className="mt-4 flex flex-col gap-3">
          <Button type="submit" size="lg" className="h-12 w-full" disabled={busy || !dirty}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {t.calendar.slotsSave}
          </Button>
          {!isDefault && (
            <button
              type="button"
              className="cursor-pointer text-center text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-60"
              disabled={busy}
              onClick={() => void submit(null)}
            >
              {t.calendar.slotsReset(defaults)}
            </button>
          )}
        </div>
      )}
      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`mt-3 text-sm ${notice.kind === "error" ? "text-destructive" : "text-brand"}`}
        >
          {notice.kind === "ok" && (
            <CheckCircle2 className="mr-1.5 inline size-4 align-[-3px]" aria-hidden="true" />
          )}
          {notice.text}
        </p>
      )}
    </form>
  );
}
