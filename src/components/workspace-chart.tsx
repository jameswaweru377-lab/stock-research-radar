import { chartCoordinates, type ChartPoint } from "../lib/studio/workspace-evidence";

const shortDate = (value: string) => new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value));
export function WorkspaceChart({ points, label, spark = false, intraday = false, emptyMessage, format = (value: number) => value.toFixed(2) }: { points: ChartPoint[]; label: string; spark?: boolean; intraday?:boolean; emptyMessage?: string; format?: (value: number) => string }) {
  const dateLabel=(value:string)=>intraday?new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value))+" EAT":shortDate(value);
  const width = spark ? 84 : 700;
  const height = spark ? 25 : 212;
  const coords = chartCoordinates(points, width, height, spark ? 2 : 8,intraday);
  if (!coords) {
    const point=points.length===1?points[0]:null;
    if(!spark&&point&&Number.isFinite(point.value)&&Number.isFinite(Date.parse(point.date)))return <figure className="min-w-0"><div className="studio-meta flex justify-between"><span>First recorded observation</span><span>{format(point.value)}</span></div><svg viewBox="0 0 700 145" className="studio-chart" role="img" aria-label={label+": "+format(point.value)+"; one observation"}><line x1="8" x2="692" y1="72" y2="72" className="studio-chart-grid"/><circle cx="350" cy="72" r="6" fill="currentColor"/></svg><figcaption className="studio-meta">{dateLabel(point.date)} · No trend yet</figcaption></figure>;
    if (!spark && emptyMessage) return <div className="terminal-chart-empty" role="status">{emptyMessage}</div>;
    return spark ? null : <div className="studio-empty">Not enough valid observations to draw a chart.</div>;
  }
  const path = coords.points.map(point => point.x.toFixed(2) + "," + point.y.toFixed(2)).join(" ");
  const start = coords.points[0], end = coords.points[coords.points.length - 1];
  return <figure className={spark ? "studio-spark" : "min-w-0"}>
    {!spark && <div className="flex justify-between studio-meta"><span>Observed range: {format(coords.min)} to {format(coords.max)}</span><span>{format(coords.last.value)}</span></div>}
    <svg viewBox={`0 0 ${width} ${height}`} className={spark ? "studio-spark" : "studio-chart"} role="img" aria-label={`${label}: ${format(coords.first.value)} to ${format(coords.last.value)}; observed range ${format(coords.min)} to ${format(coords.max)}.`}>
      {!spark && [8, 57, 106, 155, 204].map(y => <line key={y} x1={8} x2={width - 8} y1={y} y2={y} className="studio-chart-grid"/>)}
      <polygon points={`${start.x},${height - 2} ${path} ${end.x},${height - 2}`} className="studio-chart-fill"/>
      <polyline points={path} className="studio-chart-line"/>
    </svg>
    {!spark && <figcaption className="flex justify-between studio-meta"><time>{dateLabel(coords.first.date)}</time><time>{dateLabel(coords.last.date)}</time></figcaption>}
  </figure>;
}
