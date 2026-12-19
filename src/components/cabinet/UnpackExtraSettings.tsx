/**
 * Блок дополнительных данных внутри «Распаковки»: поля, которых нет в профиле автора
 * (имя, сайт, соцсети, обращение на «ты»/«вы», живые фразы аудитории)
 * и, пока профиль не подтверждён, то, что человек заполнял вручную раньше.
 */
import { useMemo, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button, cabinetStickyBarClass } from "@/components/ui/button";
import { ChoiceChip } from "./ChoiceChip";
import {
  Field,
  areaCls,
  inputCls,
  sectionTitle,
  useNicheCard,
} from "./NicheForm";
import { hasNicheContent } from "@/lib/niche-profile";
import type { DirectionCard } from "@/lib/direction-card";
import {
  ABOUT_CARD_MAX,
  AUDIENCE_MAX,
  NAME_MAX,
  PRODUCT_MAX,
  SITE_CARD_MAX,
} from "@/lib/direction-card";
import { useLang } from "@/lib/i18n";

const RU = {
  title: "Дополнительные данные",
  invite:
    "У тебя уже есть данные о деле - хуки по ним пишутся как раньше. Обнови базу знаний о тебе, и OKI соберёт полный профиль. Поправить поля можно в блоке ниже.",
  leadReview:
    "Данные, которые уже были заполнены. Их можно поправить здесь, а полный профиль появится после базы знаний о тебе.",
  leadExtra:
    "Имя, сайт и как обращаться к зрителям. Это не из интервью - их можно поправить здесь.",
  you: "О тебе",
  firstName: "Имя",
  lastName: "Фамилия",
  site: "Сайт",
  sitePh: "mysite.ru",
  socials: "Социальные сети",
  socialsHint: "Вставь ссылки или @ники - можно сразу несколько, каждая с новой строки",
  socialsPh: "instagram.com/username\n@telegram_channel",
  work: "О деле",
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
  language: "Живые фразы аудитории",
  voiceTone: "Тон голоса",
  voiceWords: "Твои слова",
  voiceAvoid: "Чего не писать",
  listHint: "Один пункт в строке",
  save: "Сохранить",
  loading: "Загружаем…",
  loadError: "Не получилось загрузить. Попробуй ещё раз.",
  retry: "Повторить",
};

const EN: typeof RU = {
  title: "Extra details",
  invite:
    "You already have details about your work - hooks still use them. Update your knowledge base about you and OKI will build a full profile. You can edit the fields in the block below.",
  leadReview:
    "Details you already filled in. You can edit them here, and the full profile will appear after the knowledge base about you.",
  leadExtra:
    "Name, site and how to address viewers. These do not come from the interview - you can edit them here.",
  you: "About you",
  firstName: "First name",
  lastName: "Last name",
  site: "Website",
  sitePh: "mysite.com",
  socials: "Social networks",
  socialsHint: "Paste links or @handles - several is fine, one per line",
  socialsPh: "instagram.com/username\n@telegram_channel",
  work: "About your work",
  product: "What you sell",
  productPh: "E.g. apartments in new buildings",
  audience: "Target audience",
  audiencePh: "E.g. families looking for their first home",
  about: "A few words about you",
  aboutPh: "Who you are and what you do",
  tone: "How to address viewers",
  ty: "Informal “you”",
  vy: "Formal “you”",
  notes: "Notes from your profile",
  notesHint: "What to keep in mind for hooks - one thought per line, up to 5",
  language: "Audience phrases",
  voiceTone: "Voice tone",
  voiceWords: "Your words",
  voiceAvoid: "What not to write",
  listHint: "One item per line",
  save: "Save",
  loading: "Loading…",
  loadError: "Couldn't load. Try again.",
  retry: "Retry",
};

export function UnpackExtraSettings({
  mode,
  onSaved,
}: {
  /** invite - ещё нет интервью; extra - профиль уже есть, только поля вне него. */
  mode: "invite" | "extra";
  onSaved?: (card: DirectionCard) => void;
}) {
  const { lang } = useLang();
  const t = lang === "en" ? EN : RU;
  const { form, identityAvailable, loadFailed, saving, patch, patchUnpack, retry, submit } =
    useNicheCard(true, onSaved);
  const [open, setOpen] = useState(false);

  const hasManual = useMemo(
    () => Boolean(form && (hasNicheContent(form) || form.firstName.trim() || form.site.trim() || form.tone === "vy")),
    [form],
  );

  if (!form && !loadFailed) {
    return (
      <div className="mt-5 flex items-center gap-2 py-4 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {t.loading}
      </div>
    );
  }

  const showWork = mode === "invite";
  const showVoice = Boolean(form?.unpack);

  return (
    <div className="mt-5 min-w-0" data-testid="unpack-extra">
      {mode === "invite" && hasManual && (
        <p className="mb-4 rounded-xl bg-muted px-4 py-3 text-[14px]" data-testid="unpack-manual-invite">
          {t.invite}
        </p>
      )}
      {loadFailed && (
        <div className="py-4" role="alert">
          <p className="text-sm">{t.loadError}</p>
          <Button variant="outline" size="lg" className="mt-3 h-12" onClick={retry}>
            {t.retry}
          </Button>
        </div>
      )}
      {form && (
        <details
          className="group min-w-0 rounded-2xl border border-border bg-card"
          data-testid="unpack-extra-details"
          open={open}
          onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
        >
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[15px] font-semibold">
            {t.title}
            <ChevronDown
              className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="flex min-w-0 flex-col gap-6 border-t border-border px-4 py-4">
            <p className="text-sm text-muted-foreground">{mode === "extra" ? t.leadExtra : t.leadReview}</p>

            <section className="flex min-w-0 flex-col gap-4" aria-label={t.you}>
              <h3 className={sectionTitle}>{t.you}</h3>
              {identityAvailable && (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <Field label={t.firstName}>
                    <Input
                      className={inputCls}
                      value={form.firstName}
                      maxLength={NAME_MAX}
                      autoComplete="given-name"
                      onChange={(e) => patch({ firstName: e.target.value })}
                    />
                  </Field>
                  <Field label={t.lastName}>
                    <Input
                      className={inputCls}
                      value={form.lastName}
                      maxLength={NAME_MAX}
                      autoComplete="family-name"
                      onChange={(e) => patch({ lastName: e.target.value })}
                    />
                  </Field>
                </div>
              )}
              <Field label={t.site}>
                <Input
                  className={inputCls}
                  value={form.site}
                  maxLength={SITE_CARD_MAX}
                  inputMode="url"
                  placeholder={t.sitePh}
                  onChange={(e) => patch({ site: e.target.value })}
                />
              </Field>
              {identityAvailable && (
                <Field label={t.socials} hint={t.socialsHint}>
                  <Textarea
                    className={areaCls}
                    value={form.socials}
                    placeholder={t.socialsPh}
                    onChange={(e) => patch({ socials: e.target.value })}
                  />
                </Field>
              )}
              <div className="flex min-w-0 flex-col gap-1.5 text-sm">
                <span className="font-medium">{t.tone}</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t.tone}>
                  {(["ty", "vy"] as const).map((v) => (
                    <ChoiceChip
                      key={v}
                      active={form.tone === v}
                      onClick={() => patch({ tone: v })}
                      className="min-h-12 py-2"
                    >
                      {v === "ty" ? t.ty : t.vy}
                    </ChoiceChip>
                  ))}
                </div>
              </div>
            </section>

            {showWork && (
              <section className="flex min-w-0 flex-col gap-4" aria-label={t.work}>
                <h3 className={sectionTitle}>{t.work}</h3>
                <Field label={t.product}>
                  <Input
                    className={inputCls}
                    value={form.product}
                    maxLength={PRODUCT_MAX}
                    placeholder={t.productPh}
                    onChange={(e) => patch({ product: e.target.value })}
                  />
                </Field>
                <Field label={t.audience}>
                  <Input
                    className={inputCls}
                    value={form.audience}
                    maxLength={AUDIENCE_MAX}
                    placeholder={t.audiencePh}
                    onChange={(e) => patch({ audience: e.target.value })}
                  />
                </Field>
                <Field label={t.about}>
                  <Textarea
                    className={areaCls}
                    value={form.about}
                    maxLength={ABOUT_CARD_MAX}
                    placeholder={t.aboutPh}
                    onChange={(e) => patch({ about: e.target.value })}
                  />
                </Field>
                <Field label={t.notes} hint={t.notesHint}>
                  <Textarea className={areaCls} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
                </Field>
              </section>
            )}

            {showVoice && form.unpack && (
              <section className="flex min-w-0 flex-col gap-4" aria-label={t.language}>
                <Field label={t.language} hint={t.listHint}>
                  <Textarea
                    className={areaCls}
                    value={form.unpack.language}
                    onChange={(e) => patchUnpack({ language: e.target.value })}
                  />
                </Field>
                <Field label={t.voiceTone}>
                  <Input
                    className={inputCls}
                    value={form.unpack.voiceTone}
                    maxLength={200}
                    onChange={(e) => patchUnpack({ voiceTone: e.target.value })}
                  />
                </Field>
                <Field label={t.voiceWords} hint={t.listHint}>
                  <Textarea
                    className={areaCls}
                    value={form.unpack.voiceWords}
                    onChange={(e) => patchUnpack({ voiceWords: e.target.value })}
                  />
                </Field>
                <Field label={t.voiceAvoid} hint={t.listHint}>
                  <Textarea
                    className={areaCls}
                    value={form.unpack.voiceAvoid}
                    onChange={(e) => patchUnpack({ voiceAvoid: e.target.value })}
                  />
                </Field>
              </section>
            )}

            <div className={cabinetStickyBarClass}>
              <Button
                variant="hero"
                size="xl"
                className="h-14 w-full text-base"
                disabled={saving}
                data-testid="unpack-extra-save"
                onClick={() => void submit()}
              >
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                {t.save}
              </Button>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
