// Zeichen A (nur FM im Ring), gleiche Geometrie wie public/favicon.svg.
const fanMindMarkSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="76 37.5 428 428"><defs><linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0078ff"/><stop offset="1" stop-color="#0055e8"/></linearGradient></defs><circle cx="290" cy="251.5" r="214" fill="#fff"/><circle cx="290" cy="251.5" r="208" fill="#0060fa"/><circle cx="290" cy="251.5" r="202.5" fill="#000517"/><g transform="translate(290 251.5) scale(1.2) translate(-290 -232.5)"><g transform="translate(150 160) scale(0.16666666666666666)"><path fill="#fdfdfd" d="M62 170C62 105 115 59 180 59H890C918 59 932 66 920 78L880 115C862 133 850 150 835 168L805 208Q790 231 765 231H246Q226 231 226 252V325Q226 342 245 342H676Q698 342 688 360L600 470Q570 508 535 508H245Q224 508 224 528V795Q224 818 200 818H88Q62 818 62 792Z"/><path fill="url(#m)" d="M805 340C805 300 812 275 830 255L935 120Q953 100 973 118L1195 390Q1210 405 1225 390L1480 75Q1492 59 1515 59H1595Q1617 59 1617 82V795Q1617 818 1592 818H1478Q1453 818 1453 795V402Q1453 385 1440 398L1235 630Q1210 655 1185 630L978 398Q965 385 965 402V795Q965 818 940 818H830Q805 818 805 795Z"/></g></g></svg>';
const fanMindMarkSource = `data:image/svg+xml,${encodeURIComponent(fanMindMarkSvg)}`;

type FanMindAppIconMarkProps = {
  size: number;
};

export function FanMindAppIconMark({ size }: FanMindAppIconMarkProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt="" src={fanMindMarkSource} width={size} height={size} />
  );
}
