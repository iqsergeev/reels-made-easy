import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DirectionPicker } from "./DirectionPicker";
import { ChoiceChip } from "./ChoiceChip";
import { useLang } from "@/lib/i18n";
import { getDirectionCard, saveDirectionCard } from "@/lib/direction-card.functions";
import {
  ABOUT_CARD_MAX,
  AUDIENCE_MAX,
  NAME_MAX,
  NOTES_MAX,
  NOTE_ITEM_MAX,
  PRODUCT_MAX,
  SITE_CARD_MAX,
  SOCIAL_ITEM_MAX,
  SOCIAL_MAX,
  linesToList,
  listToLines,
  unpackEditError,
  type DirectionCard,
} from "@/lib/direction-card";
import type { UnpackProfile } from "@/lib/unpack";
import type { NicheId } from "@/lib/cabinet-content";

/** Поля формы: списки держим строками textarea (одна строка - один пункт), чтобы Enter не терялся. */
type Form = {
  firstName: string;
  lastName: string;
  site: string;
  socials: string;
  niche: NicheId | "";
  nicheSubtype: string;
  product: string;
  audience: string;
  about: string;
  tone: "ty" | "vy";
  notes: string;
  unpack: null | {
    summary: string;
    direction: string;
    positioning: string;
    idealClient: string;
    pains: string;
    desires: string;
    objections: string;
    triggers: string;
    language: string;
    competitors: string;
    differentiators: string;
    voiceTone: string;
    voiceWords: string;
    voiceAvoid: string;
    hookAngles: string;
    assumptions: string;
  };
};

type UnpackForm = NonNullable<Form["unpack"]>;

function formFromCard(c: DirectionCard): Form {
  const u = c.unpack;
  return {
    firstName: c.firstName,
    lastName: c.lastName,
    site: c.site,
    socials: listToLines(c.socials),
    niche: c.niche,
    nicheSubtype: c.nicheSubtype,
    product: c.product,
    audience: c.audience,
    about: c.about,
    tone: c.tone,
    notes: listToLines(c.notes),
    unpack: u
      ? {
          summary: u.summary,
          direction: u.direction,
          positioning: u.positioning,
          idealClient: u.idealClient,
          pains: listToLines(u.pains),
          desires: listToLines(u.desires),
          objections: listToLines(u.objections),
          triggers: listToLines(u.triggers),
          language: listToLines(u.language),
          competitors: listToLines(u.competitors.map((x) => (x.gap ? `${x.name} - ${x.gap}` : x.name))),
          differentiators: listToLines(u.differentiators),
          voiceTone: u.voice.tone,
          voiceWords: listToLines(u.voice.words),
          voiceAvoid: listToLines(u.voice.avoid),
          hookAngles: listToLines(u.hookAngles),
          assumptions: listToLines(u.assumptions),
        }
      : null,
  };
}

/** «Название - чем отличаешься» -> конкурент. Без тире - только название. */
function parseCompetitor(line: string): { name: string; gap: string } {
  const m = line.match(/^(.*?)\s+[-–—]\s+(.*)$/);
  return m ? { name: m[1]!.trim(), gap: m[2]!.trim() } : { name: line.trim(), gap: "" };
}

function unpackPayload(u: UnpackForm): Omit<UnpackProfile, "generatedAt"> {
  const l = (s: string, n: number, m: number) => linesToList(s, n, m);
  return {
    summary: u.summary,
    direction: u.direction,
    positioning: u.positioning,
    idealClient: u.idealClient,
    pains: l(u.pains, 8, 200),
    desires: l(u.desires, 8, 200),
    objections: l(u.objections, 8, 200),
    triggers: l(u.triggers, 8, 200),
    language: l(u.language, 12, 200),
    competitors: l(u.competitors, 6, 330).map(parseCompetitor),
    differentiators: l(u.differentiators, 6, 200),
    voice: { tone: u.voiceTone, words: l(u.voiceWords, 10, 60), avoid: l(u.voiceAvoid, 10, 80) },
    hookAngles: l(u.hookAngles, 20, 140),
    assumptions: l(u.assumptions, 5, 200),
  };
}

const RU = {
  title: "Направление",
  lead: "Всё, что мы знаем о тебе и твоём направлении. По этим данным пишем хуки, сценарии и подписи.",
  loading: "Загружаем…",
  you: "О тебе",
  firstName: "Имя",
  lastName: "Фамилия",
  site: "Сайт",
  sitePh: "mysite.ru",
  socials: "Социальные сети",
  socialsHint: "Одна ссылка или @ник в строке",
  socialsPh: "instagram.com/username\n@telegram_channel",
  direction: "Направление",
  product: "Что продаёшь",
  productPh: "Например: подбор квартир в новостройках",
  audience: "Целевая аудитория",
  audiencePh: "Например: семьи, которые ищут первую квартиру",
  about: "О себе",
  aboutPh: "Пара слов о тебе и твоём деле",
  tone: "Как обращаться к зрителям",
  ty: "На «ты»",
  vy: "На «вы»",
  notes: "Заметки о профиле",
  notesHint: "Что важно учесть в хуках - по одной мысли в строке, до 5",
  unpack: "Распаковка",
  unpackNone: "Полную распаковку ты ещё не проходил. После неё здесь появятся боли, желания, сомнения аудитории и другие пункты.",
  listHint: "Один пункт в строке",
  summary: "Как я тебя понял",
  directionOwn: "Направление своими словами",
  positioning: "Позиционирование",
  idealClient: "Идеальный клиент",
  pains: "Боли аудитории",
  desires: "Желания аудитории",
  objections: "Сомнения перед покупкой",
  triggers: "Поводы купить сейчас",
  language: "Живые фразы аудитории",
  competitors: "Конкуренты",
  competitorsHint: "В строке: название - чем ты отличаешься",
  differentiators: "Твои отличия",
  voiceTone: "Тон голоса",
  voiceWords: "Твои слова",
  voiceAvoid: "Чего не писать",
  hookAngles: "Заготовки хуков",
  assumptions: "Пока предположения",
  save: "Сохранить",
  cancel: "Отмена",
  saved: "Сохранили. Новые хуки напишем по этим данным.",
  loadError: "Не получилось загрузить направление. Попробуй ещё раз.",
  retry: "Попробовать ещё раз",
  pickNiche: "Выбери направление",
};

const EN: typeof RU = {
  title: "Your focus",
  lead: "Everything we know about you and your focus. Hooks, scripts and captions are written from it.",
  loading: "Loading…",
  you: "About you",
  firstName: "First name",
  lastName: "Last name",
  site: "Website",
  sitePh: "mysite.com",
  socials: "Social networks",
  socialsHint: "One link or @handle per line",
  socialsPh: "instagram.com/username\n@telegram_channel",
  direction: "Focus",
  product: "What you sell",
  productPh: "E.g. apartments in new buildings",
  audience: "Target audience",
  audiencePh: "E.g. families looking for their first home",
  about: "About you",
  aboutPh: "A few words about you and your business",
  tone: "How to address viewers",
  ty: "Informal",
  vy: "Formal",
  notes: "Profile notes",
  notesHint: "What hooks should keep in mind - one per line, up to 5",
  unpack: "Deep dive",
  unpackNone: "You haven't done the full deep dive yet. After it, pains, desires, doubts and more will show up here.",
  listHint: "One item per line",
  summary: "How I understood you",
  directionOwn: "Focus in your words",
  positioning: "Positioning",
  idealClient: "Ideal client",
  pains: "Audience pains",
  desires: "Audience desires",
  objections: "Doubts before buying",
  triggers: "Reasons to buy now",
  language: "Audience phrases",
  competitors: "Competitors",
  competitorsHint: "Per line: name - how you differ",
  differentiators: "What makes you different",
  voiceTone: "Tone of voice",
  voiceWords: "Your words",
  voiceAvoid: "Never write",
  hookAngles: "Hook ideas",
  assumptions: "Assumptions so far",
  save: "Save",
  cancel: "Cancel",
  saved: "Saved. New hooks will use this.",
  loadError: "Couldn't load your focus. Try again.",
  retry: "Try again",
  pickNiche: "Pick a focus",
};

const sectionTitle = "text-[13px] font-semibold uppercase tracking-wide text-muted-foreground";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

const inputCls = "h-11 min-w-0 text-base md:text-[15px]";
const areaCls = "min-h-[84px] min-w-0 text-base md:text-[15px]";

export type DirectionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** После успешного сохранения - свежая карточка: кабинет обновляет свой бриф. */
  onSaved?: (card: DirectionCard) => void;
};

/**
 * Окно «Направление»: имя, фамилия, сайт, соцсети, направление, бриф и разбор распаковки.
 * Всё редактируется, «Сохранить» пишет в те же колонки профиля, что читают хуки.
 * На телефоне - лист снизу, на компьютере - окно по центру; прокрутка внутри, без горизонтального скролла.
 * Переиспользуемо: достаточно открыть с open и обработать onSaved.
 */
export function DirectionDialog({ open, onOpenChange, onSaved }: DirectionDialogProps) {
  const { lang } = useLang();
  const s = lang === "en" ? EN : RU;
  const load = useServerFn(getDirectionCard);
  const save = useServerFn(saveDirectionCard);
  const [form, setForm] = useState<Form | null>(null);
  const [identityAvailable, setIdentityAvailable] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setForm(null);
    setLoadFailed(false);
    load()
      .then((res) => {
        if (!alive) return;
        if (res.ok) {
          setForm(formFromCard(res.card));
          setIdentityAvailable(res.card.identityAvailable);
        } else setLoadFailed(true);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, [open, attempt, load]);

  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
  const patchUnpack = (p: Partial<UnpackForm>) =>
    setForm((f) => (f && f.unpack ? { ...f, unpack: { ...f.unpack, ...p } } : f));

  const submit = async () => {
    if (!form || saving) return;
    if (!form.niche) {
      toast.error(s.pickNiche);
      return;
    }
    const unpack = form.unpack ? unpackPayload(form.unpack) : null;
    if (unpack) {
      const err = unpackEditError({ ...unpack, generatedAt: "" });
      if (err) {
        toast.error(err);
        return;
      }
    }
    setSaving(true);
    try {
      const res = await save({
        data: {
          firstName: form.firstName,
          lastName: form.lastName,
          site: form.site,
          socials: linesToList(form.socials, SOCIAL_MAX, SOCIAL_ITEM_MAX),
          niche: form.niche || null,
          nicheSubtype: form.nicheSubtype,
          product: form.product,
          audience: form.audience,
          about: form.about,
          tone: form.tone,
          notes: linesToList(form.notes, NOTES_MAX, NOTE_ITEM_MAX),
          unpack,
        },
      });
      if (res.ok) {
        toast.success(s.saved);
        onSaved?.(res.card);
        onOpenChange(false);
      } else toast.error(res.error);
    } catch {
      toast.error(lang === "en" ? "Couldn't save. Try again." : "Не получилось сохранить. Попробуй ещё раз.");
    } finally {
      setSaving(false);
    }
  };

  const u = form?.unpack ?? null;

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent
        data-testid="direction-dialog"
        // На телефоне не открываем клавиатуру сразу: фокус на самом окне, поля - по нажатию.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        className="flex max-h-[min(92dvh,860px)] w-[min(calc(100vw-1.5rem),640px)] max-w-none flex-col gap-0 overflow-hidden p-0 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)]"
      >
        <div className="shrink-0 border-b border-border px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted sm:hidden" aria-hidden="true" />
          <DialogTitle className="pr-8 text-[19px] font-semibold leading-tight">{s.title}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">{s.lead}</DialogDescription>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 sm:px-6">
          {!form && !loadFailed && (
            <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {s.loading}
            </div>
          )}
          {loadFailed && (
            <div className="py-8" role="alert">
              <p className="text-sm">{s.loadError}</p>
              <Button variant="outline" size="lg" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
                {s.retry}
              </Button>
            </div>
          )}
          {form && (
            <div className="flex min-w-0 flex-col gap-7">
              <section className="flex min-w-0 flex-col gap-4" aria-label={s.you}>
                <h3 className={sectionTitle}>{s.you}</h3>
                {identityAvailable && (
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    <Field label={s.firstName}>
                      <Input className={inputCls} value={form.firstName} maxLength={NAME_MAX} autoComplete="given-name" onChange={(e) => patch({ firstName: e.target.value })} />
                    </Field>
                    <Field label={s.lastName}>
                      <Input className={inputCls} value={form.lastName} maxLength={NAME_MAX} autoComplete="family-name" onChange={(e) => patch({ lastName: e.target.value })} />
                    </Field>
                  </div>
                )}
                <Field label={s.site}>
                  <Input className={inputCls} value={form.site} maxLength={SITE_CARD_MAX} inputMode="url" placeholder={s.sitePh} onChange={(e) => patch({ site: e.target.value })} />
                </Field>
                {identityAvailable && (
                  <Field label={s.socials} hint={s.socialsHint}>
                    <Textarea className={areaCls} value={form.socials} placeholder={s.socialsPh} onChange={(e) => patch({ socials: e.target.value })} />
                  </Field>
                )}
              </section>

              <section className="flex min-w-0 flex-col gap-4" aria-label={s.direction}>
                <h3 className={sectionTitle}>{s.direction}</h3>
                <DirectionPicker
                  brief={{ niche: form.niche, nicheSubtype: form.nicheSubtype }}
                  onChange={(p) =>
                    patch({
                      ...(p.niche !== undefined ? { niche: p.niche } : {}),
                      ...(p.nicheSubtype !== undefined ? { nicheSubtype: p.nicheSubtype } : {}),
                    })
                  }
                  ariaLabel={s.direction}
                />
                <Field label={s.product}>
                  <Input className={inputCls} value={form.product} maxLength={PRODUCT_MAX} placeholder={s.productPh} onChange={(e) => patch({ product: e.target.value })} />
                </Field>
                <Field label={s.audience}>
                  <Input className={inputCls} value={form.audience} maxLength={AUDIENCE_MAX} placeholder={s.audiencePh} onChange={(e) => patch({ audience: e.target.value })} />
                </Field>
                <Field label={s.about}>
                  <Textarea className={areaCls} value={form.about} maxLength={ABOUT_CARD_MAX} placeholder={s.aboutPh} onChange={(e) => patch({ about: e.target.value })} />
                </Field>
                <div className="flex min-w-0 flex-col gap-1.5 text-sm">
                  <span className="font-medium">{s.tone}</span>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={s.tone}>
                    {(["ty", "vy"] as const).map((v) => (
                      <ChoiceChip key={v} active={form.tone === v} onClick={() => patch({ tone: v })} className="min-h-11 py-2">
                        {v === "ty" ? s.ty : s.vy}
                      </ChoiceChip>
                    ))}
                  </div>
                </div>
                <Field label={s.notes} hint={s.notesHint}>
                  <Textarea className={areaCls} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
                </Field>
              </section>

              <section className="flex min-w-0 flex-col gap-4" aria-label={s.unpack}>
                <h3 className={sectionTitle}>{s.unpack}</h3>
                {!u ? (
                  <p className="text-sm text-muted-foreground" data-testid="direction-unpack-none">{s.unpackNone}</p>
                ) : (
                  <>
                    <Field label={s.summary}>
                      <Textarea className={areaCls} value={u.summary} maxLength={600} onChange={(e) => patchUnpack({ summary: e.target.value })} />
                    </Field>
                    <Field label={s.directionOwn}>
                      <Input className={inputCls} value={u.direction} maxLength={160} onChange={(e) => patchUnpack({ direction: e.target.value })} />
                    </Field>
                    <Field label={s.positioning}>
                      <Textarea className={areaCls} value={u.positioning} maxLength={600} onChange={(e) => patchUnpack({ positioning: e.target.value })} />
                    </Field>
                    <Field label={s.idealClient}>
                      <Textarea className={areaCls} value={u.idealClient} maxLength={600} onChange={(e) => patchUnpack({ idealClient: e.target.value })} />
                    </Field>
                    {(
                      [
                        ["pains", s.pains],
                        ["desires", s.desires],
                        ["objections", s.objections],
                        ["triggers", s.triggers],
                        ["language", s.language],
                      ] as const
                    ).map(([k, label]) => (
                      <Field key={k} label={label} hint={s.listHint}>
                        <Textarea className={areaCls} value={u[k]} onChange={(e) => patchUnpack({ [k]: e.target.value })} />
                      </Field>
                    ))}
                    <Field label={s.competitors} hint={s.competitorsHint}>
                      <Textarea className={areaCls} value={u.competitors} onChange={(e) => patchUnpack({ competitors: e.target.value })} />
                    </Field>
                    <Field label={s.differentiators} hint={s.listHint}>
                      <Textarea className={areaCls} value={u.differentiators} onChange={(e) => patchUnpack({ differentiators: e.target.value })} />
                    </Field>
                    <Field label={s.voiceTone}>
                      <Input className={inputCls} value={u.voiceTone} maxLength={200} onChange={(e) => patchUnpack({ voiceTone: e.target.value })} />
                    </Field>
                    {(
                      [
                        ["voiceWords", s.voiceWords],
                        ["voiceAvoid", s.voiceAvoid],
                        ["hookAngles", s.hookAngles],
                        ["assumptions", s.assumptions],
                      ] as const
                    ).map(([k, label]) => (
                      <Field key={k} label={label} hint={s.listHint}>
                        <Textarea className={areaCls} value={u[k]} onChange={(e) => patchUnpack({ [k]: e.target.value })} />
                      </Field>
                    ))}
                  </>
                )}
              </section>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
          <Button variant="ghost" size="lg" className="w-full sm:w-auto" disabled={saving} onClick={() => onOpenChange(false)}>
            {s.cancel}
          </Button>
          <Button variant="hero" size="lg" className="w-full sm:w-auto" disabled={!form || saving} onClick={() => void submit()}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {s.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
