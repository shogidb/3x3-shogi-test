/**
 * Initial-position editor rules.
 *
 * Piece availability follows the total number of each piece type in a
 * full honshogi set (both sides combined): 8 piece types with per-side
 * counts doubled, so e.g. up to 2 rooks or 4 golds may appear anywhere
 * in the position, split freely between the two sides, the board, and
 * their hands. Kings are the exception: exactly one per side, on the
 * board only.
 */

import { HONSHOGI_TOTALS } from "./pieces";
import type { Board, Color, Hands, PieceType, Square } from "./types";

/** Number of pieces of `type` currently on the board and in both hands. */
export function editorUsed(board: Board, hands: Hands, type: PieceType): number {
  let total = 0;
  for (const row of board) {
    for (const piece of row) {
      if (piece && piece.type === type) total += 1;
    }
  }
  if (type !== "K") {
    total += hands.black[type] + hands.white[type];
  }
  return total;
}

export function pieceLimit(type: PieceType): number {
  return HONSHOGI_TOTALS[type];
}

/** Error message if placing `type` of `color` at `square` is not allowed. */
export function canPlaceOnBoard(
  board: Board,
  hands: Hands,
  color: Color,
  type: PieceType,
  square: Square,
): string | null {
  const existing = board[square.rank - 1][square.file - 1];
  // Tapping an identical piece removes it.
  if (existing && existing.type === type && existing.color === color) {
    return null;
  }
  if (
    type === "K" &&
    board.flat().some((piece) => piece && piece.type === "K" && piece.color === color)
  ) {
    return "Each side may have at most one king.";
  }
  const replacingSameType = existing !== null && existing.type === type;
  const used = editorUsed(board, hands, type) - (replacingSameType ? 1 : 0);
  if (used >= pieceLimit(type)) {
    return `At most ${pieceLimit(type)} ${type} in the whole position.`;
  }
  return null;
}

/** Error message if adding `type` to `color`'s hand is not allowed. */
export function canAddToHand(
  board: Board,
  hands: Hands,
  type: PieceType,
): string | null {
  if (type === "K") {
    return "Kings cannot be placed in hand.";
  }
  if (editorUsed(board, hands, type) >= pieceLimit(type)) {
    return `At most ${pieceLimit(type)} ${type} in the whole position.`;
  }
  return null;
}
