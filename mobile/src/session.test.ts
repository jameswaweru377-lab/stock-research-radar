import {beforeEach, expect, it, vi} from "vitest";
import {createSession, Offline, SignedOut} from "./session";

const url = "https://project.supabase.co", key = "sb_publishable_test";
let saved: string | null, clock: number;
const store = {get: vi.fn(async () => saved), set: vi.fn(async (value: string) => {saved = value;}), clear: vi.fn(async () => {saved = null;})};
const fetcher = vi.fn<typeof fetch>();
const tokens = (n: number, expires_in = 3600) => Response.json({access_token: `access.${n}.x`, refresh_token: `refresh-token-${n}`, expires_in});
const make = () => createSession({store, fetch: fetcher, now: () => clock, url, key});
const sent = (n = 0) => {
  const [address, init] = fetcher.mock.calls[n]!;
  return {address: String(address), headers: new Headers(init!.headers), body: init!.body ? JSON.parse(String(init!.body)) : null};
};
beforeEach(() => {vi.clearAllMocks(); fetcher.mockReset(); saved = "refresh-token-0"; clock = 1_000_000;});

it("exchanges a Google token and saves only the refresh token", async () => {
  saved = null;
  fetcher.mockResolvedValueOnce(tokens(1));
  const session = make();
  await session.signIn("google-id-token");
  expect(sent().address).toBe(url + "/auth/v1/token?grant_type=id_token");
  expect(sent().headers.get("apikey")).toBe(key);
  expect(sent().body).toEqual({provider: "google", id_token: "google-id-token"});
  expect(store.set.mock.calls).toEqual([["refresh-token-1"]]);
  expect(await session.accessToken()).toBe("access.1.x");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("reuses a token until a minute before it expires", async () => {
  fetcher.mockResolvedValueOnce(tokens(1)).mockResolvedValueOnce(tokens(2));
  const session = make();
  expect(await session.accessToken()).toBe("access.1.x");
  expect(sent().address).toBe(url + "/auth/v1/token?grant_type=refresh_token");
  expect(sent().body).toEqual({refresh_token: "refresh-token-0"});
  clock += 3_539_000;
  expect(await session.accessToken()).toBe("access.1.x");
  clock += 2_000;
  expect(await session.accessToken()).toBe("access.2.x");
  expect(sent(1).body).toEqual({refresh_token: "refresh-token-1"});
});
it("refreshes once for requests made at the same time", async () => {
  fetcher.mockResolvedValue(tokens(1));
  const session = make();
  expect(await Promise.all(Array.from({length: 5}, () => session.accessToken()))).toEqual(Array(5).fill("access.1.x"));
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("refreshes once when several requests report the same refused token", async () => {
  fetcher.mockResolvedValueOnce(tokens(1)).mockResolvedValueOnce(tokens(2));
  const session = make(), old = await session.accessToken();
  expect(await session.accessToken(old)).toBe("access.2.x");
  expect(await session.accessToken(old)).toBe("access.2.x");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("saves the new refresh token before handing out the access token", async () => {
  fetcher.mockResolvedValueOnce(tokens(1));
  let finish = () => {}, done = false;
  store.set.mockImplementationOnce(() => new Promise(resolve => {finish = () => resolve(undefined);}));
  const waiting = make().accessToken().then(() => {done = true;});
  await vi.waitFor(() => expect(store.set).toHaveBeenCalled());
  expect(done).toBe(false);
  finish();
  await waiting;
  expect(done).toBe(true);
});
it.each([["no network", () => Promise.reject(new TypeError("Network request failed"))], ["429", async () => new Response(null, {status: 429})], ["503", async () => new Response(null, {status: 503})], ["a broken reply", async () => new Response("<html>")]])("keeps the saved session on %s", async (_name, reply) => {
  fetcher.mockImplementationOnce(reply);
  const session = make();
  await expect(session.accessToken()).rejects.toBeInstanceOf(Offline);
  expect(saved).toBe("refresh-token-0");
  fetcher.mockResolvedValueOnce(tokens(1));
  expect(await session.accessToken()).toBe("access.1.x");
});
it.each([400, 401, 403])("signs out when the session is refused with %s", async status => {
  fetcher.mockResolvedValueOnce(new Response("{}", {status}));
  await expect(make().accessToken()).rejects.toBeInstanceOf(SignedOut);
  expect(saved).toBeNull();
});
it("needs sign-in when nothing is saved", async () => {
  saved = null;
  const session = make();
  expect(await session.hasSession()).toBe(false);
  await expect(session.accessToken()).rejects.toBeInstanceOf(SignedOut);
  expect(fetcher).not.toHaveBeenCalled();
});
it("signs out this phone only, even without a connection", async () => {
  fetcher.mockResolvedValueOnce(tokens(1));
  const session = make();
  await session.accessToken();
  fetcher.mockRejectedValueOnce(new TypeError("Network request failed"));
  await session.signOut();
  expect(sent(1).address).toBe(url + "/auth/v1/logout?scope=local");
  expect(sent(1).headers.get("authorization")).toBe("Bearer access.1.x");
  expect(saved).toBeNull();
  await expect(session.accessToken()).rejects.toBeInstanceOf(SignedOut);
});
it("does not bring a session back when a refresh finishes after sign-out", async () => {
  let reply = (_: Response) => {};
  fetcher.mockImplementationOnce(() => new Promise(resolve => {reply = resolve;}));
  const session = make(), waiting = expect(session.accessToken()).rejects.toBeInstanceOf(SignedOut);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalled());
  const out = session.signOut();
  reply(tokens(1));
  await Promise.all([waiting, out]);
  expect(saved).toBeNull();
});
it("treats a Google account Supabase turns away as refused, not offline", async () => {
  saved = null;
  fetcher.mockResolvedValueOnce(Response.json({error_code: "signup_disabled"}, {status: 422}));
  await expect(make().signIn("other-account")).rejects.toBeInstanceOf(SignedOut);
});
it.each([
  [400, {error_code: "validation_failed", msg: "Unacceptable audience in id_token"}, "Unacceptable audience in id_token"],
  [401, {message: "Invalid API key"}, "Invalid API key"],
  [400, {error: "invalid request", error_description: "Nonces mismatch"}, "Nonces mismatch"],
  [404, {}, "404"],
])("names a sign-in setup problem instead of blaming the account (%i)", async (status, body, words) => {
  saved = null;
  fetcher.mockResolvedValueOnce(Response.json(body, {status}));
  const error = await make().signIn("google-id-token").catch((reason: unknown) => reason);
  expect(error).not.toBeInstanceOf(SignedOut);
  expect(String(error)).toContain(words);
});
