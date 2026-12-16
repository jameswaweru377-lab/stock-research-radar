import { isDay } from "./session-line";

const dots = (xs: number[], ys: number[]) => xs.flatMap(x => ys.map(y => <rect key={x + "-" + y} x={x} y={y} width="6" height="9"/>));
const blocks = (list: number[][], fill: string) => <g fill={fill}>{list.map(([x, w, h]) => <rect key={x} x={x} y={440 - h} width={w} height={h}/>)}</g>;
const windows = [[60, 370], [74, 370], [60, 390], [100, 345], [114, 361], [100, 391], [206, 318], [206, 340], [220, 340], [206, 372], [220, 394], [262, 352], [276, 352], [262, 384], [310, 390], [324, 372], [324, 404]];
const Moon = ({ x, y, sky }: { x: number; y: number; sky: string }) => <><circle cx={x} cy={y} r="38" fill="#f4f1dc"/><circle cx={x + 16} cy={y - 10} r="32" fill={sky}/></>;
const Cloud = ({ x, y }: { x: number; y: number }) => <path transform={`translate(${x} ${y})`} d="M18 34h84a14 14 0 0 0 0-28h-8a22 22 0 0 0-42-6 18 18 0 0 0-28 10 12 12 0 0 0-6 24z" fill="#fff"/>;

/** Nairobi on the left, New York on the right, each under its real sky: sun by day, moon by night. */
export function TwoCities({ now, tall = false }: { now: Date; tall?: boolean }) {
  const home = isDay(now, "Africa/Nairobi"), away = isDay(now, "America/New_York");
  const sky = (day: boolean) => day ? "#5cbcf5" : "#17235e", left = sky(home), right = sky(away);
  // When both skies match, the New York half gets a slightly different tone so the line between the cities stays visible.
  const other = home === away ? (away ? "#86cff9" : "#22317a") : right;
  return <svg viewBox="0 0 800 440" preserveAspectRatio={tall ? "xMidYMax meet" : "xMidYMax slice"} role="img" aria-label={`Nairobi ${home ? "by day" : "at night"} on the left, New York ${away ? "by day" : "at night"} on the right`} style={{ display: "block", width: "100%", height: "100%", minHeight: 260, overflow: tall ? "visible" : "hidden" }}>
    <rect width="800" height="440" fill={left}/>
    {home ? <><circle cx="120" cy="104" r="46" fill="#ffbe0b"/><Cloud x={250} y={60}/></> : <><Moon x={120} y={110} sky={left}/><g fill="#f4f1dc"><circle cx="230" cy="70" r="2.5"/><circle cx="290" cy="150" r="2"/><circle cx="60" cy="200" r="2"/><circle cx="340" cy="60" r="2"/><circle cx="30" cy="60" r="2"/></g></>}
    {blocks([[0, 42, 48], [40, 70, 90], [92, 40, 115], [250, 46, 110], [296, 50, 74], [340, 60, 55]], home ? "#2f8fd0" : "#2c3d96")}
    <g fill={home ? "#17235e" : "#3f54c4"}><path d="M196 440V150h40v290zM180 150h72l-10-26h-52z"/><rect x="214" y="84" width="4" height="40"/></g>
    <g fill="#ffbe0b" opacity={home ? 0 : 1}>{windows.map(([x, y]) => <rect key={x + "-" + y} x={x} y={y} width="5" height="8"/>)}</g>
    <g fill={home ? "#0b5a3a" : "#0d1640"}><rect x="-1400" y="424" width="1800" height="16"/><path d="M146 426l5-46-26-22h6l22 16 4-20h5l1 22 24-20h6l-30 27 3 43z"/><ellipse cx="156" cy="352" rx="62" ry="12"/><ellipse cx="140" cy="342" rx="34" ry="9"/></g>
    <path d="M876-2400H1200V440H360z" fill={other}/>
    {away ? <><circle cx="640" cy="104" r="52" fill="#ffbe0b"/><Cloud x={452} y={62}/></> : <><Moon x={650} y={104} sky={other}/><g fill="#f4f1dc"><circle cx="520" cy="60" r="2.5"/><circle cx="740" cy="50" r="2"/><circle cx="480" cy="150" r="2"/></g></>}
    {blocks([[404, 34, 120], [470, 36, 170], [560, 40, 140], [640, 34, 190], [728, 40, 150], [770, 30, 110]], away ? "#2f8fd0" : "#2c3d96")}
    <g fill={away ? "#fff" : "#dbe3ff"}>{blocks([[388, 30, 70], [440, 40, 96], [596, 44, 110], [680, 50, 128], [748, 52, 84]], "inherit")}<path d="M502 440V230h10v-34h8v-30h6v-30h3v30h6v30h8v34h10v210zM646 440V262l17-50 17 50v178z"/></g>
    <g fill={away ? "#2f8fd0" : "#ffbe0b"}>{dots([512, 525, 538], [250, 272, 294, 316, 338, 360, 382, 404])}{dots([690, 704, 718], [326, 348, 370, 392, 414])}{dots([606, 622], [344, 366, 388, 410])}</g>
    <path d="M362 426H800v14H360z" fill={away ? "#1c6ea8" : "#0d1640"}/>
  </svg>;
}
