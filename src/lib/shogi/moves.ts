/**
 * Fully legal move generation for 3x3 shogi.
 *
 * Filtering rules (all mandatory, matching honshogi):
 * - No move may leave the mover's king in check (or expose it to the
 *   enemy king).
 * - Pawn drops onto a file already holding an unpromoted pawn of the same
 *   color are forbidden (nifu).
 * - Pawn drops that deliver immediate checkmate are forbidden
 *   (uchifuzume). Mate detection recurses through the opponent's own
 *   legal moves; termination is guaranteed because drops consume empty
 *   squares and the board has at most nine squares.
 * - Drops that would strand a piece on a square with no legal
 *   destination (ikidokoronai) are forbidden: pawn and lance on the
 *   far rank, knight on the two far ranks.
 * - Promotion is optional when a move starts or ends inside the
 *   promotion zone, and forced when a pawn or lance lands on the far rank
 *   or a knight lands on the far two ranks.
 */

import {
  type Color,
  type DropMove,
  type Move,
  type PieceType,
  type Position,
  type Square,
  FILES,
  inBoard,
  other,
  promotionZoneRank,
  RANKS,
} from "./types";
import { canPromote, movementOf } from "./pieces";
import {
  applyMove,
  findKing,
  handOf,
  isInCheck,
  isSquareAttackedBy,
  pieceAt,
  undoMove,
} from "./position";

/** Pseudo-legal board moves (movement rules only, no king safety). */
function boardMovesForPiece(
  position: Position,
  from: Square,
): Move[] {
  const piece = pieceAt(position, from);
  if (!piece || piece.color !== position.turn) return [];
  const moves: Move[] = [];
  const { steps, slides } = movementOf(piece);

  const push = (to: Square) => {
    const target = pieceAt(position, to);
    if (target && target.color === piece!.color) return;
    const zone = promotionZoneRank(piece!.color);
    const promotable = canPromote(piece!.type) && !piece!.promoted;
    const zoneInvolved = from.rank === zone || to.rank === zone;
    // Forced promotion: the unpromoted form would be dead on `to`.
    const forced =
      promotable &&
      ((piece!.type === "P" || piece!.type === "L") && to.rank === zone ||
        (piece!.type === "N" &&
          (piece!.color === "black" ? to.rank <= 2 : to.rank >= 2)));
    if (promotable && zoneInvolved) {
      if (forced) {
        moves.push({ kind: "move", from, to, promote: true, forcedPromotion: true });
      } else {
        moves.push({ kind: "move", from, to, promote: false, forcedPromotion: false });
        moves.push({ kind: "move", from, to, promote: true, forcedPromotion: false });
      }
    } else {
      moves.push({ kind: "move", from, to, promote: false, forcedPromotion: false });
    }
  };

  for (const delta of steps) {
    const to = { file: from.file + delta.df, rank: from.rank + delta.dr };
    if (inBoard(to.file, to.rank)) push(to);
  }
  for (const delta of slides) {
    let to = { file: from.file + delta.df, rank: from.rank + delta.dr };
    while (inBoard(to.file, to.rank)) {
      push(to);
      if (pieceAt(position, to)) break;
      to = { file: to.file + delta.df, rank: to.rank + delta.dr };
    }
  }
  return moves;
}

/** Squares with no legal destination for a drop of `type` by `color`. */
function isDeadDrop(color: Color, type: Exclude<PieceType, "K">, square: Square): boolean {
  const zone = promotionZoneRank(color);
  if (type === "P" || type === "L") return square.rank === zone;
  if (type === "N") {
    return color === "black" ? square.rank <= 2 : square.rank >= 2;
  }
  return false;
}

/** Would this pawn drop deliver immediate checkmate (uchifuzume)? */
function isUchifuzume(position: Position, drop: DropMove): boolean {
  const undo = applyMove(position, drop);
  const mated = isInCheck(position, position.turn) && !hasAnyLegalMove(position, 0);
  undoMove(position, undo);
  return mated;
}

/**
 * Does the side to move have at least one legal move? `dropDepth` bounds
 * the uchifuzume recursion; each nested pawn drop consumes an empty
 * square, so recursion is finite anyway.
 */
function hasAnyLegalMove(position: Position, dropDepth: number): boolean {
  const moves = generateMoves(position, dropDepth);
  return moves.length > 0;
}

/**
 * Legal moves for the side to move. When `dropDepth` is above zero the
 * function is running inside a mate check; the board then contains a
 * just-dropped pawn and the recursion is bounded by empty squares.
 */
export function generateMoves(position: Position, dropDepth = 0): Move[] {
  const moves: Move[] = [];
  const turn = position.turn;

  for (let rank = 1; rank <= RANKS; rank += 1) {
    for (let file = 1; file <= FILES; file += 1) {
      moves.push(...boardMovesForPiece(position, { file, rank }));
    }
  }

  const hand = handOf(position, turn);
  const handTypes = (Object.keys(hand) as Array<Exclude<PieceType, "K">>).filter(
    (type) => hand[type] > 0,
  );
  for (const type of handTypes) {
    for (let rank = 1; rank <= RANKS; rank += 1) {
      for (let file = 1; file <= FILES; file += 1) {
        const square = { file, rank };
        if (pieceAt(position, square)) continue;
        if (isDeadDrop(turn, type, square)) continue;
        if (type === "P") {
          // Nifu: an unpromoted pawn of the same color on the file.
          let blocked = false;
          for (let r = 1; r <= RANKS; r += 1) {
            const piece = pieceAt(position, { file, rank: r });
            if (piece && piece.color === turn && piece.type === "P" && !piece.promoted) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue;
          const drop: DropMove = { kind: "drop", pieceType: "P", to: square };
          if (dropDepth < 4 && isUchifuzume(position, drop)) continue;
        }
        moves.push({ kind: "drop", pieceType: type, to: square });
      }
    }
  }

  // King safety: keep only moves that leave the mover's king unattacked.
  // The king square is recomputed after each move so that king moves are
  // handled correctly. Kingless custom positions skip this filter.
  const legal: Move[] = [];
  const king = findKing(position, turn);
  for (const move of moves) {
    if (king) {
      const undo = applyMove(position, move);
      const kingSquare = findKing(position, turn);
      const safe = !kingSquare || !isSquareAttackedBy(position, kingSquare, other(turn));
      undoMove(position, undo);
      if (!safe) continue;
    }
    legal.push(move);
  }
  return legal;
}

/** Is the side to move in check with no legal move (checkmate)? */
export function isCheckmate(position: Position): boolean {
  return isInCheck(position, position.turn) && !hasAnyLegalMove(position, 0);
}

/** No legal move while not in check (stalemate; a loss in shogi). */
export function isStalemate(position: Position): boolean {
  return !isInCheck(position, position.turn) && !hasAnyLegalMove(position, 0);
}

export { applyMove, undoMove };
