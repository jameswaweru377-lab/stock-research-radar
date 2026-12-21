import {chartPrice} from "../lib/market/chart-viewport";
import {drawingChange,fibLevelPrice,type Drawing,type ChartPoint} from "../lib/market/chart-tools";

type DrawingGeometry={pointX:(p:ChartPoint)=>number;y:(price:number)=>number;left:number;right:number;top:number;priceBottom:number};

/** Render drawings behind pointer interactions without changing their coordinate system. */
export function chartDrawingNode(d:Drawing,key:number|string,{pointX,y,left,right,top,priceBottom}:DrawingGeometry){
  const xa=pointX(d.a),xb=pointX(d.b),ya=y(d.a.price),yb=y(d.b.price),color="#80b9cf";
  const change=drawingChange(d.a.price,d.b.price);
  return <g key={key} stroke={color} fill="none" strokeWidth="1.5" pointerEvents="none">
   {d.kind==="text"?<text x={xa} y={ya} fill={color} stroke="var(--chart-bg)" strokeWidth="3" paintOrder="stroke" fontSize="12">{d.text}</text>:d.kind==="horizontal"?<><line x1={left} x2={right} y1={ya} y2={ya} strokeDasharray="5 3"/><text x={right-8} y={ya-5} textAnchor="end" fill={color} stroke="none" fontSize="11">{chartPrice(d.a.price)}</text></>:d.kind==="vertical"?<line x1={xa} x2={xa} y1={top} y2={priceBottom} strokeDasharray="5 3"/>:d.kind==="rectangle"?<rect x={Math.min(xa,xb)} y={Math.min(ya,yb)} width={Math.abs(xb-xa)} height={Math.abs(yb-ya)} fill={color} fillOpacity=".14"/>:d.kind==="fib"?[0,.236,.382,.5,.618,.786,1].map(level=>{const levelPrice=fibLevelPrice(d.a.price,d.b.price,level),py=y(levelPrice);return <g key={level}><line x1={Math.min(xa,xb)} x2={Math.max(xa,xb)} y1={py} y2={py}/><text x={Math.min(xa,xb)+5} y={py-4} fill={color} stroke="none" fontSize="10">{(level*100).toFixed(1)}% · {chartPrice(levelPrice)}</text></g>;}):<><line x1={xa} y1={ya} x2={xb} y2={yb} strokeDasharray={d.kind==="measure"?"4 3":undefined}/><circle cx={xa} cy={ya} r="3" fill={color}/><circle cx={xb} cy={yb} r="3" fill={color}/>{d.kind==="measure"&&<text x={(xa+xb)/2} y={Math.min(ya,yb)-8} fill={color} stroke="none" textAnchor="middle" fontSize="11">{change.difference>=0?"+":""}{change.difference.toFixed(4)} · {change.percent===null?"n/a":change.percent.toFixed(2)+"%"} </text>}</>}
  </g>;
}
