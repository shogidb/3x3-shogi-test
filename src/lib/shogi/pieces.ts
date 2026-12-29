/**
 * Piece definitions and movement for honshogi piece types on a 3x3 board.
 *
 * Deltas are relative steps from the mover's perspective, where
 * `dr = -1` means one step toward rank 1 for sente. For gote, ranks are
 * mirrored: raw deltas are written from sente's point of view and flipped
 * when the mover is gote.
 */

import type { Color, Piece, PieceType, PromotableType, Square } from "./types";

export interface Delta {
  df: number;
  dr: number;
}

const GOLD: Delta[] = [
  { df: -1, dr: -1 },
  { df: 0, dr: -1 },
  { df: 1, dr: -1 },
  { df: -1, dr: 0 },
  { df: 1, dr: 0 },
  { df: 0, dr: 1 },
];

const KING: Delta[] = [
  ...GOLD,
  { df: -1, dr: 1 },
  { df: 1, dr: 1 },
];

const SILVER: Delta[] = [
  { df: -1, dr: -1 },
  { df: 0, dr: -1 },
  { df: 1, dr: -1 },
  { df: -1, dr: 1 },
  { df: 1, dr: 1 },
];

const KNIGHT: Delta[] = [
  { df: -1, dr: -2 },
  { df: 1, dr: -2 },
];

const DIAGONAL: Delta[] = [
  { df: -1, dr: -1 },
  { df: 1, dr: -1 },
  { df: -1, dr: 1 },
  { df: 1, dr: 1 },
];

const ORTHOGONAL: Delta[] = [
  { df: 0, dr: -1 },
  { df: 0, dr: 1 },
  { df: -1, dr: 0 },
  { df: 1, dr: 0 },
];

/** A step move reaches only the adjacent square; a slide runs until blocked. */
export interface Movement {
  steps: Delta[];
  slides: Delta[];
}

export function movementOf(piece: Piece): Movement {
  const d = piece.color === "sente" ? 1 : -1;
  const flip = (delta: Delta): Delta => ({ df: delta.df, dr: delta.dr * d });
  const step = (deltas: Delta[]): Delta[] => deltas.map(flip);
  const slide = (deltas: Delta[]): Delta[] => deltas.map(flip);

  if (piece.promoted) {
    switch (piece.type) {
      case "R":
        // Diagonal steps plus orthogonal slides (no overlap / duplicates).
        return { steps: DIAGONAL.map(flip), slides: ORTHOGONAL.map(flip) };
      case "B":
        // Orthogonal steps plus diagonal slides (no overlap / duplicates).
        return { steps: ORTHOGONAL.map(flip), slides: DIAGONAL.map(flip) };
      case "S":
      case "N":
      case "L":
      case "P":
        return { steps: GOLD.map(flip), slides: [] };
      default:
        throw new Error(`piece type ${piece.type} cannot be promoted`);
    }
  }

  switch (piece.type) {
    case "K":
      return { steps: KING.map(flip), slides: [] };
    case "G":
      return { steps: GOLD.map(flip), slides: [] };
    case "S":
      return { steps: SILVER.map(flip), slides: [] };
    case "N":
      return { steps: KNIGHT.map(flip), slides: [] };
    case "L":
      return { steps: [], slides: [{ df: 0, dr: -1 * d }] };
    case "P":
      return { steps: [{ df: 0, dr: -1 * d }], slides: [] };
    case "R":
      return { steps: [], slides: ORTHOGONAL.map(flip) };
    case "B":
      return { steps: [], slides: DIAGONAL.map(flip) };
  }
}

export const PROMOTABLE_TYPES: readonly PromotableType[] = ["R", "B", "S", "N", "L", "P"];

export function canPromote(type: PieceType): boolean {
  return (PROMOTABLE_TYPES as readonly string[]).includes(type);
}

/** Promoted pieces collapse to their base type when captured. */
export function baseType(piece: Piece): PieceType {
  return piece.type;
}

/** Kanji shown on the piece face. */
export function kanjiOf(piece: Piece): string {
  const table: Record<string, string> = {
    K: piece.color === "sente" ? "玉" : "王",
    R: "飛",
    B: "角",
    G: "金",
    S: "銀",
    N: "桂",
    L: "香",
    P: "歩",
  };
  const promotedTable: Record<string, string> = {
    R: "龍",
    B: "馬",
    S: "全",
    N: "圭",
    L: "杏",
    P: "と",
  };
  return piece.promoted ? promotedTable[piece.type] : table[piece.type];
}

export function makePiece(type: PieceType, color: Color, promoted = false): Piece {
  return { type, color, promoted };
}

/**
 * Path to the CC0 piece image for a piece. The gote asset set is already
 * drawn rotated 180 degrees, so callers must not rotate it in CSS.
 * Sente's king uses the 玉 variant (king2); gote's uses the 王 variant.
 */
export function pieceImage(piece: Piece): string {
  const prefix = piece.color === "sente" ? "sente_" : "gote_";
  const base = "/3x3-shogi-gui-test/pieces/";
  // Asset version busts cached copies when the image set is swapped.
  const version = "?v=3";
  if (piece.type === "K") {
    return `${base}${prefix}${piece.color === "sente" ? "king2" : "king"}.png${version}`;
  }
  const promotedNames: Partial<Record<PieceType, string>> = {
    R: "dragon",
    B: "horse",
    S: "prom_silver",
    N: "prom_knight",
    L: "prom_lance",
    P: "prom_pawn",
  };
  const names: Record<PieceType, string> = {
    K: "king",
    R: "rook",
    B: "bishop",
    G: "gold",
    S: "silver",
    N: "knight",
    L: "lance",
    P: "pawn",
  };
  const name = piece.promoted
    ? (promotedNames[piece.type] ?? names[piece.type])
    : names[piece.type];
  return `${base}${prefix}${name}.png${version}`;
}

/** Honshogi per-side piece counts. */
export const HONSHOGI_COUNTS: Record<PieceType, number> = {
  K: 1,
  R: 1,
  B: 1,
  G: 2,
  S: 2,
  N: 2,
  L: 2,
  P: 9,
};

/** Honshogi totals across both sides, used by the position editor. */
export const HONSHOGI_TOTALS: Record<PieceType, number> = {
  K: 2,
  R: 2,
  B: 2,
  G: 4,
  S: 4,
  N: 4,
  L: 4,
  P: 18,
};

/** Equal-or-shorter than a given square (helper for tests). */
export function squareKey(square: Square): string {
  return `${square.file}${square.rank}`;
}
