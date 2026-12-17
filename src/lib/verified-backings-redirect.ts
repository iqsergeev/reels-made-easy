/** Only the verified LavaTop registrable domain and its proper subdomains are accepted. */
export function isLavaCheckoutHost(host: string): boolean {
  return /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)*lava\.top$/.test(host);
}

/**
 * The server checks the exact configured LavaTop payment host before binding/returning
 * the verified link. Add a browser boundary too; no fallback or browser-return trust.
 */
export function navigateToVerifiedLavaCheckout(
  paymentUrl: string,
  navigate: (href: string) => void = (href) => window.location.assign(href),
): boolean {
  try {
    const url = new URL(paymentUrl);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        !isLavaCheckoutHost(url.hostname)) return false;
    navigate(url.href);
    return true;
  } catch {
    return false;
  }
}
