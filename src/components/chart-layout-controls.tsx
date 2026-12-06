"use client";
import {useEffect,useRef,useState} from "react";
import {ChartCommandIcon} from "./chart-command-icon";
import {activeLayoutKey,arrangements,autosaveKey,chartLayoutHref,defaultAppearance,layoutsKey,palettes,preferencesKey,readLayouts,type Arrangement,type ChartAppearance,type ChartSettings,type ChartView,type SavedChartLayout} from "../lib/market/chart-layouts";

export function ChartAppearanceMenu({appearance,onChange,compact=false,children}:{appearance:ChartAppearance;onChange:(value:ChartAppearance)=>void;compact?:boolean;children?:React.ReactNode}){
 const set=<K extends keyof ChartAppearance>(key:K,value:ChartAppearance[K])=>onChange({...appearance,[key]:value});
 const colors=[["background","Background","#0b0e13"],["grid","Grid","#64748b"],["up","Up candles",defaultAppearance.up],["down","Down candles",defaultAppearance.down],["line","Line / area",defaultAppearance.line],["crosshair","Crosshair","#94a3b8"]] as const;
 return <details className="radar-command-menu radar-appearance-menu"><summary aria-label="Chart appearance settings" title="Chart settings"><ChartCommandIcon name="appearance"/>{!compact&&"Appearance"}</summary><div className="radar-chart-popover">
  <strong>Chart appearance</strong><span className="muted text-xs">Choose a palette or fine-tune your chart.</span>
  <div className="radar-palette-grid">{palettes.map(([name,palette])=><button key={name} onClick={()=>onChange({...palette})} aria-pressed={JSON.stringify(palette)===JSON.stringify(appearance)}><span className="radar-palette-preview" style={{background:palette.background==="auto"?"var(--surface)":palette.background}}><i style={{background:palette.up}}/><i style={{background:palette.down}}/><i style={{background:palette.line}}/></span>{name}</button>)}</div>
  <label className="radar-layout-field">Grid intensity <span>{appearance.gridOpacity}%</span><input aria-label="Grid intensity" type="range" min={0} max={100} value={appearance.gridOpacity} onChange={e=>set("gridOpacity",Number(e.target.value))}/></label>
  <label className="radar-layout-field">Grid lines<select aria-label="Grid lines" value={appearance.gridLines} onChange={e=>set("gridLines",e.target.value as ChartAppearance["gridLines"])}><option value="both">Both</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option><option value="none">None</option></select></label>
  <div className="radar-color-list">{colors.map(([key,label,fallback])=><label key={key}>{label}<span>{["background","grid","crosshair"].includes(key)&&<button type="button" className="radar-auto-color" aria-pressed={appearance[key]==="auto"} onClick={()=>set(key,"auto")}>Auto</button>}<input type="color" aria-label={label+" color"} value={appearance[key]==="auto"?fallback:appearance[key]} onChange={e=>set(key,e.target.value)}/></span></label>)}</div>
  <button onClick={()=>onChange({...defaultAppearance})}>Reset appearance</button>{children}
 </div></details>;
}

export function ChartArrangementMenu({value,onChange,appearance}:{value:Arrangement;onChange:(value:Arrangement)=>void;appearance:ChartAppearance}){
 return <details className="radar-command-menu radar-arrangement-menu"><summary><ChartCommandIcon name="layout"/>Layout</summary><div className="radar-chart-popover"><strong>Chart layout</strong><span className="muted text-xs">Choose an arrangement. Each panel can pan and zoom independently.</span><div className="radar-layout-grid">{arrangements.map(([key,label,count])=><button key={key} aria-pressed={value===key} onClick={()=>onChange(key)}><span className="radar-layout-thumbnail" data-layout={key} style={{background:appearance.background==="auto"?"var(--surface)":appearance.background}}>{Array.from({length:count},(_,i)=><span key={i}><i style={{background:appearance.up}}/><i style={{background:appearance.down}}/><i style={{background:appearance.up}}/></span>)}</span>{label}</button>)}</div></div></details>;
}

export function ChartSaveMenu({settings,view,ready,compact=false,children}:{settings:ChartSettings;view:ChartView;ready:boolean;compact?:boolean;children?:React.ReactNode}){
 const [layouts,setLayouts]=useState<SavedChartLayout[]>([]),[active,setActive]=useState<string|null>(null),[name,setName]=useState(""),[auto,setAuto]=useState(false),[message,setMessage]=useState("");
 const menu=useRef<HTMLDetailsElement>(null);
 const activeLayout=layouts.find(l=>l.id===active);
 const settingsJson=JSON.stringify(settings),viewJson=JSON.stringify(view);
 const latest=useRef({settings,view,layouts,active,name,auto,ready});useEffect(()=>{latest.current={settings,view,layouts,active,name,auto,ready};},[settings,view,layouts,active,name,auto,ready]);
 useEffect(()=>{const frame=requestAnimationFrame(()=>{try{const saved=readLayouts(),id=localStorage.getItem(activeLayoutKey);setLayouts(saved);setActive(saved.some(l=>l.id===id)?id:null);setName(saved.find(l=>l.id===id)?.name??"");setAuto(localStorage.getItem(autosaveKey)==="true");}catch{}});return()=>cancelAnimationFrame(frame);},[]);
 const persist=(next:SavedChartLayout[],id:string|null)=>{try{localStorage.setItem(layoutsKey,JSON.stringify(next));if(id)localStorage.setItem(activeLayoutKey,id);else localStorage.removeItem(activeLayoutKey);setLayouts(next);setActive(id);return true;}catch{setMessage("Browser storage is unavailable.");return false;}};
 const save=(create:boolean)=>{
  if(!ready)return;
  const title=name.trim().slice(0,60)||view.symbol+" workspace";
  const id=!create&&activeLayout?activeLayout.id:crypto.randomUUID();
  if((create||!activeLayout)&&layouts.length>=20){setMessage("You can save up to 20 layouts. Remove one first.");return;}
  const entry:SavedChartLayout={id,name:title,settings,view,updatedAt:new Date().toISOString()};
  if(persist([entry,...layouts.filter(l=>l.id!==id)],id)){setName(title);setMessage("Saved to this browser.");}
 };
 useEffect(()=>{
  if(!ready||!auto||!active)return;
  const timer=window.setTimeout(()=>{const current=latest.current;const existing=current.layouts.find(l=>l.id===current.active);if(!existing||JSON.stringify(existing.view)===JSON.stringify(current.view)&&JSON.stringify(existing.settings)===JSON.stringify(current.settings))return;const entry={...existing,view:current.view,settings:current.settings,updatedAt:new Date().toISOString()};try{const next=[entry,...current.layouts.filter(l=>l.id!==entry.id)];localStorage.setItem(layoutsKey,JSON.stringify(next));setLayouts(next);setMessage("Autosaved.");}catch{setMessage("Autosave unavailable.");}},650);
  return()=>clearTimeout(timer);
 },[settingsJson,viewJson,ready,auto,active]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();menu.current?.setAttribute("open","");menu.current?.querySelector("input")?.focus();}};window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);},[]);
 const open=(layout:SavedChartLayout)=>{try{localStorage.setItem(preferencesKey,JSON.stringify(layout.settings));localStorage.setItem(activeLayoutKey,layout.id);window.location.assign(chartLayoutHref(layout.view,layout.id));}catch{setMessage("Could not open this layout.");}};
 return <details className="radar-command-menu radar-save-menu" ref={menu}><summary aria-label="Manage layouts" title="Save and manage layouts">{compact?<span className="radar-layout-name">{activeLayout?.name??"Unnamed"}</span>:<><ChartCommandIcon name="save"/>Save{activeLayout&&<span className="radar-saved-name">{activeLayout.name}</span>}<span className="radar-save-dot" data-saved={!!activeLayout}/></>}</summary><div className="radar-chart-popover">
  {children}<strong>Saved workspaces</strong><span className="muted text-xs">Save the symbol, interval, chart style, indicators, colors and panel arrangement on this device.</span>
  <label className="radar-layout-field">Workspace name<input aria-label="Workspace name" maxLength={60} placeholder={view.symbol+" workspace"} value={name} onChange={e=>setName(e.target.value)}/></label>
  <div className="radar-save-actions"><button disabled={!ready} onClick={()=>save(false)}>{activeLayout?"Save changes":"Save layout"}</button><button disabled={!ready} onClick={()=>save(true)}>Save as new</button></div>
  <label className="radar-autosave"><input type="checkbox" checked={auto} onChange={e=>{setAuto(e.target.checked);try{localStorage.setItem(autosaveKey,String(e.target.checked));}catch{setMessage("Browser storage is unavailable.");}}}/>Autosave active layout</label>
  <span className="radar-layout-status" role="status">{message}</span>
  <div className="radar-saved-list"><strong>Open layout</strong>{layouts.length?layouts.map(l=><div key={l.id} className="radar-saved-row"><button className="radar-open-layout" onClick={()=>open(l)}><span className="radar-saved-badge" style={{background:l.settings.appearance.up}}/><span><b>{l.name}</b><small>{l.view.symbol} · {l.view.interval} · {arrangements.find(a=>a[0]===l.settings.arrangement)?.[1]}</small></span>{l.id===active&&<span className="radar-layout-status">Active</span>}</button><button aria-label={"Remove layout "+l.name} title="Remove saved layout" onClick={()=>{if(window.confirm("Remove saved layout "+l.name+"?")){if(persist(layouts.filter(v=>v.id!==l.id),active===l.id?null:active)){if(active===l.id)setName("");setMessage("Layout removed.");}}}}><ChartCommandIcon name="trash"/></button></div>):<span className="muted text-xs">No saved layouts yet.</span>}</div>
 </div></details>;
}
