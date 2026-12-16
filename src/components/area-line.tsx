/** A full-width price line. Draws only the values it is given. Colors follow the text color of its block. */
export function AreaLine({ values, height, label, fill = true, width = 3, compare }: { values: readonly number[]; height: number; label: string; fill?: boolean; width?: number; compare?: readonly number[] }) {
  if (values.length < 2) return null;
  const all = [...values, ...compare ?? []], min = Math.min(...all), span = Math.max(...all) - min || 1;
  const path = (line: readonly number[]) => line.map((value, i) => (i * 1000 / (line.length - 1)).toFixed(1) + "," + (height - 8 - (value - min) / span * (height - 18)).toFixed(1)).join(" ");
  const line = path(values);
  return <svg viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ display: "block", width: "100%", height }}>
    {fill && <polygon points={`0,${height} ${line} 1000,${height}`} fill="currentColor" opacity=".22"/>}
    {compare && compare.length > 1 && <polyline points={path(compare)} fill="none" stroke="var(--ink)" strokeWidth={width} strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>}
    <polyline points={line} fill="none" stroke="currentColor" strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
  </svg>;
}
