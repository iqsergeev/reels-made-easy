import { useEffect, useRef, useState } from "react";
import { OKI_SCENE } from "@/lib/author-unpack";
import { useContent } from "@/lib/landing-content";
import { cn } from "@/lib/utils";

/**
 * Картинка сцены: место под неё занято размерами, а если файл ещё не загрузился,
 * она плавно проявляется, а не выскакивает рывком посреди прокрутки.
 * Слой вынесен на видеокарту (translateZ), иначе Safari заново рисует маску при каждом кадре прокрутки.
 */
function OkiSceneImage({ className }: { className: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (ref.current && !ref.current.complete) setPending(true);
  }, []);
  return (
    <img
      ref={ref}
      src={OKI_SCENE}
      alt=""
      width={683}
      height={1151}
      decoding="async"
      onLoad={() => setPending(false)}
      onError={() => setPending(false)}
      className={cn(
        "transition-opacity duration-500 ease-out [backface-visibility:hidden] [transform:translateZ(0)] motion-reduce:transition-none",
        pending ? "opacity-0" : "opacity-100",
        className,
      )}
    />
  );
}

/**
 * Блок про OKI на главной: помощник во всех разделах, голос в «Чате» и «Распаковке»,
 * мягкие подсказки. На компьютере сцена заполняет правую колонку и растворяется
 * в фон. На телефоне заголовок сверху, затем сцена на всю ширину (персонаж целиком
 * виден), затем лид и карточки - текст не наезжает на персонажа.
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
      {/* Desktop: full-bleed scene in the right half, fades into the page on the left. */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[56%] md:block"
        aria-hidden="true"
        data-landing-loan="bg"
      >
        <OkiSceneImage className="oki-scene-desktop h-full w-full object-cover object-[48%_40%]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-5 py-16">
        <div className="md:grid md:grid-cols-2 md:gap-8">
          <div className="min-w-0">
            <p className="eyebrow">{c.okiEyebrow}</p>
            <h2 className="mt-4 text-3xl font-bold sm:text-4xl">{c.okiTitle}</h2>

            {/* Mobile: full-width scene banner under the heading. Natural crop
                aspect so the mascot (head, headphones, hand, play card) stays
                fully visible; lead and cards start below. */}
            <div className="relative -mx-5 mt-5 md:hidden" aria-hidden="true">
              <OkiSceneImage className="oki-scene-mobile block aspect-[2/3] h-auto w-full object-cover object-[center_top]" />
            </div>

            <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:mt-4 sm:text-lg">
              {c.okiLead}
            </p>
            <ul className="mt-6 space-y-3 md:mt-8">
              {c.okiItems.map((item) => (
                <li
                  key={item.t}
                  className="rounded-3xl border border-border/70 bg-background/90 p-5 shadow-card sm:p-6"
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
                  className="rounded-full border border-border/70 bg-background/90 px-3 py-1 text-sm text-muted-foreground"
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
