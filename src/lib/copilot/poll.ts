// "Check this trade" reloads itself this often while the page is on screen. Each reload makes
// about two uncached Alpaca calls; the free plan allows 200 a minute for the whole site.
export const copilotRefreshMs=10_000;
type Page=Pick<Document,"visibilityState"|"addEventListener"|"removeEventListener">;
export function pollWhileVisible(refresh:()=>void,page:Page){
 const tick=()=>{if(page.visibilityState==="visible")refresh();};
 tick();const timer=setInterval(tick,copilotRefreshMs);
 page.addEventListener("visibilitychange",tick);
 return()=>{clearInterval(timer);page.removeEventListener("visibilitychange",tick);};
}
