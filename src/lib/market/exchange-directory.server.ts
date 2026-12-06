import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../fetch-without-redirect";
import {parseExchangeDirectory} from "./exchange-directory";
export {parseExchangeDirectory} from "./exchange-directory";

const directory = "https://www.nasdaqtrader.com/dynamic/SymDir/";
const maxBytes = 2_000_000;
async function fetchDirectoryFile(file: string) {
  const res = await fetchWithoutRedirect(directory + file, { cache: "no-store", signal: AbortSignal.timeout(6_000) });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    throw new Error("Nasdaq Trader listing file unavailable.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return text + decoder.decode();
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error("Nasdaq Trader listing file exceeded its size limit.");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

export const getExchangeDirectory = unstable_cache(async () => {
  const [nasdaq, other] = await Promise.all([fetchDirectoryFile("nasdaqlisted.txt"), fetchDirectoryFile("otherlisted.txt")]);
  return parseExchangeDirectory(nasdaq, other);
}, ["nasdaq-trader-exchange-directory-v2"], { revalidate: 21_600 });
