import * as SecureStore from "expo-secure-store";
import {createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode} from "react";
import {createApi} from "./api";
import {config} from "./config";
import {parseRecent, withRecent} from "./recent";
import {forgetGoogle, googleIdToken} from "./google";
import {createSession, SignedOut} from "./session";

const name = "radar-refresh-token";
const session = createSession({
  store: {get: () => SecureStore.getItemAsync(name), set: value => SecureStore.setItemAsync(name, value), clear: () => SecureStore.deleteItemAsync(name)},
  fetch: (url, init) => fetch(url, init), now: Date.now, url: config.supabaseUrl, key: config.supabaseKey,
});
export const api = createApi(session, (url, init) => fetch(url, init));

/** Counts watchlist changes made on stock pages, so the Watchlist knows to reload. */
export const starred = {count: 0};

const recentName = "radar-recent";
/** The stocks opened last on this phone, newest first. Forgotten on sign-out. */
export const recent = {
  read: async () => parseRecent(await SecureStore.getItemAsync(recentName).catch(() => null)),
  add: async (symbol: string) => {await SecureStore.setItemAsync(recentName, JSON.stringify(withRecent(await recent.read(), symbol))).catch(() => {});},
};

type Account = {status: "loading" | "in" | "out"; signIn(): Promise<string>; signOut(): Promise<void>; explain(error: unknown): string};
const AccountContext = createContext<Account | null>(null);

export function AccountProvider({children}: {children: ReactNode}) {
  const [status, setStatus] = useState<Account["status"]>("loading");
  useEffect(() => {session.hasSession().then(yes => setStatus(yes ? "in" : "out"), () => setStatus("out"));}, []);
  const signOut = useCallback(async () => {
    setStatus("out");
    await Promise.all([session.signOut(), forgetGoogle(), SecureStore.deleteItemAsync(recentName).catch(() => {})]);
  }, []);
  const account = useMemo<Account>(() => ({
    status, signOut,
    /** Returns what to tell the owner, or nothing when it worked or was cancelled. */
    async signIn() {
      try {
        const token = await googleIdToken();
        if (!token) return "";
        await session.signIn(token);
        // Supabase may accept another Google account. Only Radar knows who the owner is.
        await api.watchlist().catch(error => {if (error instanceof SignedOut) throw error;});
        setStatus("in");
        return "";
      } catch (error) {
        if (!(error instanceof SignedOut)) return error instanceof Error ? error.message : "Sign-in failed. Try again.";
        await signOut();
        return "This Google account is not authorised for Radar.";
      }
    },
    /** Turns an error into words. A refused session goes back to sign-in. */
    explain(error) {
      if (error instanceof SignedOut) void signOut();
      return error instanceof Error ? error.message : "Something went wrong. Try again.";
    },
  }), [status, signOut]);
  return <AccountContext value={account}>{children}</AccountContext>;
}
export function useAccount() {
  const account = use(AccountContext);
  if (!account) throw new Error("useAccount needs AccountProvider.");
  return account;
}
