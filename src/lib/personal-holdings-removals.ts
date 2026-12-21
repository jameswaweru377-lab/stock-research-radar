import type {Holding,Snapshot} from "./personal-holdings";

export function holdingRemovalKey({account,label}:Pick<Holding,"account"|"label">) {
  return JSON.stringify([account,label]);
}

export function removedHoldingKeys(latest:Snapshot|undefined,raw:string|null|symbol):Set<string> {
  if (raw===null) return new Set();
  try {
    if (typeof raw!=="string") throw new Error();
    const saved=JSON.parse(raw) as {day?:unknown;keys?:unknown}|null;
    if (!saved || typeof saved.day!=="string" || !Array.isArray(saved.keys) || !saved.keys.every(key=>typeof key==="string")) throw new Error();
    if (saved.day!==latest?.day) return new Set();
    const valid=new Set(latest.rows.map(holdingRemovalKey));
    return new Set(saved.keys.filter(key=>valid.has(key)));
  } catch {
    throw new Error("The saved removal list is unreadable. No holdings were changed.");
  }
}

export function markHoldingRemoved(latest:Snapshot|undefined,day:string,key:string,raw:string|null):string {
  if (!latest || latest.day!==day) throw new Error("The latest snapshot changed. Select the holding again.");
  const removed=removedHoldingKeys(latest,raw);
  if (removed.has(key) || latest.rows.filter(row=>holdingRemovalKey(row)===key).length!==1) {
    throw new Error("That holding is not in your current holdings. Select it again.");
  }
  return JSON.stringify({day,keys:[...removed,key]});
}
