/**
 * Цены оффера lava.top (только чтение): для проверки, что оффер подписки создан
 * с нужными суммами и валютами. Отдаём только офферы из списка разрешённых,
 * ключ API в ответ не попадает.
 */
export type LavaOfferPrice = { amount: number | null; currency: string | null; periodicity: string | null };
export type LavaOfferInfo = {
  productId: string;
  productTitle: string | null;
  productType: string | null;
  offerId: string;
  offerName: string | null;
  recurrent: string | null;
  prices: LavaOfferPrice[];
};

type ProductItem = {
  id?: string;
  title?: string | null;
  type?: string | null;
  offers?: { id?: string; name?: string | null; recurrent?: string | null; prices?: LavaOfferPrice[] }[] | null;
};

/** Ищет оффер по id оффера или id продукта (тогда отдаёт все офферы продукта). */
export function findOffers(items: unknown[], id: string): LavaOfferInfo[] {
  const out: LavaOfferInfo[] = [];
  for (const raw of items) {
    const data = (raw as { data?: ProductItem })?.data ?? (raw as ProductItem);
    if (!data?.id) continue;
    const productMatch = data.id === id;
    for (const offer of data.offers ?? []) {
      if (!offer?.id || (!productMatch && offer.id !== id)) continue;
      out.push({
        productId: data.id,
        productTitle: data.title ?? null,
        productType: data.type ?? null,
        offerId: offer.id,
        offerName: offer.name ?? null,
        recurrent: offer.recurrent ?? null,
        prices: (offer.prices ?? []).map((p) => ({
          amount: typeof p.amount === "number" ? p.amount : null,
          currency: p.currency ?? null,
          periodicity: p.periodicity ?? null,
        })),
      });
    }
  }
  return out;
}

export async function loadLavaOffers(apiKey: string, id: string, fetcher: typeof fetch = fetch): Promise<LavaOfferInfo[]> {
  const found: LavaOfferInfo[] = [];
  let url: string | null = "https://gate.lava.top/api/v2/products?showAllSubscriptionPeriods=true";
  for (let page = 0; url && page < 20; page += 1) {
    const res: Response = await fetcher(url, {
      headers: { "X-Api-Key": apiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`lava products ${res.status}`);
    const body = (await res.json()) as { items?: unknown[]; nextPage?: string | null };
    found.push(...findOffers(body.items ?? [], id));
    url = body.nextPage && body.nextPage.startsWith("https://gate.lava.top/") ? body.nextPage : null;
  }
  return found;
}
