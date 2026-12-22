"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { businessKind } from "../lib/business-color";
import styles from "./company-logo.module.css";

const brandfetchId=process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID;
const logoDevToken=process.env.NEXT_PUBLIC_LOGODEV_PUBLISHABLE_KEY;

export function companyLogoUrls(symbol:string,clientId=brandfetchId,backupKey=logoDevToken):string[] {
 const ticker=symbol.trim().toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(ticker))return [];
 const encoded=encodeURIComponent(ticker);
 return [
  ...(clientId?[`https://cdn.brandfetch.io/ticker/${encoded}/w/64/h/64/fallback/lettermark?c=${encodeURIComponent(clientId)}`]:[]),
  ...(backupKey?[`https://img.logo.dev/ticker/${encoded}?token=${encodeURIComponent(backupKey)}&size=64&fallback=404`]:[]),
 ];
}
/** A decorative round brand badge in the company's business color; adjacent text remains the accessible company name. */
type LogoProps={symbol:string;size?:number;className?:string};
export const CompanyLogo=memo(function CompanyLogo(props:LogoProps){
  return <LogoImage key={props.symbol.trim().toUpperCase()} {...props}/>;
});
function LogoImage({symbol,size=28,className=""}:LogoProps) {
  const badge=useRef<HTMLSpanElement>(null);
  const [eligible,setEligible]=useState(false);
  useEffect(()=>{
    const element=badge.current;
    if(!element)return;
    if(typeof IntersectionObserver==="undefined"){const timer=setTimeout(()=>setEligible(true),0);return ()=>clearTimeout(timer);}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){
        setEligible(true);
        observer.disconnect();
      }
    },{rootMargin:"0px"});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const [failed,setFailed] = useState<string[]>([]);
  const url=companyLogoUrls(symbol).find(source=>!failed.includes(source));
  const [loadedUrl,setLoadedUrl] = useState<string|null>(null);
  const canLoad = eligible && !!url;
  const onImageRef=useCallback((img:HTMLImageElement|null)=>{
    if(img?.complete && img.naturalWidth>0)setLoadedUrl(url??null);
  },[url]);
  const visible = canLoad && loadedUrl === url;
  // The whole ticker, never its first two letters: "AM" read as both AMD and Amrize, "TE" as Teradyne and T1 Energy.
  const mark = symbol.trim().toUpperCase().slice(0,5);
  return <span ref={badge} className={`${styles.logo} ${className}`} data-kind={businessKind(symbol)} style={{width:size,height:size,flexBasis:size,fontSize:Math.max(7,Math.round(size*(mark.length<=2?.32:mark.length===3?.26:mark.length===4?.21:.18)))}} aria-hidden="true" data-brand={visible ? "image" : "fallback"}>
    <span className={styles.initial}>{mark}</span>
    {/* eslint-disable-next-line @next/next/no-img-element -- public external favicon, no image optimization or server proxy */}
    {canLoad && <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="strict-origin-when-cross-origin" ref={onImageRef} onLoad={()=>setLoadedUrl(url)} onError={()=>setFailed(previous=>[...previous,url])}/>}
  </span>;
}
