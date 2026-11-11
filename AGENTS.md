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

- Payments go through lava.top: a server function creates an invoice (API key in the LAVA_API_KEY secret) and the browser redirects to lava's payment page; lava.top delivers the product, so no database is needed.
- Landing visual experiments use global semantic tokens and the cinematic-site presentation scope, keeping payment logic independent so redesigns do not alter checkout behavior.
- Theme preference is cosmetic browser storage applied after hydration via the document data-theme attribute; the opening section switches artwork and inherits theme text tokens so each theme stays readable.
- Landing copy lives in a per-language content dictionary (ru/en) chosen on the client after hydration from saved choice, browser language and time zone, so both versions share one layout and payment flow.
- Личный кабинет живёт на маршруте /cabinet: состояние держит сам роут, экраны лежат в src/components/cabinet, а ниши, периоды и демо-данные — в src/lib/cabinet-content.ts. Размер партии везде считается функцией batchSize от выбранного периода, фиксированного числа роликов в коде быть не должно.
- Вход и регистрация: формы в src/components/auth, маршруты /login и /register, а весь контакт с бэкендом сведён в src/lib/auth.ts. Бэкенда пока нет — функции возвращают честную ошибку, а флаг AUTH_READY показывает предупреждение в форме. При подключении Cloud меняются только тела функций в auth.ts.
