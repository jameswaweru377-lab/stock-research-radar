"use client";
import {useEffect} from "react";
import type {Dispatch,SetStateAction} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";

export type Replay={bars:ChartBar[];position:number;playing:boolean};

/** The parent owns replay state and the timer only advances while playback is active. */
export function useChartReplayTimer(replay:Replay|null,setReplay:Dispatch<SetStateAction<Replay|null>>){
 useEffect(()=>{
  if(!replay?.playing)return;
  const timer=window.setInterval(()=>setReplay(old=>old?{...old,position:Math.min(old.bars.length,old.position+1),playing:old.position+1<old.bars.length}:old),700);
  return()=>window.clearInterval(timer);
 },[replay?.playing,setReplay]);
}

export function ChartReplayControls({replay,setReplay,reset,endReplay,time}:{replay:Replay;setReplay:Dispatch<SetStateAction<Replay|null>>;reset:()=>void;endReplay:()=>void;time:Intl.DateTimeFormat}){
 return <div className="radar-replay" role="group" aria-label="Historical replay"><strong>HISTORICAL REPLAY</strong><button onClick={()=>setReplay(old=>old?{...old,playing:!old.playing&&old.position<old.bars.length}:old)} disabled={replay.position>=replay.bars.length}>{replay.playing?"Pause":"Play"}</button><button onClick={()=>setReplay(old=>old?{...old,position:Math.min(old.bars.length,old.position+1),playing:false}:old)} disabled={replay.position>=replay.bars.length}>Step</button><label>Bar <input type="range" min={1} max={replay.bars.length} value={replay.position} onChange={e=>{setReplay(old=>old?{...old,position:Number(e.target.value),playing:false}:old);reset();}}/></label><span>{replay.position}/{replay.bars.length} · {time.format(new Date(replay.bars[replay.position-1].timestamp))}</span><button onClick={endReplay}>Return to current chart</button></div>;
}
