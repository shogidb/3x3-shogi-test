/**
 * Core types for 3x3 shogi.
 *
 * Board coordinates follow shogi conventions:
 * - file 1 is the rightmost column, file 3 the leftmost (as seen by Black).
 * - rank 1 is the top row (White's camp / Black's promotion zone),
 *   rank 3 is the bottom row (Black's camp / White's promotion zone).
 *
 * "Black" (sente) moves first and advances toward rank 1.
 * Documents and comments in this repository are in English.
 */

export type Color = "black" | "white";

/** All piece types that exist in honshogi. */
export type PieceType = "K" | "R" | "B" | "G" | "S" | "N" | "L" | "P";

/** Piece types that can promote (everything except king and gold). */
export type PromotableType = "R" | "B" | "S" | "N" | "L" | "P";

export interface Piece {
  type: PieceType;
  color: Color;
  promoted: boolean;
}

export interface Square {
  file: number; // 1..3
  rank: number; // 1..3
}

/** board[rank - 1][file - 1]; rank 1 is the top row. */
export type Board = (Piece | null)[][];

export type Hand = Record<Exclude<PieceType, "K">, number>;

export interface Hands {
  black: Hand;
  white: Hand;
}

export interface Position {
  board: Board;
  hands: Hands;
  turn: Color;
}

/** A move of a board piece. `promote` is true only when allowed. */
export interface BoardMove {
  kind: "move";
  from: Square;
  to: Square;
  promote: boolean;
  /** True when the promotion decision is forced by the rules. */
  forcedPromotion: boolean;
  captured?: Piece;
}

/** A drop of a hand piece onto an empty square. */
export interface DropMove {
  kind: "drop";
  pieceType: Exclude<PieceType, "K">;
  to: Square;
}

export type Move = BoardMove | DropMove;

export const FILES = 3;
export const RANKS = 3;

/** Rank 1 for black, rank 3 for white: the single-rank promotion zone. */
export function promotionZoneRank(color: Color): number {
  return color === "black" ? 1 : 3;
}

/** The rank the color moves toward. */
export function forwardRank(color: Color): number {
  return color === "black" ? 1 : 3;
}

/** Rank delta for one step "forward" for the color. */
export function forwardStep(color: Color): number {
  return color === "black" ? -1 : 1;
}

export function inBoard(file: number, rank: number): boolean {
  return file >= 1 && file <= FILES && rank >= 1 && rank <= RANKS;
}

export function sameSquare(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

export function other(color: Color): Color {
  return color === "black" ? "white" : "black";
}
