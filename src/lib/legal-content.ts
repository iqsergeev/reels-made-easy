import { SELLER } from "./legal";

/** Дата редакции документов. Меняйте при каждой правке текста. */
export const LEGAL_REVISION = "19 декабря 2026 г.";
export const LEGAL_REVISION_EN = "December 19, 2026";

export type LegalSection = { title: string; paragraphs: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };

const SELLER_FULL = `Индивидуальный предприниматель ${SELLER.name} (ОГРНИП ${SELLER.ogrnip}, ИНН ${SELLER.inn}, ${SELLER.address})`;

export const OFERTA: LegalDoc = {
  title: "Публичная оферта",
  intro: `${SELLER_FULL}, далее - «Исполнитель», предлагает любому дееспособному лицу, далее - «Пользователь», заключить договор на оказание услуг сервиса xReels на условиях, изложенных ниже. Оплата подписки или использование сервиса означает полное согласие с этими условиями.`,
  sections: [
    {
      title: "1. Термины",
      paragraphs: [
        "Сервис - программный комплекс xReels, доступный на сайте xreels.one и в личном кабинете, который обрабатывает загруженные Пользователем видео и изображения, подбирает текстовые заготовки (хуки) и собирает из них короткие ролики.",
        "Личный кабинет - закрытый раздел сайта, доступный после регистрации.",
        "Подписка - платный доступ к полным возможностям Сервиса на срок один месяц с автоматическим продлением.",
        "Демо-доступ - бесплатные возможности Сервиса, предоставляемые после регистрации без оплаты.",
        "Оферта - настоящий документ, размещённый на сайте и адресованный неопределённому кругу лиц.",
        "Акцепт - полное и безоговорочное принятие условий Оферты путём регистрации с отметкой о согласии с Офертой, оплаты Подписки либо начала использования Сервиса (ст. 435, 437, 438 Гражданского кодекса Российской Федерации).",
        "Потребитель - Пользователь, являющийся гражданином и использующий Сервис для личных, семейных, домашних и иных нужд, не связанных с осуществлением предпринимательской деятельности.",
      ],
    },
    {
      title: "2. Предмет договора",
      paragraphs: [
        "Исполнитель предоставляет Пользователю доступ к Сервису через личный кабинет, а Пользователь оплачивает Подписку на условиях настоящей оферты.",
        "Услуга считается оказанной с момента открытия доступа к оплаченным возможностям Сервиса.",
        "Сервис является программным инструментом. Исполнитель не оказывает услуг по продвижению, маркетингу или рекламе и не выполняет работы по заказу Пользователя.",
        "Договор заключается в письменной форме путём акцепта Оферты (п. 3 ст. 434, п. 3 ст. 438 Гражданского кодекса Российской Федерации). Подписание отдельных документов не требуется. Договор считается заключённым с момента акцепта.",
      ],
    },
    {
      title: "3. Регистрация и демо-доступ",
      paragraphs: [
        "Для доступа к Сервису Пользователь регистрирует учётную запись, указывая адрес электронной почты и пароль. Пользователь отвечает за достоверность указанного адреса и за сохранность пароля.",
        "После регистрации Пользователь получает Демо-доступ: Сервис обрабатывает загруженные материалы и выдаёт ограниченное число роликов с нанесённым обозначением Сервиса.",
        "Демо-доступ предоставляется бесплатно и без гарантий доступности. Исполнитель вправе изменять его объём.",
        "Регистрируясь, Пользователь подтверждает, что он дееспособен и достиг возраста 18 лет либо использует Сервис с согласия законных представителей.",
        "Пользователь отвечает за все действия, совершённые в его личном кабинете, и обязан незамедлительно сообщить Исполнителю о несанкционированном доступе к учётной записи.",
      ],
    },
    {
      title: "4. Стоимость и порядок оплаты",
      paragraphs: [
        "Цена, валюта и период новой Подписки указываются до оплаты. Условия ранее оформленных Подписок не изменяются.",
        "Оплата производится через платёжный сервис. Исполнитель не получает и не хранит данные банковских карт Пользователя.",
        "Подписка продлевается автоматически каждый месяц путём списания очередного платежа, пока Пользователь её не отменит.",
        "Пользователь вправе отменить автоматическое продление в любой момент через платёжный сервис или обратившись к Исполнителю по адресу " +
          SELLER.email +
          ". После отмены доступ сохраняется до конца оплаченного периода.",
        "Исполнитель вправе изменить стоимость Подписки, уведомив Пользователя по электронной почте не менее чем за 10 дней. Изменение не распространяется на уже оплаченный период.",
        "Оплата считается произведённой с момента поступления платежа платёжному сервису. Очередной платёж за каждый следующий месяц списывается автоматически в порядке и в сроки, установленные платёжным сервисом, тем способом оплаты, который Пользователь указал при первой оплате. Если списание не удалось, доступ к платным возможностям Сервиса может быть приостановлен до поступления оплаты.",
        "Дополнительные платные возможности (например, публикация роликов через каждый подключённый аккаунт социальной сети) могут предоставляться за отдельную плату, указанную на странице оплаты, и подключаются только по выбору Пользователя.",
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
        "Сервис является инструментом подготовки видео. Исполнитель не гарантирует, что Сервис будет соответствовать конкретным субъективным ожиданиям Пользователя, и не гарантирует достижения Пользователем каких-либо коммерческих, маркетинговых или иных показателей, включая количество просмотров, охват, досмотры, подписчиков, обращения, продажи или доход.",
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
        "Отмена автоматического продления (раздел 4) прекращает будущие списания и сама по себе не влечёт возврата за уже оплаченный период. Возврат за этот период производится по заявлению Пользователя в порядке, указанном выше.",
        "Временные технические сбои, неисправности, плановые или внеплановые технические работы, задержки, ограничения либо временная недоступность отдельных инструментов, функций или Сервиса в целом, в том числе в период обновления и развития платформы, не являются ненадлежащим оказанием услуг и не составляют нарушения обязательств Исполнителя. Такие обстоятельства сами по себе не изменяют порядок возврата, установленный настоящим разделом, и не ограничивают права Пользователя-потребителя, предусмотренные законом.",
        "Если услуга оказана ненадлежащим образом, Пользователь-потребитель вправе потребовать соразмерного уменьшения стоимости или возврата уплаченной суммы за соответствующий период в порядке, предусмотренном Законом Российской Федерации от 07.02.1992 № 2300-1 «О защите прав потребителей». Условия настоящего раздела не ограничивают права Пользователя-потребителя, установленные законом.",
      ],
    },
    {
      title: "9. Ответственность",
      paragraphs: [
        "Сервис предоставляется на условиях «как есть» и «как доступно», без каких-либо явных или подразумеваемых гарантий бесперебойной, безошибочной или непрерывной работы.",
        "Исполнитель прилагает разумные усилия для поддержания работоспособности Сервиса. При этом возможны временные технические сбои, неисправности, плановые или внеплановые технические работы, задержки, ограничения либо временная недоступность отдельных инструментов, функций или Сервиса в целом, в том числе в период активного обновления и развития платформы. Наступление таких обстоятельств не является нарушением обязательств Исполнителя и не признаётся ненадлежащим оказанием услуг.",
        "Исполнитель не гарантирует, что Сервис будет соответствовать конкретным субъективным ожиданиям Пользователя либо обеспечит конкретные коммерческие, маркетинговые результаты, показатели охвата или дохода.",
        "В пределах, допустимых законом, Исполнитель не несёт ответственности за любые прямые или косвенные убытки, упущенную выгоду, а также за временную невозможность использования отдельных функций Сервиса. Ответственность Исполнителя за убытки ограничена суммой, уплаченной Пользователем за текущий период Подписки.",
        "Исполнитель не несёт ответственности за блокировку аккаунтов Пользователя в социальных сетях и за последствия публикации материалов.",
        "Исполнитель не отвечает за содержание материалов, загруженных Пользователем, и за нарушение Пользователем прав третьих лиц. Претензии третьих лиц, вызванные такими материалами, Пользователь урегулирует самостоятельно.",
        "Ограничение ответственности, предусмотренное настоящим разделом, применяется в пределах, допустимых законом, и не лишает Пользователя-потребителя прав, установленных законодательством о защите прав потребителей.",
      ],
    },
    {
      title: "10. Обстоятельства непреодолимой силы",
      paragraphs: [
        "Стороны освобождаются от ответственности за полное или частичное неисполнение обязательств, если оно вызвано обстоятельствами непреодолимой силы (ст. 401 Гражданского кодекса Российской Федерации): стихийными бедствиями, военными действиями, актами органов власти, массовыми сбоями в работе сетей связи, электроснабжения, платёжных систем и поставщиков инфраструктуры, а также иными чрезвычайными и непредотвратимыми при данных условиях обстоятельствами.",
        "Сторона, для которой исполнение стало невозможным, в разумный срок уведомляет об этом другую сторону. Срок исполнения обязательств продлевается на время действия таких обстоятельств.",
        "Если обстоятельства непреодолимой силы длятся более 30 календарных дней, любая из сторон вправе отказаться от договора. В этом случае Исполнитель возвращает оплату за период, в течение которого Сервис не оказывался.",
      ],
    },
    {
      title: "11. Персональные данные",
      paragraphs: [
        "Обработка персональных данных Пользователя осуществляется в соответствии с Политикой конфиденциальности, размещённой на сайте по адресу xreels.one/privacy. Согласие на обработку персональных данных и порядок его отзыва изложены в разделе 10 Политики.",
      ],
    },
    {
      title: "12. Срок действия договора и изменение оферты",
      paragraphs: [
        "Договор вступает в силу с момента акцепта и действует до его расторжения. Подписка действует в течение оплаченного периода и продлевается автоматически до тех пор, пока Пользователь не отменит продление (раздел 4).",
        "Пользователь вправе в любой момент отказаться от договора, отменив продление Подписки или удалив учётную запись. Возврат оплаты в этом случае производится в порядке раздела 8.",
        "Исполнитель вправе расторгнуть договор в одностороннем порядке при существенном нарушении Пользователем условий Оферты, в частности раздела 5, уведомив Пользователя по электронной почте. Вопрос возврата за неиспользованный период в этом случае решается в соответствии с законодательством Российской Федерации.",
        "Исполнитель вправе изменять условия оферты. Новая редакция вступает в силу с момента размещения на сайте с указанием даты редакции и не распространяется на уже оплаченный период. Продолжение использования Сервиса после вступления в силу новой редакции означает согласие с ней; если Пользователь не согласен, он вправе отказаться от продления Подписки.",
      ],
    },
    {
      title: "13. Претензионный порядок, применимое право и разрешение споров",
      paragraphs: [
        "Стороны разрешают споры путём переговоров. До обращения в суд Пользователь направляет письменную претензию по адресу " +
          SELLER.email +
          " с указанием адреса электронной почты учётной записи, существа требований и приложением подтверждающих документов. Претензия рассматривается в течение 30 календарных дней со дня получения.",
        "Для Пользователей, не являющихся потребителями, соблюдение претензионного порядка обязательно. Для Пользователей-потребителей досудебный порядок не лишает права обратиться в суд.",
        "При недостижении согласия спор подлежит рассмотрению в суде по месту нахождения Исполнителя. Пользователь-потребитель вправе также предъявить иск по месту своего жительства или пребывания либо по месту заключения или исполнения договора (п. 2 ст. 17 Закона Российской Федерации «О защите прав потребителей»).",
        "К отношениям сторон применяется законодательство Российской Федерации.",
      ],
    },
    {
      title: "14. Реквизиты и контакты Исполнителя",
      paragraphs: [`${SELLER_FULL}.`, `Электронная почта для обращений, претензий и заявлений о возврате: ${SELLER.email}.`, "Сайт: xreels.one."],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  title: "Политика конфиденциальности",
  intro: `Настоящая Политика описывает, какие персональные данные собирает ${SELLER_FULL} (далее - «Оператор») при использовании сайта xreels.one и сервиса xReels, для чего они используются и какие права есть у пользователя.`,
  sections: [
    {
      title: "1. Какие данные мы собираем",
      paragraphs: [
        "При оформлении заказа: имя и адрес электронной почты, указанные в форме.",
        "При регистрации в личном кабинете: адрес электронной почты и пароль в зашифрованном виде.",
        "При использовании сервиса: сведения, которые пользователь вводит сам (тема блога, описание продукта и аудитории, кодовое слово), а также загруженные им видео и изображения.",
        "При использовании ассистента OKI: сообщения пользователя в чате и голосовом режиме, а также сведения о пользователе (ниша, стиль, цели, предпочтения), которые ассистент запоминает из переписки. Пользователь может просмотреть и удалить их в разделе «Мой аккаунт».",
        "При подключении аккаунтов социальных сетей: название аккаунта и технические данные доступа, необходимые для публикации роликов по поручению пользователя.",
        "При обращении к Оператору: адрес электронной почты и содержание обращения.",
        "Технические данные: IP-адрес, сведения о браузере и устройстве, данные файлов cookie, записи об обращениях к сервису.",
        "Сведения об оплате: факт, сумма и дата платежа, статус подписки. Данные банковских карт Оператору не передаются и им не хранятся - их обрабатывает платёжный сервис.",
      ],
    },
    {
      title: "2. Зачем мы их используем",
      paragraphs: [
        "Для исполнения договора: создание учётной записи, предоставление доступа, обработка загруженных материалов и подготовка роликов.",
        "Для приёма оплаты и учёта подписки.",
        "Для связи с пользователем по вопросам работы сервиса, включая служебные письма о статусе подписки и подтверждение адреса почты.",
        "Для работы ассистента OKI: учёт запомненных сведений, чтобы ответы соответствовали нише и целям пользователя.",
        "Для обеспечения безопасности, выявления сбоев и злоупотреблений.",
        "Для исполнения требований законодательства: бухгалтерский и налоговый учёт, ответы на запросы уполномоченных органов.",
        "Для улучшения сервиса на основании обезличенной статистики.",
        "Рекламные рассылки направляются только при наличии отдельного согласия и прекращаются по первому требованию.",
      ],
    },
    {
      title: "3. Основания обработки",
      paragraphs: [
        "Обработка ведётся в соответствии с Федеральным законом от 27.07.2006 № 152-ФЗ «О персональных данных» на следующих основаниях: согласие пользователя, выраженное при регистрации, заполнении формы или оплате (п. 1 ч. 1 ст. 6); исполнение договора, стороной которого является пользователь (п. 5 ч. 1 ст. 6); исполнение обязанностей, возложенных на Оператора законом, в том числе по ведению бухгалтерского учёта (п. 2 ч. 1 ст. 6).",
        "Оператор обрабатывает только те данные, которые необходимы для заявленных целей, и не обрабатывает данные, избыточные по отношению к ним. Обработка осуществляется как с использованием средств автоматизации, так и без них.",
      ],
    },
    {
      title: "4. Кому передаются данные",
      paragraphs: [
        "Платёжному сервису - для приёма оплаты и возвратов.",
        "Поставщикам хостинга и облачной инфраструктуры, на мощностях которых работают сайт и личный кабинет.",
        "Поставщикам сервисов обработки текста и сервисов на основе искусственного интеллекта, с помощью которых формируются текстовые заготовки и ответы ассистента. Передаются сведения о теме блога и описании продукта, сообщения пользователя и сведения, необходимые для ответа.",
        "Социальным сетям - только при использовании функции автоматической публикации и только теми данными, которые необходимы для размещения ролика.",
        "Государственным органам - в случаях и в объёме, предусмотренных законом.",
        "Данные не продаются и не передаются третьим лицам для их собственных рекламных целей.",
        "Оператор вправе поручить обработку данных третьему лицу на основании договора (ч. 3 ст. 6 Федерального закона № 152-ФЗ). Такие лица обязаны соблюдать конфиденциальность данных и меры по их защите.",
      ],
    },
    {
      title: "5. Трансграничная передача",
      paragraphs: [
        "Часть инфраструктуры, обеспечивающей работу сайта и личного кабинета, расположена за пределами Российской Федерации, в связи с чем персональные данные могут обрабатываться на территории иностранных государств. Пользователь, принимая настоящую Политику, выражает согласие на такую обработку.",
        "Трансграничная передача осуществляется в соответствии со ст. 12 Федерального закона № 152-ФЗ и только в объёме, необходимом для оказания услуг.",
      ],
    },
    {
      title: "6. Сроки хранения",
      paragraphs: [
        "Данные учётной записи хранятся, пока она существует, и удаляются в течение 30 дней после её удаления.",
        "Загруженные пользователем видео и изображения хранятся в течение срока, необходимого для подготовки роликов, и удаляются после завершения обработки либо по запросу пользователя.",
        "Сведения о платежах хранятся в течение срока, установленного законодательством для бухгалтерских документов.",
        "Сведения, которые запоминает ассистент OKI, хранятся до их удаления пользователем в разделе «Мой аккаунт» либо до удаления учётной записи.",
        "По достижении целей обработки или в случае отзыва согласия данные уничтожаются либо обезличиваются в срок не более 30 дней, если более длительное хранение не требуется законом или договором.",
      ],
    },
    {
      title: "7. Права пользователя",
      paragraphs: [
        "Пользователь вправе: получить подтверждение факта обработки своих данных и сведения о ней; получить доступ к своим данным; требовать их уточнения, блокирования или уничтожения, если они неполные, устаревшие, неточные, незаконно получены или не нужны для заявленной цели; отозвать согласие на обработку; возражать против решений, принимаемых только на основании автоматизированной обработки; обжаловать действия Оператора в уполномоченном органе по защите прав субъектов персональных данных (Роскомнадзор) или в суде.",
        "Для этого достаточно написать на " +
          SELLER.email +
          " с адреса, указанного при регистрации. На запрос о сведениях об обработке и доступе к данным Оператор отвечает в течение 10 рабочих дней (срок может быть продлён не более чем на 5 рабочих дней с мотивированным уведомлением). Требование об уточнении, блокировании или уничтожении данных исполняется в течение 7 рабочих дней после подтверждения оснований.",
        "Отзыв согласия влечёт прекращение оказания услуг, поскольку без обработки данных предоставление доступа невозможно.",
      ],
    },
    {
      title: "8. Файлы cookie",
      paragraphs: [
        "Сайт использует файлы cookie и аналогичные технологии для работы авторизации, сохранения выбранных настроек (язык интерфейса, состояние боковой панели) и сбора обезличенной статистики посещений.",
        "Технические cookie необходимы для работы сайта и личного кабинета. Аналитические cookie используются только в обезличенном виде и не позволяют установить личность пользователя.",
        "Продолжая использовать сайт, пользователь соглашается на использование cookie. Он может отключить их в настройках браузера, но в этом случае вход в личный кабинет может стать невозможным.",
      ],
    },
    {
      title: "9. Защита данных",
      paragraphs: [
        "Оператор принимает правовые, организационные и технические меры для защиты данных от неправомерного доступа: передача данных осуществляется по защищённому соединению, пароли хранятся в виде необратимых хеш-значений, доступ к данным ограничен.",
        "Сервис предназначен для дееспособных лиц. Оператор не собирает сознательно данные несовершеннолетних без согласия законных представителей.",
      ],
    },
    {
      title: "10. Согласие на обработку персональных данных и его отзыв",
      paragraphs: [
        "Регистрируясь, оформляя заказ или отмечая согласие в форме, пользователь свободно, своей волей и в своём интересе даёт Оператору (реквизиты в разделе 12) конкретное, информированное и сознательное согласие на обработку своих персональных данных на условиях настоящей Политики.",
        "Перечень данных указан в разделе 1, цели обработки - в разделе 2. Согласие распространяется на следующие действия: сбор, запись, систематизацию, накопление, хранение, уточнение (обновление, изменение), извлечение, использование, передачу (предоставление, доступ) лицам, названным в разделах 4 и 5, обезличивание, блокирование, удаление и уничтожение данных. Обработка ведётся с использованием средств автоматизации и без них.",
        "Согласие действует со дня его предоставления до достижения целей обработки, удаления учётной записи или отзыва согласия.",
        "Согласие можно отозвать в любой момент, направив требование на адрес " +
          SELLER.email +
          " с адреса, указанного при регистрации. После отзыва Оператор прекращает обработку и уничтожает данные в срок не более 30 дней, если иное не требуется законом или договором, например для хранения бухгалтерских документов.",
        "Согласие на рекламные рассылки предоставляется отдельно и не является условием оказания услуг.",
      ],
    },
    {
      title: "11. Изменения",
      paragraphs: [
        "Оператор вправе изменять настоящую Политику. Действующая редакция всегда размещена на этой странице с указанием даты.",
        "При существенных изменениях Оператор вправе дополнительно уведомить пользователей по электронной почте.",
      ],
    },
    {
      title: "12. Оператор и контакты",
      paragraphs: [`${SELLER_FULL}.`, `Контакт для обращений по вопросам обработки персональных данных: ${SELLER.email}.`],
    },
  ],
};

const SELLER_FULL_EN = `Individual entrepreneur ${SELLER.name} (OGRNIP ${SELLER.ogrnip}, TIN ${SELLER.inn}, ${SELLER.address})`;

export const OFERTA_EN: LegalDoc = {
  title: "Terms of Service",
  intro: `${SELLER_FULL_EN}, hereinafter the "Contractor", offers any legally capable person, hereinafter the "User", to enter into an agreement for the services of the "xReels" service on the terms set out below. Paying for a subscription or using the service means full acceptance of these terms.`,
  sections: [
    {
      title: "1. Definitions",
      paragraphs: [
        'Service - the "xReels" software available at xreels.one and in the personal account, which processes videos and images uploaded by the User, selects text hooks and assembles short clips from them.',
        "Personal account - a closed section of the website available after registration.",
        "Subscription - paid access to the full capabilities of the Service for one month with automatic renewal.",
        "Demo access - free capabilities of the Service provided after registration without payment.",
        "Offer - this document, published on the website and addressed to an indefinite circle of persons.",
        "Acceptance - full and unconditional acceptance of the terms of the Offer by registering with a mark of agreement to the Offer, paying for the Subscription or starting to use the Service (Articles 435, 437 and 438 of the Civil Code of the Russian Federation).",
        "Consumer - a User who is an individual and uses the Service for personal, family, household and other needs not related to business activity.",
      ],
    },
    {
      title: "2. Subject of the agreement",
      paragraphs: [
        "The Contractor provides the User with access to the Service through the personal account, and the User pays for the Subscription under the terms of this offer.",
        "The service is considered rendered from the moment access to the paid capabilities of the Service is opened.",
        "The Service is a software tool. The Contractor does not provide promotion, marketing or advertising services and does not perform work on the User's order.",
        "The agreement is concluded in writing by acceptance of the Offer (Clause 3 of Article 434 and Clause 3 of Article 438 of the Civil Code of the Russian Federation). Signing separate documents is not required. The agreement is considered concluded from the moment of acceptance.",
      ],
    },
    {
      title: "3. Registration and demo access",
      paragraphs: [
        "To access the Service, the User registers an account by providing an email address and a password. The User is responsible for the accuracy of the provided address and for keeping the password safe.",
        "After registration, the User receives Demo access: the Service processes the uploaded materials and produces a limited number of clips bearing the Service's mark.",
        "Demo access is provided free of charge and without availability guarantees. The Contractor may change its scope.",
        "By registering, the User confirms that they are legally capable and at least 18 years old, or use the Service with the consent of their legal representatives.",
        "The User is responsible for all actions performed in their personal account and must immediately notify the Contractor of any unauthorized access to the account.",
      ],
    },
    {
      title: "4. Price and payment procedure",
      paragraphs: [
        "The price, currency and billing period of a new Subscription are shown before payment. Previously purchased Subscriptions retain their terms.",
        "Payment is made through the payment service. The Contractor does not receive or store the User's bank card data.",
        "The Subscription renews automatically every month by charging the next payment until the User cancels it.",
        "The User may cancel automatic renewal at any time through the payment service or by contacting the Contractor at " +
          SELLER.email +
          ". After cancellation, access remains until the end of the paid period.",
        "The Contractor may change the Subscription price by notifying the User by email at least 10 days in advance. The change does not apply to an already paid period.",
        "Payment is considered made from the moment the payment is received by the payment service. The next payment for each following month is charged automatically in the manner and within the time set by the payment service, using the payment method the User specified at the first payment. If the charge fails, access to the paid capabilities of the Service may be suspended until payment is received.",
        "Additional paid capabilities (for example, publishing clips through each connected social network account) may be provided for a separate fee shown on the payment page and are enabled only at the User's choice.",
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
        "The Service is a video preparation tool. The Contractor does not guarantee that the Service will meet the User's specific subjective expectations, and does not guarantee that the User will achieve any commercial, marketing or other metrics, including the number of views, reach, watch time, followers, inquiries, sales or revenue.",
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
        "Cancelling automatic renewal (section 4) stops future charges and does not by itself entitle the User to a refund for the already paid period. A refund for that period is made at the User's request in the manner described above.",
        "Temporary technical failures, malfunctions, scheduled or unscheduled maintenance, delays, limitations or temporary unavailability of individual tools, features or the Service as a whole, including during updates and development of the platform, do not constitute improper provision of services and do not constitute a breach of the Contractor's obligations. Such circumstances do not by themselves change the refund procedure set out in this section and do not limit the rights of a User who is a Consumer under the law.",
        "If the service is rendered improperly, a User who is a Consumer may demand a proportionate reduction of the price or a refund of the amount paid for the relevant period in accordance with the Law of the Russian Federation No. 2300-1 of February 7, 1992 \"On Protection of Consumer Rights\". The terms of this section do not limit the Consumer's rights established by law.",
      ],
    },
    {
      title: "9. Liability",
      paragraphs: [
        'The Service is provided on an "as is" and "as available" basis, without any express or implied warranties of uninterrupted, error-free or continuous operation.',
        "The Contractor makes reasonable efforts to keep the Service operational. Temporary technical failures, malfunctions, scheduled or unscheduled maintenance, delays, limitations or temporary unavailability of individual tools, features or the Service as a whole may nevertheless occur, including during active updates and development of the platform. The occurrence of such circumstances does not constitute a breach of the Contractor's obligations and is not treated as improper provision of services.",
        "The Contractor does not guarantee that the Service will meet the User's specific subjective expectations or deliver specific commercial, marketing, reach or revenue results.",
        "To the extent permitted by law, the Contractor is not liable for any direct or indirect damages, lost profits, or temporary inability to use individual functions of the Service. The Contractor's liability for losses is limited to the amount paid by the User for the current Subscription period.",
        "The Contractor is not responsible for the blocking of the User's social network accounts or for the consequences of publishing materials.",
        "The Contractor is not responsible for the content of materials uploaded by the User or for the User's infringement of third-party rights. The User settles any third-party claims caused by such materials independently.",
        "The limitation of liability provided for in this section applies to the extent permitted by law and does not deprive a User who is a Consumer of the rights established by consumer protection legislation.",
      ],
    },
    {
      title: "10. Force majeure",
      paragraphs: [
        "The parties are released from liability for full or partial failure to perform their obligations if it is caused by force majeure (Article 401 of the Civil Code of the Russian Federation): natural disasters, hostilities, acts of public authorities, mass failures of communication networks, power supply, payment systems and infrastructure providers, and other extraordinary circumstances that cannot be prevented under the given conditions.",
        "The party for which performance has become impossible notifies the other party within a reasonable time. The time for performing obligations is extended for the duration of such circumstances.",
        "If force majeure lasts more than 30 calendar days, either party may withdraw from the agreement. In this case the Contractor refunds the payment for the period during which the Service was not provided.",
      ],
    },
    {
      title: "11. Personal data",
      paragraphs: [
        "The User's personal data is processed in accordance with the Privacy Policy published on the website at xreels.one/privacy. Consent to the processing of personal data and the procedure for withdrawing it are set out in section 10 of the Policy.",
      ],
    },
    {
      title: "12. Term of the agreement and changes to the offer",
      paragraphs: [
        "The agreement takes effect from the moment of acceptance and remains in force until terminated. The Subscription is valid for the paid period and renews automatically until the User cancels renewal (section 4).",
        "The User may withdraw from the agreement at any time by cancelling Subscription renewal or deleting the account. A refund in this case is made in accordance with section 8.",
        "The Contractor may terminate the agreement unilaterally in case of a material breach of the Offer by the User, in particular section 5, by notifying the User by email. The question of a refund for the unused period in this case is resolved in accordance with the legislation of the Russian Federation.",
        "The Contractor may change the terms of this offer. The new version takes effect from the moment it is published on the website with the date of the revision and does not apply to an already paid period. Continued use of the Service after the new version takes effect means agreement with it; if the User disagrees, they may cancel Subscription renewal.",
      ],
    },
    {
      title: "13. Claims procedure, governing law and dispute resolution",
      paragraphs: [
        "The parties resolve disputes through negotiations. Before going to court, the User sends a written claim to " +
          SELLER.email +
          " stating the account email address and the substance of the demands and attaching supporting documents. The claim is reviewed within 30 calendar days from receipt.",
        "For Users who are not Consumers, compliance with the claims procedure is mandatory. For Users who are Consumers, the pre-trial procedure does not deprive them of the right to go to court.",
        "If no agreement is reached, the dispute is subject to consideration in court at the Contractor's location. A User who is a Consumer may also file a claim at their place of residence or stay, or at the place where the agreement was concluded or performed (Clause 2 of Article 17 of the Law of the Russian Federation \"On Protection of Consumer Rights\").",
        "The legislation of the Russian Federation applies to the relations of the parties.",
      ],
    },
    {
      title: "14. Contractor details and contacts",
      paragraphs: [`${SELLER_FULL_EN}.`, `Email for inquiries, claims and refund requests: ${SELLER.email}.`, "Website: xreels.one."],
    },
  ],
};

export const PRIVACY_EN: LegalDoc = {
  title: "Privacy Policy",
  intro: `This Policy describes what personal data ${SELLER_FULL_EN} (hereinafter the "Operator") collects when the xreels.one website and the "xReels" service are used, what it is used for and what rights the user has.`,
  sections: [
    {
      title: "1. What data we collect",
      paragraphs: [
        "When placing an order: the name and email address provided in the form.",
        "When registering in the personal account: email address and password in encrypted form.",
        "When using the service: the information the user enters themselves (blog topic, product and audience description, code word), as well as the videos and images they upload.",
        "When using the OKI assistant: the user's messages in chat and voice mode, as well as information about the user (niche, style, goals, preferences) that the assistant remembers from the conversation. The user can view and delete it in the \"My account\" section.",
        "When connecting social network accounts: the account name and technical access data needed to publish clips on the user's behalf.",
        "When contacting the Operator: the email address and the content of the inquiry.",
        "Technical data: IP address, browser and device information, cookie data, records of requests to the service.",
        "Payment information: the fact, amount and date of payment, subscription status. Bank card data is not transferred to or stored by the Operator - it is processed by the payment service.",
      ],
    },
    {
      title: "2. Why we use it",
      paragraphs: [
        "To perform the agreement: creating an account, providing access, processing uploaded materials and preparing clips.",
        "To accept payments and track the subscription.",
        "To communicate with the user about the operation of the service, including service emails about the subscription status and email address confirmation.",
        "For the operation of the OKI assistant: taking remembered information into account so that answers match the user's niche and goals.",
        "To ensure security and to detect failures and abuse.",
        "To comply with legal requirements: accounting and tax records, responses to requests from authorized bodies.",
        "To improve the service based on anonymized statistics.",
        "Promotional mailings are sent only with separate consent and stop upon first request.",
      ],
    },
    {
      title: "3. Legal basis for processing",
      paragraphs: [
        "Processing is carried out in accordance with Federal Law No. 152-FZ of July 27, 2006 \"On Personal Data\" on the following grounds: the user's consent expressed when registering, filling out a form or paying (Clause 1, Part 1, Article 6); performance of an agreement to which the user is a party (Clause 5, Part 1, Article 6); performance of obligations imposed on the Operator by law, including keeping accounting records (Clause 2, Part 1, Article 6).",
        "The Operator processes only the data necessary for the stated purposes and does not process data that is excessive in relation to them. Processing is carried out both with and without the use of automation tools.",
      ],
    },
    {
      title: "4. Who the data is transferred to",
      paragraphs: [
        "The payment service - to accept payments and refunds.",
        "Hosting and cloud infrastructure providers on whose capacities the website and personal account operate.",
        "Text processing and artificial intelligence service providers used to generate text hooks and assistant replies. The blog topic and product description, the user's messages and the information needed to reply are transferred.",
        "Social networks - only when the automatic publishing feature is used and only the data necessary to post the clip.",
        "Government authorities - in cases and to the extent provided by law.",
        "Data is not sold and is not transferred to third parties for their own advertising purposes.",
        "The Operator may entrust data processing to a third party under an agreement (Part 3, Article 6 of Federal Law No. 152-FZ). Such persons are obliged to keep the data confidential and to apply data protection measures.",
      ],
    },
    {
      title: "5. Cross-border transfer",
      paragraphs: [
        "Part of the infrastructure powering the website and personal account is located outside the Russian Federation, so personal data may be processed on the territory of foreign states. By accepting this Policy, the User consents to such processing.",
        "Cross-border transfer is carried out in accordance with Article 12 of Federal Law No. 152-FZ and only to the extent necessary to provide the services.",
      ],
    },
    {
      title: "6. Retention periods",
      paragraphs: [
        "Account data is stored while the account exists and is deleted within 30 days after its deletion.",
        "Videos and images uploaded by the user are stored for the period necessary to prepare the clips and are deleted after processing is completed or upon the user's request.",
        "Payment information is stored for the period established by law for accounting documents.",
        "Information remembered by the OKI assistant is stored until the user deletes it in the \"My account\" section or until the account is deleted.",
        "Once the purposes of processing are achieved or consent is withdrawn, data is destroyed or anonymized within no more than 30 days, unless longer storage is required by law or by the agreement.",
      ],
    },
    {
      title: "7. User rights",
      paragraphs: [
        "The user may: obtain confirmation that their data is being processed and information about the processing; access their data; demand that it be corrected, blocked or destroyed if it is incomplete, outdated, inaccurate, unlawfully obtained or not necessary for the stated purpose; withdraw consent to processing; object to decisions based solely on automated processing; and appeal the Operator's actions to the authorized body for the protection of personal data subjects' rights (Roskomnadzor) or in court.",
        "To do this, it is enough to write to " +
          SELLER.email +
          " from the address provided during registration. The Operator responds to a request for information about processing and access to data within 10 business days (this period may be extended by no more than 5 business days with a reasoned notice). A demand to correct, block or destroy data is fulfilled within 7 business days after the grounds are confirmed.",
        "Withdrawing consent leads to the termination of services, since access cannot be provided without data processing.",
      ],
    },
    {
      title: "8. Cookies",
      paragraphs: [
        "The website uses cookies and similar technologies for authorization, saving selected settings (interface language, sidebar state) and collecting anonymized visit statistics.",
        "Technical cookies are necessary for the website and the personal account to work. Analytics cookies are used only in anonymized form and do not allow the user to be identified.",
        "By continuing to use the website, the user agrees to the use of cookies. They can disable cookies in their browser settings, but in this case signing in to the personal account may become impossible.",
      ],
    },
    {
      title: "9. Data protection",
      paragraphs: [
        "The Operator takes legal, organizational and technical measures to protect data from unauthorized access: data is transmitted over a secure connection, passwords are stored as irreversible hash values, and access to data is restricted.",
        "The service is intended for legally capable persons. The Operator does not knowingly collect data of minors without the consent of their legal representatives.",
      ],
    },
    {
      title: "10. Consent to personal data processing and its withdrawal",
      paragraphs: [
        "By registering, placing an order or ticking the consent box in a form, the user freely, of their own will and in their own interest gives the Operator (details in section 12) specific, informed and conscious consent to the processing of their personal data on the terms of this Policy.",
        "The list of data is given in section 1, the purposes of processing in section 2. The consent covers the following actions: collection, recording, systematization, accumulation, storage, clarification (updating, changing), retrieval, use, transfer (provision, access) to the persons named in sections 4 and 5, anonymization, blocking, deletion and destruction of data. Processing is carried out both with and without automation tools.",
        "The consent is valid from the day it is given until the purposes of processing are achieved, the account is deleted or the consent is withdrawn.",
        "Consent may be withdrawn at any time by sending a request to " +
          SELLER.email +
          " from the address provided during registration. After withdrawal the Operator stops processing and destroys the data within no more than 30 days, unless otherwise required by law or by an agreement, for example to store accounting documents.",
        "Consent to promotional mailings is given separately and is not a condition for providing services.",
      ],
    },
    {
      title: "11. Changes",
      paragraphs: [
        "The Operator may change this Policy. The current version is always published on this page with the date indicated.",
        "In case of material changes, the Operator may additionally notify users by email.",
      ],
    },
    {
      title: "12. Operator and contacts",
      paragraphs: [`${SELLER_FULL_EN}.`, `Contact for inquiries about personal data processing: ${SELLER.email}.`],
    },
  ],
};
