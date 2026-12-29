import { useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, PencilLine } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { ProductionKindLineArt } from "@/components/cabinet/ProductionKindLineArt";
import { useLang } from "@/lib/i18n";
import frame from "@/assets/frame-2.jpg";
import { Site, Steps, Formats, Guides, How, Modules } from "./Site";
import { FormatPreview } from "./FormatPreview";
import { CabinetSample, ContentSample } from "./CabinetSample";
import { siteCopy, type ProductId, type FormatId, type SystemId, isFormat } from "./copy";

function HookEditor() {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang } = useLang(),
    en = lang === "en";
  const [hook, setHook] = useState<string>(siteCopy[lang].sample);
  return (
    <>
      <button className="trial" type="button" id="tryedit" onClick={() => ref.current?.showModal()}>
        {en ? "Try the example" : "Попробовать пример"} <PencilLine size={18} />
      </button>
      <dialog id="editor" ref={ref} aria-labelledby="editor-title">
        <div className="modalcopy">
          <div>
            <h2 id="editor-title">{en ? "Write your hook" : "Напиши свой хук"}</h2>
            <p>
              {en
                ? "A preview only. Nothing is rendered or saved."
                : "Это пример. Монтаж не запускается, текст не сохраняется."}
            </p>
            <label htmlFor="hook">{en ? "Text on video" : "Текст на видео"}</label>
            <textarea
              id="hook"
              value={hook}
              maxLength={90}
              rows={3}
              aria-describedby="count"
              onChange={(e) => setHook(e.target.value)}
            />
            <small id="count">{hook.length} / 90</small>
            <form method="dialog">
              <button type="submit">{en ? "Close" : "Закрыть"}</button>
            </form>
          </div>
          <figure>
            <img className="photo" src={frame} alt="" />
            <div className="sticker">
              <span id="overlay">{hook}</span>
            </div>
          </figure>
        </div>
      </dialog>
    </>
  );
}

function Format({ id }: { id: FormatId }) {
  const { lang } = useLang(),
    en = lang === "en",
    data = siteCopy[lang].formats[id];
  return (
    <>
      <section className="hero product">
        <article>
          <div className="upper">
            <a href="/#formats">{en ? "Formats" : "Форматы"}</a>
            <i> / </i>
            {data.label}
          </div>
          <h1>{data.heading}</h1>
          <p>{data.description}</p>
          {id === "expert" ? (
            <a className="cta" href="#steps">
              {data.cta}
              <ArrowRight size={22} />
            </a>
          ) : (
            <Link to="/register" className="cta">
              {data.cta}
              <ArrowRight size={22} />
            </Link>
          )}
          <small>{data.note}</small>
          {id === "neural" && (
            <a className="localcta" href="/credits-pricing" data-testid="neural-pricing-link">
              {en ? "See generation prices" : "Посмотреть цены на генерацию"}
              <ArrowRight size={19} />
            </a>
          )}
          {id === "backing" && <HookEditor key={lang} />}
          {id === "expert" && (
            <a className="localcta" href="/products/connections">
              {en ? "See modules" : "Посмотреть модули"}
              <ArrowRight size={19} />
            </a>
          )}
        </article>
        <FormatPreview id={id} />
      </section>
      <section className="lower" id="steps">
        <h2>{data.how}</h2>
        <Steps
          steps={data.steps}
          lastExtra={
            id === "neural" ? (
              <a className="localcta" href="/credits-pricing">
                {en ? "Open pricing" : "Открыть цены"}
                <ArrowRight size={19} />
              </a>
            ) : undefined
          }
        />
      </section>
      <Formats except={id} />
      <aside className="mini-guide">
        <div>
          <small>{en ? "RELATED" : "ПО ТЕМЕ"}</small>
          <a href={data.guide[1]}>
            {data.guide[0]} <ArrowUpRight size={20} />
          </a>
        </div>
        <a className="localcta" href="/products/articles">
          {en ? "All guides" : "Все статьи"} <ArrowRight size={20} />
        </a>
      </aside>
    </>
  );
}

function System({ id }: { id: SystemId }) {
  const { lang } = useLang(),
    en = lang === "en",
    data = siteCopy[lang].system[id];
  return (
    <>
      <section className="hero sysh syspage">
        <article>
          <div className="upper">
            <a href="/">{en ? "Home" : "Главная"}</a>
            <i> / </i>
            {data.label}
          </div>
          <span className="eyebrow">{data.eyebrow}</span>
          <h1>{data.heading}</h1>
          <p>{data.description}</p>
          {id !== "articles" && (
            <Link className="cta" to={id === "oki" ? "/register" : "/login"}>
              {data.cta}
              <ArrowRight size={22} />
            </Link>
          )}
        </article>
        <div className="simwrap">
          {id === "articles" ? (
            <div className="studycard">
              <ProductionKindLineArt kind="teleprompter" className="art teleprompter" />
              <a className="localcta" href="#read">
                {en ? "Browse guides" : "Перейти к подборке"} <ArrowRight size={20} />
              </a>
            </div>
          ) : id === "connections" ? (
            <Modules named />
          ) : (
            <CabinetSample planning={id === "plan"} />
          )}
        </div>
      </section>
      {id === "oki" && (
        <>
          <How />
          <ContentSample />
        </>
      )}
      {id === "plan" && (
        <section className="block">
          <Steps steps={siteCopy[lang].plan} />
        </section>
      )}
      {id === "connections" && (
        <>
          <section className="block">
            <h2>{en ? "Three modules, three jobs" : "Три модуля, три задачи"}</h2>
            <Modules details named />
          </section>
          <section className="block split">
            <div className="sectioncopy">
              <span className="eyebrow">MCP</span>
              <h2>
                {en
                  ? "Connect an external AI assistant to xReels"
                  : "Подключи внешнего ИИ-ассистента к xReels"}
              </h2>
              <p className="lead">
                {en
                  ? "Choose which sections your assistant can read. Creating, editing and publishing content depend on permissions and settings."
                  : "Ты выбираешь, какие разделы ассистент может читать. Генерация, запись и публикация зависят от разрешений и настроек xReels."}
              </p>
            </div>
            <div className="step">
              <b>{en ? "Connection direction" : "Направление подключения"}</b>
              <p className="lead">
                {en ? "External AI" : "Внешний ИИ"} → xReels (MCP)
                <br />
                xReels → {en ? "connected service (module)" : "подключённый сервис (модуль)"}
              </p>
              <small>
                {en
                  ? "MCP does not turn on third-party tools inside the OKI agent in xReels."
                  : "MCP не включает сторонние инструменты в агенте OKI в xReels."}
              </small>
            </div>
          </section>
        </>
      )}
      {id === "articles" && <Guides full />}
    </>
  );
}

export function ProductPage({ id }: { id: ProductId }) {
  return (
    <Site>
      <main className={"wrap " + id}>{isFormat(id) ? <Format id={id} /> : <System id={id} />}</main>
    </Site>
  );
}
