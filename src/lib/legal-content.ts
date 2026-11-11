import { SELLER } from "./legal";

/** Дата редакции документов. Меняйте при каждой правке текста. */
export const LEGAL_REVISION = "11 ноября 2026 г.";
export const LEGAL_REVISION_EN = "November 11, 2026";

export type LegalSection = { title: string; paragraphs: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };

const SELLER_FULL = `Индивидуальный предприниматель ${SELLER.name} (ОГРНИП ${SELLER.ogrnip}, ИНН ${SELLER.inn}, ${SELLER.address})`;

export const OFERTA: LegalDoc = {
  title: "Публичная оферта",
  intro: `${SELLER_FULL}, далее — «Исполнитель», предлагает любому дееспособному лицу, далее — «Пользователь», заключить договор на оказание услуг сервиса «Хитрые Reels» на условиях, изложенных ниже. Оплата подписки или использование сервиса означает полное согласие с этими условиями.`,
  sections: [
    {
      title: "1. Термины",
      paragraphs: [
        "Сервис — программный комплекс «Хитрые Reels», доступный на сайте trygrowig.com и в личном кабинете, который обрабатывает загруженные Пользователем видео и изображения, подбирает текстовые заготовки (хуки) и собирает из них короткие ролики.",
        "Личный кабинет — закрытый раздел сайта, доступный после регистрации.",
        "Подписка — платный доступ к полным возможностям Сервиса на срок один месяц с автоматическим продлением.",
        "Демо-доступ — бесплатные возможности Сервиса, предоставляемые после регистрации без оплаты.",
      ],
    },
    {
      title: "2. Предмет договора",
      paragraphs: [
        "Исполнитель предоставляет Пользователю доступ к Сервису через личный кабинет, а Пользователь оплачивает Подписку на условиях настоящей оферты.",
        "Услуга считается оказанной с момента открытия доступа к оплаченным возможностям Сервиса.",
        "Сервис является программным инструментом. Исполнитель не оказывает услуг по продвижению, маркетингу или рекламе и не выполняет работы по заказу Пользователя.",
      ],
    },
    {
      title: "3. Регистрация и демо-доступ",
      paragraphs: [
        "Для доступа к Сервису Пользователь регистрирует учётную запись, указывая адрес электронной почты и пароль. Пользователь отвечает за достоверность указанного адреса и за сохранность пароля.",
        "После регистрации Пользователь получает Демо-доступ: Сервис обрабатывает загруженные материалы и выдаёт ограниченное число роликов с нанесённым обозначением Сервиса.",
        "Демо-доступ предоставляется бесплатно и без гарантий доступности. Исполнитель вправе изменять его объём.",
      ],
    },
    {
      title: "4. Стоимость и порядок оплаты",
      paragraphs: [
        "Стоимость Подписки составляет 1 590 рублей за один месяц. Для оплаты в иностранной валюте действует цена, указанная на странице оплаты.",
        "Оплата производится через платёжный сервис lava.top. Исполнитель не получает и не хранит данные банковских карт Пользователя.",
        "Подписка продлевается автоматически каждый месяц путём списания очередного платежа, пока Пользователь её не отменит.",
        "Пользователь вправе отменить автоматическое продление в любой момент через платёжный сервис lava.top или обратившись к Исполнителю по адресу " +
          SELLER.email +
          ". После отмены доступ сохраняется до конца оплаченного периода.",
        "Исполнитель вправе изменить стоимость Подписки, уведомив Пользователя по электронной почте не менее чем за 10 дней. Изменение не распространяется на уже оплаченный период.",
      ],
    },
    {
      title: "5. Материалы Пользователя",
      paragraphs: [
        "Пользователь загружает в Сервис собственные видео и изображения и гарантирует, что обладает всеми необходимыми правами на них, включая согласия изображённых лиц.",
        "Запрещается загружать материалы, нарушающие законодательство Российской Федерации, права третьих лиц, а также материалы порнографического, экстремистского характера и материалы, содержащие призывы к насилию.",
        "Исключительные права на загруженные материалы и на созданные из них ролики остаются за Пользователем. Исполнитель обрабатывает материалы исключительно для оказания услуги и не использует их в иных целях без отдельного согласия Пользователя.",
        "Исполнитель вправе приостановить доступ при обоснованных подозрениях в нарушении настоящего раздела.",
      ],
    },
    {
      title: "6. Права на Сервис",
      paragraphs: [
        "Исключительные права на Сервис, его программный код, интерфейс и материалы принадлежат Исполнителю.",
        "Пользователю предоставляется право использования Сервиса по назначению на срок действия Подписки. Копирование, декомпиляция, перепродажа доступа и предоставление доступа третьим лицам не допускаются.",
      ],
    },
    {
      title: "7. Отсутствие гарантии результата",
      paragraphs: [
        "Сервис является инструментом подготовки видео. Исполнитель не гарантирует достижения Пользователем каких-либо показателей: количества просмотров, досмотров, подписчиков, обращений или продаж.",
        "Результат зависит от содержания материалов Пользователя, выбранной им темы, действий социальных сетей и иных обстоятельств вне контроля Исполнителя.",
        "Публикация роликов в социальных сетях производится средствами соответствующих площадок. Их правила, доступность и алгоритмы определяются самими площадками, Исполнитель за них не отвечает.",
      ],
    },
    {
      title: "8. Возврат денежных средств",
      paragraphs: [
        "Пользователь вправе отказаться от услуги и потребовать возврата уплаченной суммы за неиспользованный период, направив заявление на адрес " +
          SELLER.email +
          " с указанием адреса электронной почты учётной записи и даты платежа.",
        "Заявление рассматривается в течение 10 рабочих дней. Возврат производится тем же способом, которым была произведена оплата.",
        "Сумма возврата рассчитывается пропорционально оставшимся дням оплаченного периода. Платежи за уже завершившиеся периоды возврату не подлежат.",
      ],
    },
    {
      title: "9. Ответственность",
      paragraphs: [
        "Сервис предоставляется на условиях «как есть». Исполнитель прилагает разумные усилия для его бесперебойной работы, но не гарантирует отсутствия перерывов, вызванных техническими работами, сбоями оборудования, действиями третьих лиц или обстоятельствами непреодолимой силы.",
        "Ответственность Исполнителя за любые убытки ограничена суммой, уплаченной Пользователем за текущий период Подписки.",
        "Исполнитель не несёт ответственности за блокировку аккаунтов Пользователя в социальных сетях и за последствия публикации материалов.",
      ],
    },
    {
      title: "10. Персональные данные",
      paragraphs: [
        "Обработка персональных данных Пользователя осуществляется в соответствии с Политикой конфиденциальности, размещённой на сайте.",
      ],
    },
    {
      title: "11. Изменение оферты и разрешение споров",
      paragraphs: [
        "Исполнитель вправе изменять условия оферты. Новая редакция вступает в силу с момента размещения на сайте и не распространяется на уже оплаченный период.",
        "Стороны разрешают споры путём переговоров. Претензия направляется по адресу " +
          SELLER.email +
          " и рассматривается в течение 30 календарных дней. При недостижении согласия спор подлежит рассмотрению в суде по месту нахождения Исполнителя с учётом прав потребителя, установленных законодательством Российской Федерации.",
        "К отношениям сторон применяется законодательство Российской Федерации.",
      ],
    },
    {
      title: "12. Реквизиты Исполнителя",
      paragraphs: [`${SELLER_FULL}.`, `Электронная почта: ${SELLER.email}.`],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  title: "Политика конфиденциальности",
  intro: `Настоящая Политика описывает, какие персональные данные собирает ${SELLER_FULL} (далее — «Оператор») при использовании сайта trygrowig.com и сервиса «Хитрые Reels», для чего они используются и какие права есть у пользователя.`,
  sections: [
    {
      title: "1. Какие данные мы собираем",
      paragraphs: [
        "При оформлении заказа: имя и адрес электронной почты, указанные в форме.",
        "При регистрации в личном кабинете: адрес электронной почты и пароль в зашифрованном виде.",
        "При использовании сервиса: сведения, которые пользователь вводит сам (тема блога, описание продукта и аудитории, кодовое слово), а также загруженные им видео и изображения.",
        "Технические данные: IP-адрес, сведения о браузере и устройстве, данные файлов cookie, записи об обращениях к сервису.",
        "Сведения об оплате: факт, сумма и дата платежа, статус подписки. Данные банковских карт Оператору не передаются и им не хранятся — их обрабатывает платёжный сервис.",
      ],
    },
    {
      title: "2. Зачем мы их используем",
      paragraphs: [
        "Для исполнения договора: создание учётной записи, предоставление доступа, обработка загруженных материалов и подготовка роликов.",
        "Для приёма оплаты и учёта подписки.",
        "Для связи с пользователем по вопросам работы сервиса, включая служебные письма о статусе подписки и подтверждение адреса почты.",
        "Для обеспечения безопасности, выявления сбоев и злоупотреблений.",
        "Для улучшения сервиса на основании обезличенной статистики.",
        "Рекламные рассылки направляются только при наличии отдельного согласия и прекращаются по первому требованию.",
      ],
    },
    {
      title: "3. Основания обработки",
      paragraphs: [
        "Обработка ведётся на основании согласия пользователя, выраженного при заполнении формы или регистрации, а также для исполнения договора, стороной которого является пользователь, в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных».",
      ],
    },
    {
      title: "4. Кому передаются данные",
      paragraphs: [
        "Платёжному сервису lava.top — для приёма оплаты и возвратов.",
        "Поставщикам хостинга и облачной инфраструктуры, на мощностях которых работают сайт и личный кабинет.",
        "Поставщикам сервисов обработки текста, с помощью которых формируются текстовые заготовки. Передаются сведения о теме блога и описании продукта, указанные пользователем.",
        "Социальным сетям — только при использовании функции автоматической публикации и только теми данными, которые необходимы для размещения ролика.",
        "Государственным органам — в случаях и в объёме, предусмотренных законом.",
        "Данные не продаются и не передаются третьим лицам для их собственных рекламных целей.",
      ],
    },
    {
      title: "5. Трансграничная передача",
      paragraphs: [
        "Часть инфраструктуры, обеспечивающей работу сайта и личного кабинета, расположена за пределами Российской Федерации, в связи с чем персональные данные могут обрабатываться на территории иностранных государств. Пользователь, принимая настоящую Политику, выражает согласие на такую обработку.",
      ],
    },
    {
      title: "6. Сроки хранения",
      paragraphs: [
        "Данные учётной записи хранятся, пока она существует, и удаляются в течение 30 дней после её удаления.",
        "Загруженные пользователем видео и изображения хранятся в течение срока, необходимого для подготовки роликов, и удаляются после завершения обработки либо по запросу пользователя.",
        "Сведения о платежах хранятся в течение срока, установленного законодательством для бухгалтерских документов.",
      ],
    },
    {
      title: "7. Права пользователя",
      paragraphs: [
        "Пользователь вправе запросить сведения об обработке своих данных, потребовать их уточнения, блокирования или удаления, а также отозвать согласие на обработку.",
        "Для этого достаточно написать на " +
          SELLER.email +
          " с адреса, указанного при регистрации. Ответ направляется в течение 30 календарных дней.",
        "Отзыв согласия влечёт прекращение оказания услуг, поскольку без обработки данных предоставление доступа невозможно.",
      ],
    },
    {
      title: "8. Файлы cookie",
      paragraphs: [
        "Сайт использует файлы cookie и аналогичные технологии для работы авторизации, сохранения выбранных настроек и сбора обезличенной статистики посещений.",
        "Пользователь может отключить cookie в настройках браузера, но в этом случае вход в личный кабинет может стать невозможным.",
      ],
    },
    {
      title: "9. Защита данных",
      paragraphs: [
        "Оператор принимает правовые, организационные и технические меры для защиты данных от неправомерного доступа: передача данных осуществляется по защищённому соединению, пароли хранятся в виде необратимых хеш-значений, доступ к данным ограничен.",
      ],
    },
    {
      title: "10. Изменения",
      paragraphs: [
        "Оператор вправе изменять настоящую Политику. Действующая редакция всегда размещена на этой странице с указанием даты.",
        `Контакт для обращений: ${SELLER.email}.`,
      ],
    },
  ],
};

const SELLER_FULL_EN = `Individual entrepreneur ${SELLER.name} (OGRNIP ${SELLER.ogrnip}, TIN ${SELLER.inn}, ${SELLER.address})`;

export const OFERTA_EN: LegalDoc = {
  title: "Terms of Service",
  intro: `${SELLER_FULL_EN}, hereinafter the "Contractor", offers any legally capable person, hereinafter the "User", to enter into an agreement for the services of the "Clever Reels" service on the terms set out below. Paying for a subscription or using the service means full acceptance of these terms.`,
  sections: [
    {
      title: "1. Definitions",
      paragraphs: [
        'Service — the "Clever Reels" software available at trygrowig.com and in the personal account, which processes videos and images uploaded by the User, selects text hooks and assembles short clips from them.',
        "Personal account — a closed section of the website available after registration.",
        "Subscription — paid access to the full capabilities of the Service for one month with automatic renewal.",
        "Demo access — free capabilities of the Service provided after registration without payment.",
      ],
    },
    {
      title: "2. Subject of the agreement",
      paragraphs: [
        "The Contractor provides the User with access to the Service through the personal account, and the User pays for the Subscription under the terms of this offer.",
        "The service is considered rendered from the moment access to the paid capabilities of the Service is opened.",
        "The Service is a software tool. The Contractor does not provide promotion, marketing or advertising services and does not perform work on the User's order.",
      ],
    },
    {
      title: "3. Registration and demo access",
      paragraphs: [
        "To access the Service, the User registers an account by providing an email address and a password. The User is responsible for the accuracy of the provided address and for keeping the password safe.",
        "After registration, the User receives Demo access: the Service processes the uploaded materials and produces a limited number of clips bearing the Service's mark.",
        "Demo access is provided free of charge and without availability guarantees. The Contractor may change its scope.",
      ],
    },
    {
      title: "4. Price and payment procedure",
      paragraphs: [
        "The Subscription price is 1,590 rubles per month. For payment in foreign currency, the price shown on the payment page applies.",
        "Payment is made through the lava.top payment service. The Contractor does not receive or store the User's bank card data.",
        "The Subscription renews automatically every month by charging the next payment until the User cancels it.",
        "The User may cancel automatic renewal at any time through the lava.top payment service or by contacting the Contractor at " +
          SELLER.email +
          ". After cancellation, access remains until the end of the paid period.",
        "The Contractor may change the Subscription price by notifying the User by email at least 10 days in advance. The change does not apply to an already paid period.",
      ],
    },
    {
      title: "5. User materials",
      paragraphs: [
        "The User uploads their own videos and images to the Service and guarantees that they hold all necessary rights to them, including the consent of the persons depicted.",
        "It is prohibited to upload materials that violate the legislation of the Russian Federation, the rights of third parties, as well as pornographic or extremist materials and materials containing calls to violence.",
        "Exclusive rights to the uploaded materials and to the clips created from them remain with the User. The Contractor processes the materials solely to provide the service and does not use them for other purposes without the User's separate consent.",
        "The Contractor may suspend access in case of reasonable suspicion of a violation of this section.",
      ],
    },
    {
      title: "6. Rights to the Service",
      paragraphs: [
        "Exclusive rights to the Service, its program code, interface and materials belong to the Contractor.",
        "The User is granted the right to use the Service as intended for the duration of the Subscription. Copying, decompiling, reselling access and providing access to third parties are not allowed.",
      ],
    },
    {
      title: "7. No result guarantee",
      paragraphs: [
        "The Service is a video preparation tool. The Contractor does not guarantee that the User will achieve any metrics: number of views, watch time, followers, inquiries or sales.",
        "The result depends on the content of the User's materials, the chosen topic, the actions of social networks and other circumstances beyond the Contractor's control.",
        "Clips are published on social networks using the tools of the respective platforms. Their rules, availability and algorithms are determined by the platforms themselves, and the Contractor is not responsible for them.",
      ],
    },
    {
      title: "8. Refunds",
      paragraphs: [
        "The User may refuse the service and request a refund of the paid amount for the unused period by sending a request to " +
          SELLER.email +
          " stating the account email address and the payment date.",
        "The request is reviewed within 10 business days. The refund is made by the same method used for payment.",
        "The refund amount is calculated proportionally to the remaining days of the paid period. Payments for already completed periods are non-refundable.",
      ],
    },
    {
      title: "9. Liability",
      paragraphs: [
        'The Service is provided on an "as is" basis. The Contractor makes reasonable efforts to keep it running smoothly but does not guarantee the absence of interruptions caused by maintenance, equipment failures, actions of third parties or force majeure.',
        "The Contractor's liability for any losses is limited to the amount paid by the User for the current Subscription period.",
        "The Contractor is not responsible for the blocking of the User's social network accounts or for the consequences of publishing materials.",
      ],
    },
    {
      title: "10. Personal data",
      paragraphs: [
        "The User's personal data is processed in accordance with the Privacy Policy published on the website.",
      ],
    },
    {
      title: "11. Changes to the offer and dispute resolution",
      paragraphs: [
        "The Contractor may change the terms of this offer. The new version takes effect from the moment it is published on the website and does not apply to an already paid period.",
        "The parties resolve disputes through negotiations. A claim is sent to " +
          SELLER.email +
          " and is reviewed within 30 calendar days. If no agreement is reached, the dispute is subject to consideration in court at the Contractor's location, taking into account consumer rights established by the legislation of the Russian Federation.",
        "The legislation of the Russian Federation applies to the relations of the parties.",
      ],
    },
    {
      title: "12. Contractor details",
      paragraphs: [`${SELLER_FULL_EN}.`, `Email: ${SELLER.email}.`],
    },
  ],
};

export const PRIVACY_EN: LegalDoc = {
  title: "Privacy Policy",
  intro: `This Policy describes what personal data ${SELLER_FULL_EN} (hereinafter the "Operator") collects when the trygrowig.com website and the "Clever Reels" service are used, what it is used for and what rights the user has.`,
  sections: [
    {
      title: "1. What data we collect",
      paragraphs: [
        "When placing an order: the name and email address provided in the form.",
        "When registering in the personal account: email address and password in encrypted form.",
        "When using the service: the information the user enters themselves (blog topic, product and audience description, code word), as well as the videos and images they upload.",
        "Technical data: IP address, browser and device information, cookie data, records of requests to the service.",
        "Payment information: the fact, amount and date of payment, subscription status. Bank card data is not transferred to or stored by the Operator — it is processed by the payment service.",
      ],
    },
    {
      title: "2. Why we use it",
      paragraphs: [
        "To perform the agreement: creating an account, providing access, processing uploaded materials and preparing clips.",
        "To accept payments and track the subscription.",
        "To communicate with the user about the operation of the service, including service emails about the subscription status and email address confirmation.",
        "To ensure security and to detect failures and abuse.",
        "To improve the service based on anonymized statistics.",
        "Promotional mailings are sent only with separate consent and stop upon first request.",
      ],
    },
    {
      title: "3. Legal basis for processing",
      paragraphs: [
        "Processing is carried out on the basis of the user's consent expressed when filling out the form or registering, as well as for the performance of an agreement to which the user is a party, in accordance with Federal Law No. 152-FZ of July 27, 2006 \"On Personal Data\".",
      ],
    },
    {
      title: "4. Who the data is transferred to",
      paragraphs: [
        "The lava.top payment service — to accept payments and refunds.",
        "Hosting and cloud infrastructure providers on whose capacities the website and personal account operate.",
        "Text processing service providers used to generate text hooks. The blog topic and product description provided by the user are transferred.",
        "Social networks — only when the automatic publishing feature is used and only the data necessary to post the clip.",
        "Government authorities — in cases and to the extent provided by law.",
        "Data is not sold and is not transferred to third parties for their own advertising purposes.",
      ],
    },
    {
      title: "5. Cross-border transfer",
      paragraphs: [
        "Part of the infrastructure powering the website and personal account is located outside the Russian Federation, so personal data may be processed on the territory of foreign states. By accepting this Policy, the User consents to such processing.",
      ],
    },
    {
      title: "6. Retention periods",
      paragraphs: [
        "Account data is stored while the account exists and is deleted within 30 days after its deletion.",
        "Videos and images uploaded by the user are stored for the period necessary to prepare the clips and are deleted after processing is completed or upon the user's request.",
        "Payment information is stored for the period established by law for accounting documents.",
      ],
    },
    {
      title: "7. User rights",
      paragraphs: [
        "The User may request information about the processing of their data, demand its correction, blocking or deletion, and withdraw consent to processing.",
        "To do this, it is enough to write to " +
          SELLER.email +
          " from the address provided during registration. A response is sent within 30 calendar days.",
        "Withdrawing consent leads to the termination of services, since access cannot be provided without data processing.",
      ],
    },
    {
      title: "8. Cookies",
      paragraphs: [
        "The website uses cookies and similar technologies for authorization, saving selected settings and collecting anonymized visit statistics.",
        "The User can disable cookies in their browser settings, but in this case signing in to the personal account may become impossible.",
      ],
    },
    {
      title: "9. Data protection",
      paragraphs: [
        "The Operator takes legal, organizational and technical measures to protect data from unauthorized access: data is transmitted over a secure connection, passwords are stored as irreversible hash values, and access to data is restricted.",
      ],
    },
    {
      title: "10. Changes",
      paragraphs: [
        "The Operator may change this Policy. The current version is always published on this page with the date indicated.",
        `Contact for inquiries: ${SELLER.email}.`,
      ],
    },
  ],
};
