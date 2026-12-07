import { OKI_SCENE } from "@/lib/author-unpack";
import { useContent } from "@/lib/landing-content";

/**
 * Блок про OKI на главной: помощник во всех разделах, голос в «Чате» и «Распаковке»,
 * мягкие подсказки. Сцена с персонажем OKI: на компьютере заполняет правую колонку
 * и растворяется в фон; на телефоне стоит сверху справа за заголовком, карточки ниже.
 */
export function OkiSection() {
  const c = useContent();

  return (
    <section
      id="oki"
      data-testid="oki-landing"
      className="relative overflow-hidden scroll-mt-10"
    >
      {/* Desktop: full-bleed scene in the right half, fades into the page on the left. */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[56%] md:block"
        aria-hidden="true"
      >
        <img
          src={OKI_SCENE}
          alt=""
          width={683}
          height={1151}
          className="oki-scene-desktop h-full w-full object-cover object-[48%_40%]"
        />
      </div>

      {/* Mobile: scene top-right behind the heading, fades left and bottom. */}
      <div
        className="pointer-events-none absolute right-0 top-0 h-[38rem] w-[22rem] max-w-[100%] md:hidden"
        aria-hidden="true"
      >
        <img
          src={OKI_SCENE}
          alt=""
          width={683}
          height={1151}
          className="oki-scene-mobile h-full w-full object-cover object-[30%_18%]"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-background to-transparent" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-16">
        <div className="md:grid md:grid-cols-2 md:gap-8">
          <div className="min-w-0">
            <div className="w-[58%] md:w-auto">
              <p className="eyebrow">{c.okiEyebrow}</p>
              <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.okiTitle}</h2>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
                {c.okiLead}
              </p>
            </div>
            <ul className="mt-6 space-y-3 md:mt-8">
              {c.okiItems.map((item) => (
                <li
                  key={item.t}
                  className="rounded-3xl border border-border/70 bg-background/80 p-5 shadow-card backdrop-blur-md sm:p-6"
                >
                  <h3 className="text-lg font-semibold tracking-tight">{item.t}</h3>
                  <p className="mt-2 text-muted-foreground">{item.d}</p>
                </li>
              ))}
            </ul>
            <ul className="mt-6 flex flex-wrap gap-2">
              {c.okiSections.map((name) => (
                <li
                  key={name}
                  className="rounded-full border border-border/70 bg-background/80 px-3 py-1 text-sm text-muted-foreground backdrop-blur-md"
                >
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <p className="sr-only">{c.okiSceneAlt}</p>
    </section>
  );
}
