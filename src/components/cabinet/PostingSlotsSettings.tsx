import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, LoaderCircle } from "lucide-react";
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

/** Якорь блока: из «Календаря» ведём сразу сюда. */
export const POSTING_SLOTS_ANCHOR = "posting-slots";

/** «Время публикации»: три слота в день по Москве, у каждого своё время. */
export function PostingSlotsSettings({
  slots,
  editable,
  onSaved,
}: {
  slots: SlotTimes;
  /** false — миграции 0015 ещё нет: показываем время по умолчанию без сохранения. */
  editable: boolean;
  onSaved: (slots: string[]) => void;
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
              ? t.settings.slotsErrorDuplicate
              : t.settings.slotsErrorFormat,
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
              ? t.settings.slotsErrorDuplicate
              : res.error === "format" || res.error === "count"
                ? t.settings.slotsErrorFormat
                : t.settings.slotsErrorSave,
        });
        return;
      }
      setDraft(res.slots);
      onSaved(res.slots);
      setNotice({ kind: "ok", text: t.settings.slotsSaved(res.moved) });
    } catch (e) {
      console.error("save posting slots failed", e);
      setNotice({ kind: "error", text: t.settings.slotsErrorSave });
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
    <>
      <h2 id={POSTING_SLOTS_ANCHOR} className="mt-7 scroll-mt-20 text-[17px]">
        {t.settings.slotsTitle}
      </h2>
      <form
        className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5"
        onSubmit={onSubmit}
        noValidate
      >
        <p className="text-sm text-muted-foreground">
          {editable ? t.settings.slotsNote : t.settings.slotsNotReady}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-[420px]">
          {draft.map((value, i) => (
            <label
              key={i}
              className="flex min-w-0 flex-col gap-1.5 text-[13px] text-muted-foreground"
            >
              {t.settings.slotLabel(i + 1)}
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
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              type="submit"
              size="lg"
              className="h-12 w-full sm:w-auto"
              disabled={busy || !dirty}
            >
              {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
              {t.settings.slotsSave}
            </Button>
            {!isDefault && (
              <button
                type="button"
                className="cursor-pointer text-left text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-60"
                disabled={busy}
                onClick={() => void submit(null)}
              >
                {t.settings.slotsReset(defaults)}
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
    </>
  );
}
