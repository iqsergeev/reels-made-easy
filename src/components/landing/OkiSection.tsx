import { OkiLandingFace } from "./OkiLandingFace";
import { useContent } from "@/lib/landing-content";

/**
 * Блок про OKI на главной: помощник во всех разделах, голос в «Чате» и «Распаковке»,
 * мягкие подсказки. Вместо статичной картинки - живое лицо OKI (то же, что в чате):
 * петля «покой - три точки - говорит». На компьютере оно стоит в правой колонке на мягком свечении.
 * На телефоне заголовок сверху, затем сцена с лицом на всю ширину, затем лид и карточки.
 */
export function OkiSection() {
  const c = useContent();

  return (
    <section
      id="oki"
      data-testid="oki-landing"
      className="relative overflow-hidden scroll-mt-10"
      data-landing-slide="oki"
    >
      {/* Desktop: the living face in the right half, on a soft glow that fades into the page. */}
      <div
        className="oki-stage oki-stage-desktop pointer-events-none absolute inset-y-0 right-0 hidden w-[56%] items-center justify-center md:flex"
        aria-hidden="true"
        data-landing-loan="bg"
      >
        <OkiLandingFace className="w-[min(24vw,40vh)]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-16">
        <div className="md:grid md:grid-cols-2 md:gap-8">
          <div className="min-w-0">
            <p className="eyebrow">{c.okiEyebrow}</p>
            <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.okiTitle}</h2>

            {/* Mobile: the living face on a glow under the heading; lead and cards start below. */}
            <div
              className="oki-stage oki-stage-mobile relative -mx-5 mt-5 flex items-center justify-center md:hidden"
              aria-hidden="true"
            >
              <OkiLandingFace className="h-[78%]" />
            </div>

            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:mt-4 sm:text-lg">
              {c.okiLead}
            </p>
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
