import { useEffect, useRef, useState } from "react";
import { ArrowRight, Play, Pause, RotateCcw } from "lucide-react";
import { useLang } from "@/lib/i18n";
import sea from "@/assets/frame-1.jpg";
import coffee from "@/assets/frame-2.jpg";
import sea328 from "@/assets/frame-1-328.webp";
import sea480 from "@/assets/frame-1-480.webp";
import coffee328 from "@/assets/frame-2-328.webp";
import coffee480 from "@/assets/frame-2-480.webp";
import "./demo.css";

const sources = [sea, coffee];
// Лёгкие версии кадров для маленьких превью: главный экран грузится быстрее (LCP).
const sourceSets = [
  sea328 + " 328w, " + sea480 + " 480w, " + sea + " 608w",
  coffee328 + " 328w, " + coffee480 + " 480w, " + coffee + " 608w",
];
const hooks = {
  ru: [
    "Я год откладывала это. А потом просто начала",
    "Что я сделала бы иначе, если бы начинала сегодня?",
  ],
  en: [
    "I put this off for a year. Then I just started.",
    "What would I do differently if I started today?",
  ],
};
const pairs = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
] as const;
type Combo = (typeof pairs)[number];
function Reel({ pair, large = false }: { pair: Combo; large?: boolean }) {
  const { lang } = useLang();
  const [scene, hook] = pair;
  const [ratio, name] =
    scene === 0
      ? ["9:16", lang === "ru" ? "У моря" : "By the sea"]
      : ["9:16", lang === "ru" ? "За кофе" : "Coffee break"];
  return (
    <div className="demo-output" key={scene + "-" + hook}>
      <img
        src={sources[scene]}
        srcSet={sourceSets[scene]}
        sizes={large ? "(max-width: 760px) 170px, 300px" : "(max-width: 760px) 45vw, 240px"}
        width={608}
        height={1088}
        alt={name}
        fetchPriority={large ? "high" : "auto"}
        loading={large ? "eager" : "lazy"}
      />
      <div className="demo-title">
        <span>
          {large
            ? lang === "ru"
              ? "Пример Reels"
              : "Sample Reel"
            : (scene ? "B" : "A") + (hook + 1)}
        </span>
        <span>{ratio}</span>
      </div>
      <div className="demo-text">
        <span>{hooks[lang][hook]}</span>
      </div>
      <div className="demo-track">
        <i />
      </div>
    </div>
  );
}

// No backend request. The animation illustrates combinations, never a paid batch.
export function ReelDemo() {
  const { lang } = useLang(),
    en = lang === "en";
  return (
    <div
      className="hero-preview"
      aria-label={
        en ? "Example: source clip, hook, finished Reel" : "Пример: исходник, хук и готовый Reels"
      }
    >
      <div className="hero-cards">
        <div className="hero-source">
          <img src={sea} alt="" />
          <span>{en ? "Camera roll" : "Из галереи"}</span>
        </div>
        <div className="hero-hook">
          <div>
            <img src="/oki-avatar.webp" width={24} height={24} alt="" />
            {en ? "OKI hook" : "Хук от OKI"}
          </div>
          <strong>{hooks[lang][0]}</strong>
        </div>
      </div>
      <div className="hero-arrow">
        <ArrowRight size={27} />
      </div>
      <Reel pair={pairs[0]} large />
    </div>
  );
}

export function ReelMatrix() {
  const { lang } = useLang(),
    en = lang === "en";
  const [count, setCount] = useState(0),
    [playing, setPlaying] = useState(false);
  const [instant, setInstant] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!playing || count === pairs.length) return;
    const timer = window.setTimeout(() => {
      setCount(count + 1);
      if (count === pairs.length - 1) setPlaying(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [playing, count]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) setPlaying(false);
    };
    const el = panel.current;
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            if (!entry?.isIntersecting) setPlaying(false);
          });
    if (el) io?.observe(el);
    document.addEventListener("visibilitychange", hide);
    return () => {
      io?.disconnect();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function play() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setInstant(true);
      setCount(count === pairs.length ? 0 : pairs.length);
      return;
    }
    setInstant(false);
    if (count === pairs.length) setCount(0);
    setPlaying(true);
  }
  const done = count === pairs.length;
  const Icon = playing ? Pause : done ? RotateCcw : Play;
  const label = playing
    ? en
      ? "Pause"
      : "Пауза"
    : done
      ? en
        ? instant
          ? "Reset"
          : "Replay"
        : instant
          ? "Сбросить"
          : "Повторить"
      : count
        ? en
          ? "Resume"
          : "Продолжить"
        : en
          ? "Show four versions"
          : "Показать 4 варианта";
  const [activeScene, activeHook] = pairs[count] ?? pairs[0];
  return (
    <section
      className="block demo-panel"
      ref={panel}
      id="demo"
      tabIndex={-1}
      data-landing-slide="demo"
    >
      <div>
        <h2>
          {en
            ? "Two clips. Two hooks. Four different Reels."
            : "Два видео. Два хука. Четыре разных Reels."}
        </h2>
        <p className="lead">
          {en
            ? "See how the same line feels over two different shots."
            : "Посмотри, как одна и та же фраза меняет смысл разных кадров."}
        </p>
        <div className="demo-sources">
          {sources.map((frame, i) => (
            <div className="sample-input" key={frame} data-lit={playing && activeScene === i}>
              <img src={frame} loading="lazy" alt="" />
              <b>{i ? "B" : "A"}</b>
            </div>
          ))}
        </div>
        <div className="demo-phrases">
          {hooks[lang].map((text, i) => (
            <div className="sample-input" key={i} data-lit={playing && activeHook === i}>
              <b>{i + 1}</b>
              <span>{text}</span>
            </div>
          ))}
        </div>
        <div className="demo-controls">
          <button
            type="button"
            className="cta"
            id="flow-play"
            onClick={play}
            aria-controls="outputs"
          >
            <Icon size={17} />
            {label}
          </button>
          <span role="status" aria-live="polite">
            {count} / 4
          </span>
        </div>
        <small>
          {en
            ? "Examples only. No generation or credits used."
            : "Демо сочетаний. Генерация не запускается, кредиты не тратятся."}
        </small>
      </div>
      <div id="outputs" aria-label={en ? "Preview grid" : "Примеры сочетаний"}>
        {pairs.map((pair, i) => (
          <div key={i} className="matrix-cell">
            {count > i ? (
              <Reel pair={pair} />
            ) : (
              <span>
                {pair[0] ? "B" : "A"}
                {pair[1] + 1}
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
