import Svg, {Circle, Ellipse, G, Path, Rect} from "react-native-svg";

type Block = [x: number, width: number, height: number];
const blocks = (list: Block[], fill: string) => list.map(([x, width, height]) => <Rect key={x} x={x} y={440 - height} width={width} height={height} fill={fill} />);
const windows = (xs: number[], ys: number[], fill: string) => xs.flatMap(x => ys.map(y => <Rect key={x + "," + y} x={x} y={y} width={6} height={9} fill={fill} />));

/** New York alone, drawn between x 388 and 800 on ground at y 440. */
export function NewYork({back, front, lights}: {back: string; front: string; lights: string}) {
  return <>
    {blocks([[404, 34, 120], [470, 36, 170], [560, 40, 140], [640, 34, 190], [728, 40, 150], [770, 30, 110]], back)}
    {blocks([[388, 30, 70], [440, 40, 96], [596, 44, 110], [680, 50, 128], [748, 52, 84]], front)}
    <Path d="M502 440V230h10v-34h8v-30h6v-30h3v30h6v30h8v34h10v210zM646 440V262l17-50 17 50v178z" fill={front} />
    {windows([512, 525, 538], [250, 272, 294, 316, 338, 360, 382, 404], lights)}
    {windows([690, 704, 718], [326, 348, 370, 392, 414], lights)}
    {windows([606, 622], [344, 366, 388, 410], lights)}
  </>;
}
/** Nairobi by day beside New York at night, from the approved sign-in design. */
export function Skyline() {
  return <Svg style={{position: "absolute", top: 0, right: 0, bottom: 0, left: 0}} width="100%" height="100%" viewBox="150 -404 390 844" preserveAspectRatio="xMidYMax slice" accessible={false}>
    <Path d="M900-404V440H330L540-60 640-404z" fill="#17235e" />
    {blocks([[150, 24, 88], [250, 46, 110], [296, 50, 74]], "#2f8fd0")}
    <Path d="M196 440V150h40v290zM180 150h72l-10-26h-52z" fill="#17235e" />
    <Rect x={214} y={84} width={4} height={40} fill="#17235e" />
    <G transform="translate(-30 0)"><NewYork back="#2c3d96" front="#dbe3ff" lights="#ffbe0b" /></G>
    <G fill="#0b5a3a">
      <Rect x={0} y={424} width={362} height={16} />
      <Path d="M276 426l5-46-26-22h6l22 16 4-20h5l1 22 24-20h6l-30 27 3 43z" />
      <Ellipse cx={286} cy={352} rx={50} ry={11} />
    </G>
    <Rect x={362} y={424} width={540} height={16} fill="#0d1640" />
    <Circle cx={196} cy={6} r={34} fill="#ffbe0b" />
  </Svg>;
}
