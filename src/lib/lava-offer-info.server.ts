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

const LAVA_PRODUCTS = new URL("https://gate.lava.top/api/v2/products");
const MAX_PRODUCT_PAGES = 20;

function productPageUrl(raw: string): URL {
  const page = new URL(raw, LAVA_PRODUCTS);
  if (page.origin !== LAVA_PRODUCTS.origin || page.pathname !== LAVA_PRODUCTS.pathname ||
      page.username || page.password || page.hash) {
    throw new Error("Untrusted LavaTop product page");
  }
  page.searchParams.set("showAllSubscriptionPeriods", "true");
  return page;
}

export async function loadLavaOffers(apiKey: string, id: string, fetcher: typeof fetch = fetch): Promise<LavaOfferInfo[]> {
  const found: LavaOfferInfo[] = [];
  const visited = new Set<string>();
  let url: URL | null = productPageUrl(LAVA_PRODUCTS.href);
  for (let page = 0; url && page < MAX_PRODUCT_PAGES; page += 1) {
    if (visited.has(url.href)) throw new Error("Repeated LavaTop product page");
    visited.add(url.href);
    const res: Response = await fetcher(url.href, {
      headers: { "X-Api-Key": apiKey, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`lava products ${res.status}`);
    const body = (await res.json()) as { items?: unknown; nextPage?: unknown } | null;
    if (!body || !Array.isArray(body.items) ||
        (body.nextPage != null && typeof body.nextPage !== "string")) {
      throw new Error("Invalid LavaTop product page");
    }
    found.push(...findOffers(body.items, id));
    url = body.nextPage ? productPageUrl(body.nextPage) : null;
  }
  if (url) throw new Error("Incomplete LavaTop product list");
  return found;
}
