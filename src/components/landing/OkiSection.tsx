import { Wordmark } from "@/components/Wordmark";
import { OKI_AVATAR } from "@/lib/author-unpack";
import { useContent } from "@/lib/landing-content";

/**
 * Блок про OKI на главной: помощник во всех разделах, голос в «Чате» и «Распаковке»,
 * мягкие подсказки. Справа - персонаж OKI рядом с макетом экрана загрузки
 * (на телефоне персонаж стоит над приветствием).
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

        <figure className="mx-auto w-full min-w-0 max-w-sm md:max-w-none">
          <div className="flex flex-col items-center gap-4 md:flex-row md:items-end md:justify-center md:gap-5">
            <img
              src={OKI_AVATAR}
              alt={c.okiAvatarAlt}
              width={192}
              height={192}
              className="oki-landing-avatar oki-landing-avatar-float size-24 shrink-0 rounded-3xl border border-border object-cover sm:size-28 md:size-40"
            />
            <div className="w-full min-w-0 overflow-hidden rounded-[2rem] border-4 border-border bg-ink px-6 py-12 text-center text-ink-foreground shadow-soft md:flex-1 md:py-16">
              <Wordmark className="text-2xl text-ink-foreground sm:text-3xl" />
              <p className="mx-auto mt-8 max-w-[22rem] text-base leading-snug text-ink-foreground/75">
                {c.okiGreeting}
                <span className="oki-landing-caret" aria-hidden="true" />
              </p>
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
