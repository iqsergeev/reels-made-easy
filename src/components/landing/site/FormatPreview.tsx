import { useLang } from "@/lib/i18n";
import { Wordmark } from "@/components/Wordmark";
import type { FormatId } from "./copy";
import frame1 from "@/assets/frame-1.jpg";
import frame2 from "@/assets/frame-2.jpg";
import frame3 from "@/assets/frame-3.jpg";
import back11 from "@/assets/assembly/back-11.jpg";
import back14 from "@/assets/assembly/back-14.jpg";
export function FormatPreview({ id }: { id: FormatId }) {
  const en = useLang().lang === "en";
  switch (id) {
    case "backing":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="panel">
              <b>{en ? "Reel draft" : "Черновик ролика"}</b>
              <div className="field">
                <small>
                  {en ? "On-screen text " : "Текст на видео "}
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M14 5l5 5M4 15l13-13 5 5-13 13-6 1z" />
                  </svg>
                </small>
                {en
                  ? "I had ten minutes before my first meeting"
                  : "У меня было 10 минут до первой встречи"}
              </div>
              <div className="field">
                <small>
                  {en ? "Caption " : "Описание "}
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M14 5l5 5M4 15l13-13 5 5-13 13-6 1z" />
                  </svg>
                </small>
                {en
                  ? "I used to spend them scrolling. Today I made my first Reel."
                  : "Раньше я бы листала ленту. Сегодня сняла свой первый Reels."}
              </div>
              <div className="pill illustrative">
                {en ? "Review and render" : "Подтвердить и собрать"}
              </div>
            </div>
            <div className="film">
              <img className="photo" src={frame2} alt="" decoding="async" />
              <div className="sticker">
                <span>
                  {en ? "I had ten minutes" : "У меня было 10 минут"}
                  <br />
                  {en ? "before my first meeting" : "до первой встречи"}
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    case "images":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="panel">
              <b>{en ? "Prompt" : "Описание"}</b>
              <div className="field prompt">
                {en
                  ? "A cover about small rituals: a bird’s-eye view of hands holding coffee in warm daylight."
                  : "Обложка о маленьких ритуалах: руки с чашкой кофе, вид сверху, тёплый дневной свет."}
              </div>
              <div className="chips">
                <span>{en ? "Aspect ratio 4:5" : "Формат 4:5"}</span>
              </div>
              <div className="pill illustrative">{en ? "Create image" : "Создать картинку"}</div>
            </div>
            <div className="film portrait">
              <img className="photo" src={back14} alt="" decoding="async" />
            </div>
          </div>
        </div>
      );
    case "carousels":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="slides">
              <div className="slide s0">
                <small>01 / 03</small>
                <strong>{en ? "3 shots for your first Reel" : "3 кадра для первого Reels"}</strong>
                <span>
                  <Wordmark />
                </span>
              </div>
              <div className="slide s1">
                <small>02 / 03</small>
                <strong>{en ? "Start with a face or hands" : "Начни с лица или рук"}</strong>
                <span>
                  <Wordmark />
                </span>
              </div>
              <div className="slide s2">
                <small>03 / 03</small>
                <strong>{en ? "Show one small detail" : "Покажи одну деталь"}</strong>
                <span>
                  <Wordmark />
                </span>
              </div>
            </div>
          </div>
        </div>
      );
    case "neural":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="storywrap">
              <div className="storyboard">
                <figure>
                  <img className="photo" src={frame1} alt="" decoding="async" />
                  <figcaption>{en ? "01 · Character" : "01 · Персонаж"}</figcaption>
                </figure>
                <figure>
                  <img className="photo" src={back11} alt="" decoding="async" />
                  <figcaption>{en ? "02 · Detail" : "02 · Деталь"}</figcaption>
                </figure>
                <figure>
                  <img className="photo" src={frame3} alt="" decoding="async" />
                  <figcaption>{en ? "03 · Scene" : "03 · Сцена"}</figcaption>
                </figure>
              </div>
              <small>{en ? "Storyboard · concept example" : "Раскадровка · пример идеи"}</small>
            </div>
          </div>
        </div>
      );
    case "teleprompter":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="reader">
              <div className="rhead">
                <b>{en ? "Teleprompter" : "Телесуфлёр"}</b>
                <span>{en ? "Line 2 of 4" : "Фраза 2 из 4"}</span>
              </div>
              <div className="body">
                <div>
                  {en ? "I used to wait for perfect lighting." : "Раньше я ждал идеального света."}
                </div>
                <strong>
                  {en ? "Then I filmed my first Reel" : "А потом снял свой первый"}
                  <br />
                  {en ? "right in my car." : "ролик прямо в машине."}
                </strong>
                <div>{en ? "You know what was harder?" : "Знаешь, что оказалось сложнее?"}</div>
              </div>
              <div className="foot">
                <div className="miniFilm">
                  <img
                    className="photo"
                    src="/examples/podlozhka/ex4.jpg"
                    alt=""
                    decoding="async"
                  />
                </div>
                <div>
                  <b>{en ? "Preview" : "Предпросмотр"}</b>
                  <small>{en ? "No recording" : "Камера без записи"}</small>
                </div>
                <span>{en ? "120 wpm" : "120 слов/мин"}</span>
                <div className="circle">
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path fill="white" d="M5 4 Q5 1 8 3L21 11Q22 12 21 13L8 21Q5 23 5 20Z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    case "expert":
      return (
        <div className="visual">
          <div className="stage demo">
            <div className="panel">
              <div className="saytop">
                <img src="/oki-avatar.webp" alt="" decoding="async" />
                <div>
                  <b>OKI</b>
                  <small>{en ? "Example avatar" : "Пример аватара"}</small>
                </div>
              </div>
              <div className="field">
                <small>
                  {en ? "Script " : "Реплика "}
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M14 5l5 5M4 15l13-13 5 5-13 13-6 1z" />
                  </svg>
                </small>
                {en
                  ? "Hey! See that coffee shop clip in your camera roll? Let’s turn it into a Reel."
                  : "Привет! Загляни в галерею. Видишь вчерашнее видео из кофейни? Давай сделаем из него Reels."}
              </div>
              <div className="wave">
                {[
                  18, 23, 52, 45, 66, 88, 71, 44, 64, 91, 78, 47, 34, 24, 25, 37, 57, 87, 99, 81,
                  64, 74, 85, 68, 55, 32, 24, 31, 41, 65, 53, 72, 61, 41, 33, 21, 28, 13,
                ].map((height, i) => (
                  <i key={i} style={{ height: height + "%" }} />
                ))}
              </div>
            </div>
            <div className="film">
              <img className="photo" src="/oki-scene.webp" alt="" decoding="async" />
              <div className="sticker" />
            </div>
          </div>
        </div>
      );
  }
}
