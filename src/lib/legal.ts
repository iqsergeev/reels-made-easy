/** Реквизиты продавца. Показываются в подвале лендинга и рядом с оплатой,
 *  чтобы покупатель видел, с кем заключает договор. */
export const SELLER = {
  name: "Сергеев Александр Сергеевич",
  ogrnip: "318502900019482",
  inn: "502908788792",
  address: "Московская область, г. Мытищи",
  email: "sergeevmlm@gmail.com",
} as const;

/** Одной строкой, через разделители. */
export const SELLER_LINE = [
  `ИП ${SELLER.name}`,
  `ОГРНИП ${SELLER.ogrnip}`,
  `ИНН ${SELLER.inn}`,
  SELLER.address,
].join(" · ");
