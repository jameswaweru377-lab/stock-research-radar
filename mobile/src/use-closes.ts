import {useEffect, useState} from "react";
import {api} from "./account";

// About three months of closes per stock, kept for the hour, two requests at a time, as on the website.
const saved = new Map<string, number[]>(), waiting: (() => Promise<void>)[] = [];
let working = 0;
async function work() {
  if (working >= 2) return;
  working++;
  for (let job = waiting.shift(); job; job = waiting.shift()) await job();
  working--;
}
export function useCloses(symbol: string): number[] | undefined {
  const key = symbol + new Date().toISOString().slice(0, 13), [, redraw] = useState(0);
  useEffect(() => {
    if (saved.has(key)) return;
    let gone = false;
    const job = async () => {
      if (!gone && !saved.has(key)) {
        try {saved.set(key, (await api.history(symbol, "daily", 64)).map(bar => bar.close));} catch {return;}
      }
      if (!gone) redraw(n => n + 1);
    };
    waiting.push(job);
    void work();
    return () => {gone = true;};
  }, [key, symbol]);
  return saved.get(key);
}
