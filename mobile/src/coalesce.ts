/** Runs one load at a time. Asking during a load runs it once more afterwards, so a change made meanwhile is not missed. */
export function coalesce(load: () => Promise<boolean>): () => Promise<boolean> {
  let running: Promise<boolean> | null = null, again = false;
  const all = async () => {
    try {
      let worked: boolean;
      do {again = false; worked = await load();} while (again);
      return worked;
    } finally {running = null;}
  };
  return () => {
    if (running) again = true;
    return running ??= all();
  };
}
