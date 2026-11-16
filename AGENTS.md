<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Payments go through lava.top: invoice creation uses LAVA_API_KEY; cabinet subscription state is stored in owner-readable profiles and updated only by the authenticated public webhook.
- External render workers use bearer-protected /api/public/worker endpoints; privileged clients load only after fixed-digest constant-time authentication, keeping service credentials inside the site.
- Queue claiming and output completion use service-role-only SQL transactions with row locks; incomplete source manifests cannot be claimed and unuploaded or cross-batch output paths cannot become ready.
- Landing visual experiments use global semantic tokens and the cinematic-site presentation scope, keeping payment logic independent so redesigns do not alter checkout behavior.
- Theme preference is cosmetic browser storage applied after hydration via the document data-theme attribute; the opening section switches artwork and inherits theme text tokens so each theme stays readable.
- Landing copy lives in a per-language content dictionary (ru/en) chosen on the client after hydration from saved choice, browser language and time zone, so both versions share one layout and payment flow.
- Личный кабинет живёт на маршруте /cabinet: состояние держит сам роут, экраны лежат в src/components/cabinet, а ниши, периоды и демо-данные — в src/lib/cabinet-content.ts. Размер партии везде считается функцией batchSize от выбранного периода, фиксированного числа роликов в коде быть не должно.
- Вход и регистрация: формы в src/components/auth, маршруты /login и /register, а весь контакт с бэкендом сведён в src/lib/auth.ts. Бэкенд — Lovable Cloud; /cabinet лежит под _authenticated и без сессии уводит на /login.
- Keep subscription reads in currentPlan and event handling in the public TanStack lava webhook; verify X-Api-Key before privileged access and read expiration from lava invoices, so one-time payments and browser return parameters cannot grant access.
- Apply subscription events through a service-role-only atomic database function ordered by provider event time; retries and older events must not extend access or undo cancellation.
- Реквизиты продавца лежат в src/lib/legal.ts, тексты оферты и политики — в src/lib/legal-content.ts как структура из разделов; страницы /oferta и /privacy рисует общий компонент LegalPage. Все согласия на сайте и в кабинете ссылаются на эти страницы, а не на документы платёжного сервиса.
- Тема одна на весь проект: токены в src/styles.css, тёмная по умолчанию, светлая через data-theme="light". Акцент разведён на два токена: peach — заливка (кнопки, плашки), brand — акцентный текст, потому что лайм на светлом фоне нечитаем. Отдельной палитры у кабинета больше нет.
- В текстах для пользователя не используем слово «Магия»: действующее лицо — «сервис», процесс — «сборка». В коде имена MagicStep и runMagic остались, это только внутренние названия.
- Логотип рисует только src/components/Wordmark.tsx, размер задаётся классом. Своё написание названия в разметке не заводим, иначе оно разъезжается по страницам.
- Библиотека мемов (src/lib/cabinet-content.ts, MEME_CLIPS) содержит только ролики, права на которые у нас. Чужие мемы — вырезки из фильмов, шоу и чужих видео — в базу не добавляем: внутри платного продукта это распространение чужого контента, и претензия придёт владельцу сервиса. Пользователь может загрузить свой мем сам, это его ответственность.
- Разбор скриншотов профиля собран в src/lib/profile-scan.ts: там проверка файлов и заглушка scanProfileScreenshots. Изображения уходят на сервер, ключ модели в браузер не попадает.


- Cabinet state (niche, latest batch, signed output URLs) and Zernio publishing live in src/lib/cabinet.functions.ts; ready videos are signed with the admin client only after RLS-scoped reads confirm ownership, demo accounts get at most DEMO_REELS outputs, and the Zernio key stays server-side.
- Демо-лимит: без активной подписки — одна партия (queued/processing/ready; failed не считается). Правило в src/lib/demo-limit.ts, проверяется в createReelBatch и триггером enforce_demo_batch_limit в базе (0006_demo_batch_limit.sql); кабинет вместо загрузки показывает DemoPaywall с оплатой через lava.top.
- Онбординг кабинета — два шага без лишнего текста: шаг 1 — скриншот Instagram (src/lib/profile-scan*) или пара слов о себе + сайт (src/lib/brief.functions.ts: inferBrief, при сбое модели — разбор по ключевым словам из src/lib/brief-infer.ts); шаг 2 — загрузка подложек. Нишу, продукт, аудиторию и обращение не спрашиваем, а выводим; бриф хранится в profiles (0013). Ссылку на Instagram без входа не читаем: Instagram отдаёт логин-стену, поэтому только скриншот.
- Кодовое слово выбирается при создании партии (экран хуков и платная загрузка), не в онбординге: одно на все (profiles.code_word) или своё у каждого ролика (reel_batch_assets.code_word, profiles.code_word_mode). Логика — src/lib/code-words.ts. Призыв с кодовым словом только в подписи к ролику, на видео его нет. Режим none (без слова) — миграция 0014.
- Время публикации: три слота в день по Москве, по умолчанию 09:00 / 13:00 / 18:00 (src/lib/calendar-slots.ts). Своё время хранится в profiles.posting_slots (0015) и меняется прямо в «Календаре» (PostingSlotsEditor: строка со слотами под заголовком, карточка дня, время ролика) через set_profile_posting_slots — в «Настройках» его нет; до миграции кабинет берёт слоты по умолчанию. При смене времени переезжают только будущие ролики, ещё не отправленные в Zernio, — в тот же день на тот же по счёту слот (reslotCalendar); опубликованные и уже поставленные в Zernio не трогаем.
- Описание (подпись к посту) и кодовое слово ролика правятся в карточке «Календаря»: подпись по умолчанию собирается из хука и слова (reelCaption в src/lib/hook-text.ts), своя подпись хранится в reel_batch_outputs.caption (0017; до миграции поле только для чтения). Кодовое слово — reel_batch_assets.code_word (0013), режим none — 0014. Менять можно только будущие ролики, ещё не отправленные в Zernio; при публикации берётся сохранённая подпись, если она есть.
- Охватные ролики: подложка клиента заменяет в трендовом ролике либо начало, либо кусок в середине — решает разбор по каждому шаблону (worker/reach-segment.mjs: стыки сцен, время появления надписи-хука, человек в кадре; по умолчанию начало). Кусок хранится в reach_templates.insert_position / insert_start_sec / insert_end_sec, начало исходника для середины — head_path (0019). Пустое поле — начало, как у шаблонов из PR #38. Аудио исходника копируется целиком, музыка не прерывается.
