/** Where the refresh token is kept. The access token never leaves memory. */
export type Store = {get(): Promise<string | null>; set(value: string): Promise<void>; clear(): Promise<void>};
/** The owner must sign in again. */
export class SignedOut extends Error {constructor() {super("Sign in to continue."); this.name = "SignedOut";}}
/** Temporary: the saved session stays. */
export class Offline extends Error {constructor() {super("No connection. Try again."); this.name = "Offline";}}

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;

/** Fetches and reads the reply within 15 seconds. */
export async function fetchText(fetcher: typeof fetch, url: string, init: RequestInit) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetcher(url, {...init, credentials: "omit", signal: controller.signal});
    return {status: response.status, ok: response.ok, body: await response.text()};
  } catch {throw new Offline();} finally {clearTimeout(timer);}
}

export function createSession({store, fetch: fetcher, now, url, key}: {store: Store; fetch: typeof fetch; now: () => number; url: string; key: string}) {
  let access: {token: string; until: number} | null = null, refreshing: Promise<string> | null = null, visit = 0;
  const post = (path: string, body?: object, token?: string) => fetchText(fetcher, url + "/auth/v1/" + path, {
    method: "POST", headers: {apikey: key, "Content-Type": "application/json", ...(token ? {Authorization: "Bearer " + token} : {})}, ...(body ? {body: JSON.stringify(body)} : {}),
  });
  async function exchange(grant: string, body: object) {
    const started = visit, reply = await post("token?grant_type=" + grant, body);
    if (started !== visit) throw new SignedOut();
    let data: Record<string, unknown> | null = null;
    try {data = JSON.parse(reply.body);} catch {}
    // At sign-in, only these codes are about the account. Anything else is a setup problem the owner needs to see.
    if (grant === "id_token" && reply.status >= 400 && reply.status < 500 && ![408, 429].includes(reply.status) && !["signup_disabled", "user_banned"].includes(String(data?.error_code))) {
      const reason = [data?.msg, data?.message, data?.error_description, data?.error_code].find(text) ?? "error " + reply.status;
      throw new Error("Sign-in is not set up correctly: " + reason.slice(0, 200));
    }
    if ([400, 401, 403].includes(reply.status) || (grant === "id_token" && reply.status === 422)) {
      access = null;
      await store.clear();
      throw new SignedOut();
    }
    if (!reply.ok || !text(data?.access_token) || !text(data.refresh_token) || typeof data.expires_in !== "number") throw new Offline();
    await store.set(data.refresh_token);
    // Signed out while saving: do not leave a session behind.
    if (started !== visit) {await store.clear(); throw new SignedOut();}
    access = {token: data.access_token, until: now() + data.expires_in * 1000 - 60_000};
    return access.token;
  }
  async function refresh() {
    const saved = await store.get();
    if (!saved) throw new SignedOut();
    return exchange("refresh_token", {refresh_token: saved});
  }
  return {
    async signIn(googleIdToken: string) {await exchange("id_token", {provider: "google", id_token: googleIdToken});},
    /** Pass the token a request was refused with to replace it; one refresh serves every caller. */
    async accessToken(refused?: string): Promise<string> {
      if (access && access.token !== refused && now() < access.until) return access.token;
      return refreshing ??= refresh().finally(() => {refreshing = null;});
    },
    async signOut() {
      const token = access?.token;
      visit++;
      access = null;
      await store.clear();
      if (token) await post("logout?scope=local", undefined, token).catch(() => undefined);
    },
    async hasSession() {return Boolean(access || await store.get());},
  };
}
export type Session = ReturnType<typeof createSession>;
