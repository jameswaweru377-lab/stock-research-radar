"use client";

import { useState } from "react";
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
/** A decorative square brand badge; adjacent text remains the accessible company name. */
export function CompanyLogo({symbol,size=28,className=""}:{symbol:string;size?:number;className?:string}) {
  const [failed,setFailed] = useState<string[]>([]);
  const url=companyLogoUrls(symbol).find(source=>!failed.includes(source));
  const [loadedUrl,setLoadedUrl] = useState<string|null>(null);
  const canLoad = !!url;
  const visible = canLoad && loadedUrl === url;
  return <span className={`${styles.logo} ${className}`} style={{width:size,height:size,flexBasis:size}} aria-hidden="true" data-brand={visible ? "image" : "fallback"}>
    <span className={styles.initial}>{symbol.trim().slice(0,2).toUpperCase()}</span>
    {/* eslint-disable-next-line @next/next/no-img-element -- public external favicon, no image optimization or server proxy */}
    {canLoad && <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="strict-origin-when-cross-origin" ref={img=>{if(img?.complete && img.naturalWidth>0)setLoadedUrl(url);}} onLoad={()=>setLoadedUrl(url)} onError={()=>setFailed(previous=>[...previous,url])}/>}
  </span>;
}
