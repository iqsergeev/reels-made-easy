import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Play } from "lucide-react";
import { VIDEO_TEMPLATES } from "@/lib/prompt-templates";

/** Лучшие вертикальные шаблоны 9:16 - порядок каталога = порядок популярности. */
export const LANDING_VIDEO_TEMPLATES = VIDEO_TEMPLATES.filter(
  (t) => t.aspect === "9:16" && t.videoUrl && t.posterUrl,
).slice(0, 8);

function Card({ t, en }: { t: (typeof LANDING_VIDEO_TEMPLATES)[number]; en: boolean }) {
  const v = useRef<HTMLVideoElement>(null);
  const play = () => {
    const el = v.current;
    if (!el || !window.matchMedia("(hover: hover)").matches) return;
    el.preload = "auto";
    void el.play().catch(() => undefined);
  };
  const stop = () => {
    const el = v.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
  };
  return (
    <Link to="/register" className="vt-card" onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop}>
      <div className="vt-media">
        <video ref={v} src={t.videoUrl} poster={t.posterUrl} muted loop playsInline preload="none" aria-hidden="true" />
        <span className="vt-badge">
          <Play size={11} fill="currentColor" /> 9:16 · {t.duration} {en ? "s" : "сек"}
        </span>
      </div>
      <div className="vt-body">
        <strong>{en ? t.title.en : t.title.ru}</strong>
        <span className="vt-try">
          {en ? "Make one like this" : "Создать такое же"} <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  );
}

export function VideoTemplates({ en }: { en: boolean }) {
  return (
    <section className="block vtpl" data-landing-slide="video-templates" id="video-templates">
      <div className="sectioncopy">
        <span className="eyebrow">{en ? "VIDEO TEMPLATES" : "ШАБЛОНЫ ВИДЕО"}</span>
        <h2>{en ? "Pick a template - get a ready Reel" : "Выбери шаблон - получи готовый ролик"}</h2>
        <p className="lead">
          {en
            ? "Vertical 9:16 scenes that already catch views. Add your photo or idea, and xReels makes the video for you."
            : "Вертикальные сцены 9:16, которые уже набирают просмотры. Добавь своё фото или идею - xReels соберёт ролик за тебя."}
        </p>
      </div>
      <div className="vt-grid">
        {LANDING_VIDEO_TEMPLATES.map((t) => (
          <Card key={t.id} t={t} en={en} />
        ))}
      </div>
      <Link to="/register" className="localcta">
        {en ? "See all templates in Studio" : "Смотреть все шаблоны в Студии"} <ArrowRight size={20} />
      </Link>
    </section>
  );
}
