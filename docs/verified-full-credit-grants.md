# Full 4 990 ₽: closed credit accounting candidate

This migration is an inactive foundation, not a checkout or spendable wallet. No current route, read path or debit path references it. Settings start closed; only the database owner can change them. Do not apply this migration in production simply to advertise Full.

Before calling the service-only RPC, a future server adapter must:
- Bind the provider root UUID to the authenticated account and the exact Full offer selected during server-side issuance, before disclosing a payment URL. An ambiguous/shared product is not enough to distinguish offers. Never infer the offer from price, title, user-provided data or a browser return.
- Authenticate the webhook, independently fetch its invoice from the provider, prove successful capture and a monthly first/renewal contract, reconcile exact amount 4 990 RUB, root, invoice type and user ownership, and establish start/end of the same confirmed provider period. Do not derive the next grant from wall-clock time or a guessed period.
- Pass the invoice, root, offer, verified paid window, and integer kopeks to the RPC. Retry a renewal delivered before its first transaction. On an identity conflict or overlap, hold and investigate instead of mapping the invoice to legacy.
- Define cancellations, expiry, refunds, chargebacks and support handling before turning on anything. A receipt grant remains an immutable audit record; no consumption or entitlement comes from its presence alone.

A successful grant is exactly 2 500 credits, once per verified paid invoice and at most once for a user's overlapping period (even across roots). No rollover or mutation of a historical grant. A later verified monthly period can have a separate grant; it does not become spendable while a prior/new paid period is inactive. Real PostgreSQL concurrency and provider lifecycle still require integration verification.

Do not add this grant to `user_credits` or feed it through `profiles.subscription_status`: legacy `credits.server.ts` lazily rolls/overwrites one bucket based on generic subscription status, while legacy debit does not enforce verified Full window expiry. A separate plan-aware spend path or a carefully migrated wallet must maintain customer separation, preserve existing billing contracts, and prevent double granting, overdraw and use after expiry. This migration does not change the existing wallet, allowances, tier gates, event handlers, or checkout.
