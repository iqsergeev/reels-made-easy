import { Wordmark } from "@/components/Wordmark";
import { useLang } from "@/lib/i18n";
import frame1 from "@/assets/frame-1.jpg";
import frame2 from "@/assets/frame-2.jpg";
import frame3 from "@/assets/frame-3.jpg";
export function CabinetSample({ planning = false }: { planning?: boolean }) {
  const en = useLang().lang === "en";
  return (
    <div className="simcab">
      <div className="simside">
        <strong>
          <Wordmark />
        </strong>
        <div className={planning ? "simnav" : "simnav simactive"}>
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
            <path d="M3 5h18v13H9l-4 3v-3H3z" />
          </svg>
          <span>OKI</span>
        </div>
        <div className="simnav">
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
            <path d="M3 7h18v14H3zM3 11h18m-11 0 3-4m3 4 3-4" />
          </svg>
          <span>{en ? "Studio" : "Производство"}</span>
        </div>
        <div className="simnav">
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
            <path d="M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v7H4zM13 14h7v7h-7z" />
          </svg>
          <span>{en ? "My content" : "Мой контент"}</span>
        </div>
        <div className={planning ? "simnav simactive" : "simnav"}>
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
            <path d="M3 5h18v16H3zM3 10h18m-14-7v4m10-4v4" />
          </svg>
          <span>{en ? "Media plan" : "Медиаплан"}</span>
        </div>
        <div className="simnav">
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
            <path d="M8 3v5m8-5v5m-11 0h14v4a7 7 0 0 1-14 0zm7 11v3" />
          </svg>
          <span>{en ? "Modules" : "Модули"}</span>
        </div>
      </div>
      {planning ? (
        <div className="simbody">
          <div className="simsection">
            <b>{en ? "Media plan" : "Медиаплан"}</b>
            <small>{en ? "Example schedule" : "Пример расписания"}</small>
          </div>
          <div className="calpills">
            <span>{en ? "All" : "Все"}</span>
            <span>Instagram</span>
            <span>TikTok</span>
            <span>Facebook</span>
          </div>
          <div className="calnext">
            <small>{en ? "NEXT POST" : "СЛЕДУЮЩИЙ ВЫХОД"}</small>
            <b>{en ? "Tomorrow, 7:00 PM" : "Завтра, 19:00"}</b>
            <div>
              {en
                ? "I moved to the coast. Here’s what I missed."
                : "Я переехала к морю. Вот что я не учла"}
            </div>
          </div>
          <div className="calweek">
            <div>
              <small>{en ? "Mon" : "Пн"}</small>
              <b>·</b>
            </div>
            <div>
              <small>{en ? "Tue" : "Вт"}</small>
              <b>1</b>
            </div>
            <div>
              <small>{en ? "Wed" : "Ср"}</small>
              <b>·</b>
            </div>
            <div>
              <small>{en ? "Thu" : "Чт"}</small>
              <b>2</b>
            </div>
            <div>
              <small>{en ? "Fri" : "Пт"}</small>
              <b>·</b>
            </div>
            <div>
              <small>{en ? "Sat" : "Сб"}</small>
              <b>1</b>
            </div>
            <div>
              <small>{en ? "Sun" : "Вс"}</small>
              <b>·</b>
            </div>
          </div>
        </div>
      ) : (
        <div className="simbody">
          <div className="simsection">
            <b>OKI</b>
            <small>{en ? "Example conversation" : "Пример диалога"}</small>
          </div>
          <div className="simrequest">
            {en
              ? "Make a Reel from my walk by the coast. I want to talk about moving here."
              : "Собери Reels из видео с прогулки у моря. Хочу рассказать о переезде."}
          </div>
          <div className="simanswer">
            <div className="simname">
              <img src="/oki-avatar.webp" alt="" decoding="async" />
              OKI
            </div>
            <p>
              {en
                ? "Here’s a hook, script, and caption for the Reel. You can edit both the script and caption before rendering."
                : "Вот начало для ролика. Написал сценарий и описание. Можно поправить оба перед монтажом."}
            </p>
            <div className="simdraft">
              <img src={frame1} alt="" decoding="async" />
              <div>
                <small>{en ? "Script and caption" : "Сценарий и описание"}</small>
                <b>
                  {en
                    ? "I moved to the coast. Here’s what I missed."
                    : "Я переехала к морю. Вот что я не учла"}
                </b>
                <a href="/products/backing">
                  {en ? "Text over video " : "Видео с подложкой "}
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
                    <path d="M6 18L18 6M6 6h12v12" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export function ContentSample() {
  const en = useLang().lang === "en";
  return (
    <section className="block split">
      <div className="sectioncopy">
        <span className="eyebrow">{en ? "MY CONTENT" : "МОЙ КОНТЕНТ"}</span>
        <h2>{en ? "Review, download, and plan" : "Пересматривай, скачивай и планируй"}</h2>
        <p className="lead">
          {en
            ? "Find your finished work under My Content. Add videos to your content plan. Publishing requires a supported connected account and the appropriate access."
            : "Готовые работы остаются в «Моём контенте». Ролики можно поставить в медиаплан. Публикация доступна при подключении поддерживаемого аккаунта и зависит от доступа."}
        </p>
      </div>
      <div className="contentdemo">
        <div className="contenttop">
          <b>{en ? "Finished content" : "Готовый контент"}</b>
          <small>03</small>
        </div>
        <div className="pills">
          <span>{en ? "All" : "Все"}</span>
          <span>{en ? "Planned" : "В плане"}</span>
        </div>
        <div className="cliplist">
          <figure>
            <img className="photo" src={frame1} alt="" decoding="async" />
            <figcaption>{en ? "A walk by the coast" : "Прогулка у моря"}</figcaption>
          </figure>
          <figure>
            <img className="photo" src={frame2} alt="" decoding="async" />
            <figcaption>{en ? "Coffee before a meeting" : "Кофе перед встречей"}</figcaption>
          </figure>
          <figure>
            <img className="photo" src={frame3} alt="" decoding="async" />
            <figcaption>{en ? "The mountain view" : "Вид на горы"}</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
