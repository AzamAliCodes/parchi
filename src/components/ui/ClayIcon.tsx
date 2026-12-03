import { useId } from "react";

export type ClayKind =
  "pill" | "allergy" | "heart" | "flask" | "price" | "question" | "slip";

interface Props {
  readonly kind: ClayKind;
  readonly size?: number;
}

// Light to dark, so each tile reads as a soft moulded shape. Red and amber are avoided:
// beside a record they would read as a verification state.
const TILES: Record<ClayKind, readonly [string, string]> = {
  pill: ["#8ab4f8", "#3b6fe0"],
  allergy: ["#f6a6c1", "#d9548a"],
  heart: ["#c3aefb", "#7e57d6"],
  flask: ["#8fe3e8", "#1795a3"],
  price: ["#a9b4ef", "#4c5cc4"],
  question: ["#ffd59a", "#ef8f3c"],
  slip: ["#8ab4f8", "#3b6fe0"],
};

const GLYPHS: Record<ClayKind, string> = {
  pill: "M11 21a4.2 4.2 0 0 1 0-6l4-4a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0Zm2-8 6 6",
  allergy: "M16 8l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8v-5Zm0 5v4m0 3v.2",
  heart: "M16 23s-7-4.2-7-9a3.8 3.8 0 0 1 7-2 3.8 3.8 0 0 1 7 2c0 4.8-7 9-7 9Z",
  flask:
    "M13 9h6m-5 0v5l-4.5 7.5A1.6 1.6 0 0 0 11 24h10a1.6 1.6 0 0 0 1.5-2.5L18 14V9m-6 11h8",
  price: "M12 10h9m-9 4h9m-9-4c7 0 7 8 0 8l7 6",
  question: "M12.5 13a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3m0 4v.2",
  slip: "M11 8h10v16l-2.5-1.8L16 24l-2.5-1.8L11 24Zm3 5h4m-4 4h4",
};

export function ClayIcon({ kind, size = 32 }: Props) {
  const [light, dark] = TILES[kind];
  // Unique per instance: two tiles of one kind must not share a gradient id.
  const id = `clay-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="clay inline-block shrink-0 align-middle"
      width={size}
      height={size}
      viewBox="0 0 32 32"
    >
      <defs>
        <radialGradient id={id} cx="0.3" cy="0.2" r="1">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
      </defs>
      <rect x="1" y="2" width="30" height="30" rx="11" fill={dark} opacity="0.22" />
      <rect x="1" y="0" width="30" height="30" rx="11" fill={`url(#${id})`} />
      <ellipse cx="12" cy="6" rx="8" ry="3.2" fill="#fff" opacity="0.35" />
      <path
        d={GLYPHS[kind]}
        transform="translate(0 -1)"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
