import {useRouter} from "expo-router";
import {useCallback} from "react";

export function useOpen() {
  const router = useRouter();
  return useCallback((symbol: string) => router.push({pathname: "/stocks/[symbol]", params: {symbol}}), [router]);
}
