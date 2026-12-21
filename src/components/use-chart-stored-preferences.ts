"use client";
import {useEffect} from "react";
import {parseDrawings,type Drawing} from "../lib/market/chart-tools";
import {parseChartSettings,type ChartSettings} from "../lib/market/chart-layouts";

type StoredPreferences={
 storageKey:string;settingsKey:string;embedded:boolean;drawings:Drawing[];
 settings:ChartSettings;storageReady:boolean;
 setDrawings:(value:Drawing[])=>void;
 setMode:(value:ChartSettings["mode"])=>void;
 setSelected:(value:ChartSettings["indicators"])=>void;
 setVwapOn:(value:boolean)=>void;setLevelsOn:(value:boolean)=>void;
 setMomentumOn:(value:boolean)=>void;setJoinOn:(value:boolean)=>void;
 setShowVolume:(value:boolean)=>void;setAxis:(value:ChartSettings["axis"])=>void;
 setZone:(value:ChartSettings["zone"])=>void;setAppearance:(value:ChartSettings["appearance"])=>void;
 setArrangement:(value:ChartSettings["arrangement"])=>void;
 setComparisons:(value:ChartSettings["comparisons"])=>void;
 setShowSymbols:(value:boolean)=>void;setStorageReady:(value:boolean)=>void;
};

/** Keeps the previously stored keys, parsing order, and graceful storage-failure handling. */
export function useChartStoredPreferences({storageKey,settingsKey,embedded,drawings,settings,storageReady,setDrawings,setMode,setSelected,setVwapOn,setLevelsOn,setMomentumOn,setJoinOn,setShowVolume,setAxis,setZone,setAppearance,setArrangement,setComparisons,setShowSymbols,setStorageReady}:StoredPreferences){
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{try{setDrawings(parseDrawings(JSON.parse(localStorage.getItem(storageKey)??"[]")));const saved=localStorage.getItem(settingsKey);const p=parseChartSettings(JSON.parse(saved??"{}"));
   setMode(p.mode);setSelected(p.indicators);setVwapOn(p.vwap);setLevelsOn(p.keyLevels);setMomentumOn(p.momentum);setJoinOn(p.joinFlat);setShowVolume(p.volume);setAxis(p.axis);setZone(p.zone);setAppearance(p.appearance);setArrangement(p.arrangement);setComparisons(p.comparisons);setShowSymbols(!embedded&&saved!==null&&p.showSymbols);
  }catch{}finally{setStorageReady(true);}});return()=>cancelAnimationFrame(frame);
 },[storageKey,settingsKey,embedded,setDrawings,setMode,setSelected,setVwapOn,setLevelsOn,setMomentumOn,setJoinOn,setShowVolume,setAxis,setZone,setAppearance,setArrangement,setComparisons,setShowSymbols,setStorageReady]);
 useEffect(()=>{if(storageReady)try{localStorage.setItem(storageKey,JSON.stringify(drawings));}catch{}},[drawings,storageReady,storageKey]);
 useEffect(()=>{if(storageReady)try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{}},[settings,settingsKey,storageReady]);
}
