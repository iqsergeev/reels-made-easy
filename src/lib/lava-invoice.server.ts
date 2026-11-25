import { lavaInvoiceFailure, lavaReason, type LavaInvoiceFailure } from "./lava-invoice-error";

/**
 * Создание счёта lava.top (POST /api/v3/invoice) с запасными вариантами запроса.
 * На 5xx lava.top отвечает «Something went wrong» (K0000) без подробностей, поэтому при
 * отказе 5xx повторяем запрос, постепенно убирая необязательные поля: сначала имя и язык,
 * потом провайдера и метод оплаты. 4xx не повторяем - это осмысленный отказ.
 */
export type LavaInvoiceBody = {
  email: string;
  offerId: string;
  currency: string;
  periodicity?: string;
  paymentProvider?: string;
  paymentMethod?: string;
  buyerLanguage?: string;
  fullName?: string;
  successful_return_url?: string;
  failure_return_url?: string;
  cancel_return_url?: string;
};

export type LavaInvoiceResult =
  | { ok: true; paymentUrl: string; id: string | null; attempt: number }
  | ({ ok: false } & LavaInvoiceFailure);

export function lavaInvoiceAttempts(body: LavaInvoiceBody): LavaInvoiceBody[] {
  const { fullName: _n, buyerLanguage: _l, ...noName } = body;
  const { paymentProvider: _p, paymentMethod: _m, ...bare } = noName;
  const out = [body, noName, bare];
  return out.filter((b, i) => out.findIndex((x) => JSON.stringify(x) === JSON.stringify(b)) === i);
}

export async function createLavaInvoiceRequest(
  apiKey: string,
  body: LavaInvoiceBody,
  fetcher: typeof fetch = fetch,
  log: (message: string) => void = console.error,
): Promise<LavaInvoiceResult> {
  const attempts = lavaInvoiceAttempts(body);
  const reasons: string[] = [];
  let last: LavaInvoiceFailure = lavaInvoiceFailure("network", null);
  for (let i = 0; i < attempts.length; i++) {
    const res = await fetcher("https://gate.lava.top/api/v3/invoice", {
      method: "POST",
      headers: { "X-Api-Key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(attempts[i]),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    if (!res) {
      last = lavaInvoiceFailure("network", null);
      reasons.push(last.reason);
      continue;
    }
    const raw = await res.text().catch(() => "");
    let parsed: { paymentUrl?: string | null; id?: string } | null = null;
    try {
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    if (res.ok && parsed?.paymentUrl) {
      if (i > 0) log(`lava.top invoice ok on fallback ${i + 1}: ${reasons.join(" / ")}`);
      return { ok: true, paymentUrl: parsed.paymentUrl, id: parsed.id ?? null, attempt: i + 1 };
    }
    last = lavaInvoiceFailure(res.status, parsed ?? raw.slice(0, 300));
    reasons.push(lavaReason(res.status, parsed ?? raw.slice(0, 300)));
    if (res.status < 500) break;
  }
  const reason = reasons.join(" / ").slice(0, 600);
  log(`lava.top invoice error ${reason}`);
  return { ok: false, error: last.error, reason };
}
