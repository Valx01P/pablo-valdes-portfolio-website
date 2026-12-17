import type { CSSProperties } from "react";

type Props = {
  darkMode: boolean;
  swagMode: boolean;
};

// Black & white casino backdrop: a card-back lattice under a table lamp, a
// slowly turning roulette wheel in the corner, and cards / chips / dice / suits
// tumbling down in slow motion.
//
// Everything is plain SVG moved by CSS keyframes (see the "Casino background"
// block in globals.css). There is no canvas and no per-frame JavaScript, so the
// animation runs on the compositor and costs the main thread nothing, including
// on machines without a GPU.

type Suit = "spade" | "heart" | "diamond" | "club";
type Kind = "card" | "chip" | "die" | "suit";

type Item = {
  kind: Kind;
  depth: number;
  suit: Suit;
  rank: string;
  hideSm: boolean;
  blur: boolean;
  style: CSSProperties;
};

const SUITS: Suit[] = ["spade", "heart", "club", "diamond"];
const CHIP_VALUES = ["5", "25", "100", "500", "1", "10", "50", "1000", "25"];

// A royal flush in spades, plus a few strays.
const CARDS: [string, Suit][] = [
  ["A", "spade"],
  ["K", "spade"],
  ["Q", "spade"],
  ["J", "spade"],
  ["10", "spade"],
  ["A", "heart"],
  ["K", "diamond"],
  ["Q", "club"],
  ["J", "heart"],
  ["7", "diamond"],
  ["9", "club"],
  ["A", "diamond"],
];

// Seeded PRNG, so the server render and the client hydration agree on the layout.
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const frac = (v: number) => v - Math.floor(v);

const BASE_SIZE: Record<Kind, number> = { card: 140, chip: 104, die: 62, suit: 76 };

const ITEMS: Item[] = (() => {
  const rand = mulberry32(52);
  const kinds: Kind[] = [
    ...Array<Kind>(12).fill("card"),
    ...Array<Kind>(9).fill("chip"),
    ...Array<Kind>(4).fill("die"),
    ...Array<Kind>(9).fill("suit"),
  ];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }

  let card = 0;
  let chip = 0;
  let other = 0;
  const items = kinds.map((kind, i): Item => {
    // Low-discrepancy sequences spread the pieces evenly across the screen
    // (x), down the fall (phase) and through the depth range.
    const x = frac(0.5 + (i + 1) * 0.7548776662) * 100;
    const phase = frac(0.5 + (i + 1) * 0.569840291);
    let depth = frac(0.31 + i * 0.6180339887);
    if (kind === "die") depth = 0.35 + depth * 0.55;

    const near = depth > 0.88;
    const far = depth < 0.2;
    const size = BASE_SIZE[kind] * (0.36 + 0.64 * Math.pow(depth, 1.25));
    let opacity = 0.06 + 0.15 * depth;
    if (near) opacity *= 0.7;
    if (kind === "suit") opacity *= 0.8;

    const fall = 105 - 55 * depth + rand() * 14;
    const drift = (rand() - 0.5) * 14;
    const spin =
      kind === "card" ? 20 + rand() * 22
      : kind === "chip" ? 14 + rand() * 16
      : kind === "die" ? 16 + rand() * 14
      : 40 + rand() * 40;

    let ax = 0;
    let ay = 0;
    let az = rand() < 0.5 ? 1 : -1;
    if (kind === "card" || kind === "chip") {
      const phi = rand() * Math.PI * 2;
      ax = Math.cos(phi);
      ay = Math.sin(phi);
      az = (rand() - 0.5) * 0.5;
    } else if (kind === "die") {
      ax = 0.4 + rand() * 0.6;
      ay = 0.4 + rand() * 0.6;
      az = (rand() - 0.5) * 0.8;
    }

    // `rank` is the card's rank, or the chip's denomination.
    const [cardRank, cardSuit] = CARDS[card % CARDS.length];
    const rank = kind === "chip" ? CHIP_VALUES[chip % CHIP_VALUES.length] : cardRank;
    const suit = kind === "card" ? cardSuit : SUITS[other % SUITS.length];
    if (kind === "card") card++;
    else if (kind === "chip") chip++;
    else other++;

    return {
      kind,
      depth,
      suit,
      rank,
      hideSm: false,
      blur: near || far,
      style: {
        "--x": `${x.toFixed(2)}%`,
        "--w": `${size.toFixed(0)}px`,
        "--o": opacity.toFixed(3),
        "--fall": `${fall.toFixed(1)}s`,
        "--delay": `${(-phase * fall).toFixed(1)}s`,
        "--drift": `${drift.toFixed(1)}vw`,
        "--spin": `${spin.toFixed(1)}s`,
        "--spin-delay": `${(-rand() * spin).toFixed(1)}s`,
        "--tilt": `${(rand() * 360).toFixed(0)}deg`,
        "--ax": ax.toFixed(3),
        "--ay": ay.toFixed(3),
        "--az": az.toFixed(3),
        "--blur": near ? "3.5px" : "1.2px",
      } as CSSProperties,
    };
  });

  // Far pieces first so nearer ones paint over them; thin the set on phones.
  items.sort((a, b) => a.depth - b.depth);
  items.forEach((item, i) => {
    item.hideSm = i % 2 === 1;
  });
  return items;
})();

const paper = { color: "var(--cz-paper)" } as CSSProperties;

const Pip = ({ suit, x, y, size }: { suit: Suit; x: number; y: number; size: number }) => (
  <use href={`#cz-${suit}`} x={x} y={y} width={size} height={size} />
);

const CardFront = ({ rank, suit }: { rank: string; suit: Suit }) => {
  const corner = (
    <>
      <text x="15" y="25" textAnchor="middle" className={rank.length > 1 ? "cz-rank cz-rank-wide" : "cz-rank"}>
        {rank}
      </text>
      <Pip suit={suit} x={8} y={30} size={14} />
    </>
  );
  return (
    <svg viewBox="0 0 100 140" className="cz-face">
      <rect x="0.5" y="0.5" width="99" height="139" rx="9" fill="currentColor" />
      <g style={paper} fill="currentColor">
        {corner}
        <g transform="rotate(180 50 70)">{corner}</g>
        <Pip suit={suit} x={25} y={45} size={50} />
      </g>
    </svg>
  );
};

const CardBack = () => (
  <svg viewBox="0 0 100 140" className="cz-face cz-back">
    <rect x="0.5" y="0.5" width="99" height="139" rx="9" fill="currentColor" />
    <rect x="7" y="7" width="86" height="126" rx="5" fill="url(#cz-backpat)" stroke="var(--cz-paper)" strokeWidth="1.5" />
    <circle cx="50" cy="70" r="14" fill="currentColor" stroke="var(--cz-paper)" strokeWidth="1.5" />
    <g style={paper}>
      <Pip suit="spade" x={42} y={62} size={16} />
    </g>
  </svg>
);

// Both sides show the denomination, so it never reads mirrored mid-flip.
const Chip = ({ value, back }: { value: string; back?: boolean }) => (
  <svg viewBox="0 0 100 100" className={back ? "cz-face cz-back" : "cz-face"}>
    <circle cx="50" cy="50" r="49" fill="currentColor" />
    <g fill="none" stroke="var(--cz-paper)">
      {/* 8 edge inlays: r = 43, circumference / 16 = 16.886 */}
      <circle cx="50" cy="50" r="43" strokeWidth="11" strokeDasharray="16.886 16.886" />
      <circle cx="50" cy="50" r="35" strokeWidth="1.5" />
      <circle cx="50" cy="50" r="30.5" strokeWidth="1.2" strokeDasharray="2 3.32" />
    </g>
    <text x="50" y="51" textAnchor="middle" dominantBaseline="central" fill="var(--cz-paper)" className={`cz-chip-value cz-chip-value-${value.length}`}>
      {value}
    </text>
  </svg>
);

const DIE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [28, 50], [28, 74], [72, 26], [72, 50], [72, 74]],
};

const Die = () => (
  <>
    {[1, 2, 3, 4, 5, 6].map((n) => (
      <svg key={n} viewBox="0 0 100 100" className={`cz-face cz-die-face cz-die-${n}`}>
        <rect x="1" y="1" width="98" height="98" rx="12" fill="currentColor" stroke="var(--cz-paper)" strokeWidth="2" />
        {DIE_PIPS[n].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="9" fill="var(--cz-paper)" />
        ))}
      </svg>
    ))}
  </>
);

// European single-zero wheel, in pocket order.
const WHEEL = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24,
  16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const POCKET = 360 / WHEEL.length;

// One pocket of the number ring, centred on 12 o'clock; the rest are rotations.
const WEDGE = (() => {
  const half = Math.PI / WHEEL.length;
  const s = Math.sin(half);
  const c = Math.cos(half);
  const p = (r: number, sign: number) => `${(sign * r * s).toFixed(2)} ${(-r * c).toFixed(2)}`;
  return `M${p(160, -1)}A160 160 0 0 1 ${p(160, 1)}L${p(128, 1)}A128 128 0 0 0 ${p(128, -1)}Z`;
})();

const Wheel = () => (
  <div className="cz-wheel">
    <svg viewBox="-200 -200 400 400" className="cz-wheel-spin">
      <g fill="none" stroke="currentColor">
        <circle r="198" strokeWidth="2.5" />
        <circle r="191" strokeWidth="1" />
        <circle r="162" strokeWidth="1.5" />
        <circle r="128" strokeWidth="1" />
        <circle r="104" strokeWidth="1.5" />
        <circle r="62" strokeWidth="0.75" />
        <circle r="26" strokeWidth="1" />
      </g>
      {/* ball deflectors */}
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d="M0 -185L4 -176.5L0 -168L-4 -176.5Z" fill="currentColor" transform={`rotate(${i * 45 + 22.5})`} />
      ))}
      {WHEEL.map((n, i) => {
        const filled = i % 2 === 1;
        const turn = `rotate(${(i * POCKET).toFixed(3)})`;
        return (
          <g key={n} transform={turn}>
            <path d={WEDGE} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={i === 0 ? 2.5 : 1} />
            <text y="-144" textAnchor="middle" dominantBaseline="central" className="cz-wheel-num" fill={filled ? "var(--cz-paper)" : "currentColor"}>
              {n}
            </text>
            {/* pocket separator */}
            <path d="M0 -104V-128" stroke="currentColor" strokeWidth="1" transform={`rotate(${(POCKET / 2).toFixed(3)})`} />
          </g>
        );
      })}
      {/* turret */}
      {[0, 90, 180, 270].map((a) => (
        <g key={a} transform={`rotate(${a + 45})`}>
          <path d="M0 -16V-80" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          <circle cy="-84" r="6" fill="currentColor" />
        </g>
      ))}
      <circle r="17" fill="currentColor" />
    </svg>
    <div className="cz-ball">
      <i />
    </div>
  </div>
);

const Defs = () => (
  <svg className="cz-defs" width="0" height="0" focusable="false">
    <defs>
      {/* Monochrome deck: spades & clubs are solid, hearts & diamonds outlined. */}
      <symbol id="cz-spade" viewBox="0 0 100 100">
        <path fill="currentColor" d="M50 0C60 16 100 40 100 62C100 79 88 87 77 87C66 87 57 81 53 72Q55 90 67 100H33Q45 90 47 72C43 81 34 87 23 87C12 87 0 79 0 62C0 40 40 16 50 0Z" />
      </symbol>
      <symbol id="cz-club" viewBox="0 0 100 100">
        <g fill="currentColor">
          <circle cx="50" cy="24" r="21" />
          <circle cx="26" cy="58" r="21" />
          <circle cx="74" cy="58" r="21" />
          <circle cx="50" cy="48" r="13" />
          <path d="M47 58Q46 88 33 100H67Q54 88 53 58Z" />
        </g>
      </symbol>
      <symbol id="cz-heart" viewBox="0 0 100 100">
        <path fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" transform="translate(50 50) scale(0.86) translate(-50 -50)" d="M50 95C40 80 0 55 0 32C0 14 13 5 25 5C37 5 46 12 50 23C54 12 63 5 75 5C87 5 100 14 100 32C100 55 60 80 50 95Z" />
      </symbol>
      <symbol id="cz-diamond" viewBox="0 0 100 100">
        <path fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" transform="translate(50 50) scale(0.86) translate(-50 -50)" d="M50 0Q62 30 88 50Q62 70 50 100Q38 70 12 50Q38 30 50 0Z" />
      </symbol>
      <pattern id="cz-backpat" width="10" height="10" patternUnits="userSpaceOnUse">
        <path d="M5 0L10 5L5 10L0 5Z" fill="none" stroke="var(--cz-paper)" strokeWidth="0.9" />
      </pattern>
      <pattern id="cz-latticepat" width="64" height="110" patternUnits="userSpaceOnUse">
        <path d="M32 0L64 55L32 110L0 55Z" fill="none" stroke="currentColor" strokeWidth="1" />
        <path fill="currentColor" d="M32 -5L35.5 0L32 5L28.5 0ZM32 105L35.5 110L32 115L28.5 110ZM0 50L3.5 55L0 60L-3.5 55ZM64 50L67.5 55L64 60L60.5 55Z" />
      </pattern>
    </defs>
  </svg>
);

const CasinoBackground = ({ darkMode, swagMode }: Props) => (
  <div aria-hidden="true" className={`cz-root ${darkMode ? "cz-dark" : "cz-light"}${swagMode ? " cz-swag" : ""}`}>
    <Defs />
    <svg className="cz-lattice" width="100%" height="100%">
      <rect width="100%" height="100%" fill="url(#cz-latticepat)" />
    </svg>
    <div className="cz-lamp" />
    <Wheel />
    {ITEMS.map((item, i) => (
      <div
        key={i}
        className={`cz-item cz-${item.kind}${item.blur ? " cz-blur" : ""}${item.hideSm ? " cz-sm-hide" : ""}`}
        style={item.style}
      >
        <div className="cz-tumble">
          {item.kind === "card" && (
            <>
              <CardFront rank={item.rank} suit={item.suit} />
              <CardBack />
            </>
          )}
          {item.kind === "chip" && (
            <>
              <Chip value={item.rank} />
              <Chip value={item.rank} back />
            </>
          )}
          {item.kind === "die" && <Die />}
          {item.kind === "suit" && (
            <svg viewBox="0 0 100 100" className="cz-face">
              <Pip suit={item.suit} x={0} y={0} size={100} />
            </svg>
          )}
        </div>
      </div>
    ))}
    <div className="cz-vignette" />
    <div className="cz-grain" />
  </div>
);

export default CasinoBackground;
