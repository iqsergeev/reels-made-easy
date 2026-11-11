# Experimental redesign
- [x] Apply reference-inspired dark cinematic styling across the site.
- [x] Keep wording, prices, payment methods and consent links unchanged.
- [x] Verify mobile and desktop presentation and payment-form interactions.

# Theme and pinned payment button
- [x] Add light/dark switching and a bottom payment button linking directly to the form.
- [x] Verify theme persistence and form navigation on mobile and desktop.
# Личный кабинет (/cabinet)
- [x] Онбординг: ниша спрашивается один раз, под неё сразу показывается пример хука.
- [x] Размер партии считается от периода публикации (неделя / 2 недели / месяц), а не фиксирован.
- [x] Экраны загрузки, монтажа, готовой партии, автопубликации и настроек на общих токенах сайта.
- [ ] Подключить реальную загрузку файлов, генерацию хуков и очередь монтажа вместо демо-данных.
- [ ] Решить, откуда пользователь попадает в кабинет с лендинга.

# Аккаунты и вход
- [x] Ссылки «Войти» и «Регистрация» в шапке лендинга, на двух языках.
- [x] Страницы /login и /register в палитре кабинета, с проверкой полей и согласием.
- [x] Включить Lovable Cloud и авторизацию по почте, подставить вызовы в src/lib/auth.ts и снять AUTH_READY = false.
- [x] Закрыть /cabinet от неавторизованных.
- [x] Выход из аккаунта в меню на кружке с инициалами.
- [ ] Привязать партии и настройки к аккаунту — сейчас они живут только в состоянии страницы.
- [ ] Решить, что входит в бесплатный старт и где внутри кабинета стоит оплата.

