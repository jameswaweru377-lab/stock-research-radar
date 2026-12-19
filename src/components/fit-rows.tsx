"use client";
import {useEffect} from "react";
import {useRouter} from "next/navigation";

/** Counts how many rows fill the screen below the table head and remembers it in a cookie; the server then lists that many (10 to 30). */
export function FitRows({rows}:{rows:number}){
  const router=useRouter();
  useEffect(()=>{
    const row=document.querySelector<HTMLElement>("[data-fit-rows] tbody tr");
    if(!row)return;
    const room=window.innerHeight-row.getBoundingClientRect().top-120; // 120: pager and page padding under the table
    const fit=Math.min(30,Math.max(10,Math.floor(room/row.offsetHeight)));
    if(fit===rows)return;
    document.cookie="mk-rows="+fit+"; path=/; max-age=31536000; samesite=lax";
    router.refresh();
  },[rows,router]);
  return null;
}
