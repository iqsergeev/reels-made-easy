/**
 * Общая часть страницы «Ниша» и окна «Ниша» в «Цеху»: загрузка карточки, форма, сохранение.
 * Готового списка направлений нет - свободный профиль: имя, фамилия, сайт, соцсети,
 * что продаёшь, целевая аудитория, пара слов о себе и заметки от профиля.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  socialsToList,
  unpackEditError,
  type DirectionCard,
} from "@/lib/direction-card";
import type { UnpackProfile } from "@/lib/unpack";
import type { NicheId } from "@/lib/cabinet-content";
import { hasNicheContent, legacyProductDefault } from "@/lib/niche-profile";

/** Поля формы: списки держим строками textarea (одна строка - один пункт), чтобы Enter не терялся. */
export type Form = {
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

export type UnpackForm = NonNullable<Form["unpack"]>;

export function formFromCard(c: DirectionCard): Form {
  const u = c.unpack;
  return {
    firstName: c.firstName,
    lastName: c.lastName,
    site: c.site,
    socials: listToLines(c.socials),
    niche: c.niche,
    nicheSubtype: c.nicheSubtype,
    // Старое готовое направление -> «Что продаёшь» по умолчанию, пока человек не заполнит своё.
    product: c.product || legacyProductDefault(c.niche, c.nicheSubtype),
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

export function unpackPayload(u: UnpackForm): Omit<UnpackProfile, "generatedAt"> {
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

export const RU = {
  title: "Ниша",
  lead: "Расскажи о себе и своём деле. По этим данным пишем хуки, сценарии и подписи.",
  loading: "Загружаем…",
  you: "О тебе",
  firstName: "Имя",
  lastName: "Фамилия",
  site: "Сайт",
  sitePh: "mysite.ru",
  socials: "Социальные сети",
  socialsHint: "Вставь ссылки или @ники - можно сразу несколько, каждая с новой строки",
  socialsPh: "instagram.com/username\n@telegram_channel",
  niche: "Твоя ниша",
  product: "Что продаёшь",
  productPh: "Например: подбор квартир в новостройках",
  audience: "Целевая аудитория",
  audiencePh: "Например: семьи, которые ищут первую квартиру",
  about: "Пара слов о себе",
  aboutPh: "Кто ты и чем занимаешься",
  tone: "Как обращаться к зрителям",
  ty: "На «ты»",
  vy: "На «вы»",
  notes: "Заметки от профиля",
  notesHint: "Что важно учесть в хуках - по одной мысли в строке, до 5",
  unpack: "База знаний о тебе",
  unpackNone: "База знаний о тебе пока пуста. Когда заполнишь её, здесь появятся боли, желания, сомнения аудитории и другие пункты.",
  listHint: "Один пункт в строке",
  summary: "Как я тебя понял",
  directionOwn: "Ниша своими словами",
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
  loadError: "Не получилось загрузить нишу. Попробуй ещё раз.",
  retry: "Попробовать ещё раз",
  fillSomething: "Заполни хотя бы «Что продаёшь» или «Пара слов о себе»",
};

export const EN: typeof RU = {
  title: "Niche",
  lead: "Tell us about yourself and your business. Hooks, scripts and captions are written from it.",
  loading: "Loading…",
  you: "About you",
  firstName: "First name",
  lastName: "Last name",
  site: "Website",
  sitePh: "mysite.com",
  socials: "Social networks",
  socialsHint: "Paste links or @handles - several at once, each on its own line",
  socialsPh: "instagram.com/username\n@telegram_channel",
  niche: "Your niche",
  product: "What you sell",
  productPh: "E.g. apartments in new buildings",
  audience: "Target audience",
  audiencePh: "E.g. families looking for their first home",
  about: "A few words about you",
  aboutPh: "Who you are and what you do",
  tone: "How to address viewers",
  ty: "Informal",
  vy: "Formal",
  notes: "Profile notes",
  notesHint: "What hooks should keep in mind - one per line, up to 5",
  unpack: "Deep dive",
  unpackNone: "You haven't done the deep dive yet. After it, pains, desires, doubts and more will show up here.",
  listHint: "One item per line",
  summary: "How I understood you",
  directionOwn: "Niche in your words",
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
  loadError: "Couldn't load your niche. Try again.",
  retry: "Try again",
  fillSomething: "Fill in at least “What you sell” or “A few words about you”",
};

export type NicheStrings = typeof RU;

export const sectionTitle = "text-[13px] font-semibold uppercase tracking-wide text-muted-foreground";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm">
      <span className="font-medium text-foreground">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export const inputCls = "h-12 min-w-0 text-base md:h-11 md:text-[15px]";
export const areaCls = "min-h-[96px] min-w-0 text-base md:text-[15px]";

/** Загрузка карточки, форма и сохранение. active=false - ничего не грузим (закрытое окно). */
export function useNicheCard(active: boolean, onSaved?: (card: DirectionCard) => void, opts?: { requireContent?: boolean }) {
  const { lang } = useLang();
  const s: NicheStrings = lang === "en" ? EN : RU;
  const load = useServerFn(getDirectionCard);
  const save = useServerFn(saveDirectionCard);
  const [form, setForm] = useState<Form | null>(null);
  const [identityAvailable, setIdentityAvailable] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Старое готовое направление: сохраняем как есть, новое не выбирается. */
  const [legacy, setLegacy] = useState<{ niche: NicheId | ""; sub: string }>({ niche: "", sub: "" });

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setForm(null);
    setLoadFailed(false);
    load()
      .then((res) => {
        if (!alive) return;
        if (res.ok) {
          setForm(formFromCard(res.card));
          setLegacy({ niche: res.card.niche, sub: res.card.nicheSubtype });
          setIdentityAvailable(res.card.identityAvailable);
        } else setLoadFailed(true);
      })
      .catch(() => alive && setLoadFailed(true));
    return () => {
      alive = false;
    };
  }, [active, attempt, load]);

  const patch = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
  const patchUnpack = (p: Partial<UnpackForm>) =>
    setForm((f) => (f && f.unpack ? { ...f, unpack: { ...f.unpack, ...p } } : f));
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  /** true - сохранено. */
  const submit = async (): Promise<boolean> => {
    if (!form || saving) return false;
    if (opts?.requireContent !== false && !legacy.niche && !hasNicheContent(form)) {
      toast.error(s.fillSomething);
      return false;
    }
    const unpack = form.unpack ? unpackPayload(form.unpack) : null;
    if (unpack) {
      const err = unpackEditError({ ...unpack, generatedAt: "" });
      if (err) {
        toast.error(err);
        return false;
      }
    }
    setSaving(true);
    try {
      const res = await save({
        data: {
          firstName: form.firstName,
          lastName: form.lastName,
          site: form.site,
          socials: socialsToList(form.socials),
          niche: legacy.niche || null,
          nicheSubtype: legacy.sub,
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
        setLegacy({ niche: res.card.niche, sub: res.card.nicheSubtype });
        setForm(formFromCard(res.card));
        onSaved?.(res.card);
        return true;
      }
      toast.error(res.error);
    } catch {
      toast.error(lang === "en" ? "Couldn't save. Try again." : "Не получилось сохранить. Попробуй ещё раз.");
    } finally {
      setSaving(false);
    }
    return false;
  };

  return { s, form, identityAvailable, loadFailed, saving, patch, patchUnpack, retry, submit };
}

/** Поля формы: «О тебе», «Твоя ниша» и (если есть) распаковка. Одни и те же на странице и в окне. */
export function NicheFields({
  s,
  form,
  patch,
  patchUnpack,
  identityAvailable,
  layout,
}: {
  s: NicheStrings;
  form: Form;
  patch: (p: Partial<Form>) => void;
  patchUnpack: (p: Partial<UnpackForm>) => void;
  identityAvailable: boolean;
  layout: "page" | "dialog";
}) {
  const u = form.unpack;
  const unpackBody = (
    <>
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
    </>
  );
  return (
    <div className="flex min-w-0 flex-col gap-7">
      <section className="flex min-w-0 flex-col gap-4" aria-label={s.you} data-testid="niche-you">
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

      <section className="flex min-w-0 flex-col gap-4" aria-label={s.niche} data-testid="niche-fields">
        <h3 className={sectionTitle}>{s.niche}</h3>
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
              <ChoiceChip key={v} active={form.tone === v} onClick={() => patch({ tone: v })} className="min-h-12 py-2">
                {v === "ty" ? s.ty : s.vy}
              </ChoiceChip>
            ))}
          </div>
        </div>
        <Field label={s.notes} hint={s.notesHint}>
          <Textarea className={areaCls} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
        </Field>
      </section>

      {layout === "page" ? (
        u ? (
          <details className="group min-w-0 rounded-lg border border-border bg-card" data-testid="niche-unpack-details">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[15px] font-semibold">
              {s.unpack}
              <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="flex min-w-0 flex-col gap-4 border-t border-border px-4 py-4">{unpackBody}</div>
          </details>
        ) : null
      ) : (
        <section className="flex min-w-0 flex-col gap-4" aria-label={s.unpack}>
          <h3 className={sectionTitle}>{s.unpack}</h3>
          {unpackBody}
        </section>
      )}
    </div>
  );
}
