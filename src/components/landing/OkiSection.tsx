import { Wordmark } from "@/components/Wordmark";
import { OKI_MASCOT, OKI_MASCOT_PNG } from "@/lib/author-unpack";
import { useContent } from "@/lib/landing-content";

/**
 * Блок про OKI на главной: помощник во всех разделах, голос в «Чате» и «Распаковке»,
 * мягкие подсказки. Вырезанный персонаж сидит у макета экрана загрузки:
 * на компьютере слева, слегка перекрывая край карточки; на телефоне по центру
 * поверх верхнего края.
 */
export function OkiSection() {
  const c = useContent();

  return (
    <section id="oki" data-testid="oki-landing" className="mx-auto max-w-6xl scroll-mt-10 px-5 py-16">
      <div className="grid items-center gap-10 md:grid-cols-2">
        <div className="min-w-0">
          <p className="eyebrow">{c.okiEyebrow}</p>
          <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.okiTitle}</h2>
          <p className="mt-4 text-lg text-muted-foreground">{c.okiLead}</p>
          <ul className="mt-8 space-y-3">
            {c.okiItems.map((item) => (
              <li key={item.t} className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
                <h3 className="text-lg font-semibold tracking-tight">{item.t}</h3>
                <p className="mt-2 text-muted-foreground">{item.d}</p>
              </li>
            ))}
          </ul>
          <ul className="mt-6 flex flex-wrap gap-2">
            {c.okiSections.map((name) => (
              <li
                key={name}
                className="rounded-full border border-border bg-card px-3 py-1 text-sm text-muted-foreground"
              >
                {name}
              </li>
            ))}
          </ul>
        </div>

        <figure className="mx-auto w-full min-w-0 max-w-lg">
          <div className="relative mx-auto max-w-sm pt-[9.75rem] md:max-w-none md:pt-0 md:pl-[10.75rem]">
            <div className="relative z-0 overflow-hidden rounded-[2rem] border-4 border-border bg-ink px-6 pb-10 pt-12 text-center text-ink-foreground shadow-soft md:px-8 md:py-16 md:pl-12">
              <Wordmark className="text-2xl text-ink-foreground sm:text-3xl" />
              <p className="mx-auto mt-8 max-w-[22rem] text-base leading-snug text-ink-foreground/75">
                {c.okiGreeting}
                <span className="oki-landing-caret" aria-hidden="true" />
              </p>
            </div>
            <div className="pointer-events-none absolute left-1/2 top-0 z-10 w-48 -translate-x-1/2 md:left-0 md:top-auto md:bottom-1 md:w-[14rem] md:translate-x-0">
              <picture>
                <source srcSet={OKI_MASCOT} type="image/webp" />
                <img
                  src={OKI_MASCOT_PNG}
                  alt={c.okiAvatarAlt}
                  width={636}
                  height={646}
                  className="oki-landing-mascot oki-landing-mascot-float h-auto w-full"
                />
              </picture>
            </div>
          </div>
          <figcaption className="mt-3 text-center text-sm text-muted-foreground">
            {c.okiGreetingCaption}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
