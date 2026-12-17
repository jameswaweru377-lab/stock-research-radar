/**
 * Reject upstream redirects without forwarding credentials.
 * Cloudflare Workers with compatibility dates before 2026-12-22 can reject
 * the "error" redirect mode before making a request. Manual mode plus an explicit
 * redirect-status check preserves the same fail-closed behavior.
 */
export async function fetchWithoutRedirect(input: RequestInfo | URL, init: RequestInit = {}, fetcher: typeof fetch = fetch): Promise<Response> {
  const response = await fetcher(input, { ...init, redirect: "manual" });
  if ([301, 302, 303, 307, 308].includes(response.status) || response.type === "opaqueredirect") {
    await response.body?.cancel().catch(() => undefined);
    throw new TypeError("Upstream redirects are not accepted.");
  }
  return response;
}
