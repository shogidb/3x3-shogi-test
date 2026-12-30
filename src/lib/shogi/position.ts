/**
 * Position helpers: construction, attack detection, move application with
 * undo information, and repetition keys for sennichite.
 */

import {
  type Board,
  type Color,
  type Hand,
  type Move,
  type Piece,
  type PieceType,
  type Position,
  type Square,
  FILES,
  forwardStep,
  inBoard,
  other,
  promotionZoneRank,
  RANKS,
} from "./types";
import { movementOf } from "./pieces";

export function emptyHand(): Hand {
  return { R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0 };
}

export function emptyBoard(): Board {
  return Array.from({ length: RANKS }, () => Array.from({ length: FILES }, () => null));
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

export function clonePosition(position: Position): Position {
  return {
    board: cloneBoard(position.board),
    hands: {
      sente: { ...position.hands.sente },
      gote: { ...position.hands.gote },
    },
    turn: position.turn,
  };
}

/**
 * Does the position hold exactly the 3三将棋 (SSPP) piece inventory,
 * counting board and both hands, ignoring placement and side to move?
 * Promotions and captures do not change a type's total count.
 */
export function isSanSanSetup(position: Position): boolean {
  const counts: Record<Color, Record<PieceType, number>> = {
    sente: { K: 0, R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0 },
    gote: { K: 0, R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0 },
  };
  for (const row of position.board) {
    for (const piece of row) {
      if (piece) counts[piece.color][piece.type] += 1;
    }
  }
  for (const color of ["sente", "gote"] as const) {
    for (const type of ["R", "B", "G", "S", "N", "L", "P"] as const) {
      counts[color][type] += position.hands[color][type];
    }
  }
  return (["sente", "gote"] as const).every((color) => {
    const c = counts[color];
    return (
      c.K === 1 &&
      c.S === 1 &&
      c.P === 1 &&
      c.R === 0 &&
      c.B === 0 &&
      c.G === 0 &&
      c.N === 0 &&
      c.L === 0
    );
  });
}

export function pieceAt(position: Position, square: Square): Piece | null {
  return position.board[square.rank - 1][square.file - 1];
}

export function handOf(position: Position, color: Color): Hand {
  return color === "sente" ? position.hands.sente : position.hands.gote;
}

/**
 * The app's default initial position. 3x3 shogi has no official starting
 * setup: any position within honshogi piece types and counts is allowed.
 * This default follows the classic 3san-shogi setup (only the two kings on
 * the board, one silver and one pawn in hand for each side) and is just one
 * possible subset. In the standard diagram Sente's king sits at the
 * bottom-left corner (file 3, rank 3) and Gote's at the diagonally
 * opposite top-right (file 1, rank 1).
 */
export function initialPosition(): Position {
  const board = emptyBoard();
  board[2][2] = { type: "K", color: "sente", promoted: false }; // file 3, rank 3
  board[0][0] = { type: "K", color: "gote", promoted: false }; // file 1, rank 1
  return {
    board,
    hands: {
      sente: { R: 0, B: 0, G: 0, S: 1, N: 0, L: 0, P: 1 },
      gote: { R: 0, B: 0, G: 0, S: 1, N: 0, L: 0, P: 1 },
    },
    turn: "sente",
  };
}

export function findKing(position: Position, color: Color): Square | null {
  for (let rank = 1; rank <= RANKS; rank += 1) {
    for (let file = 1; file <= FILES; file += 1) {
      const piece = position.board[rank - 1][file - 1];
      if (piece && piece.type === "K" && piece.color === color) {
        return { file, rank };
      }
    }
  }
  return null;
}

/** Does the color's piece set attack the given square? */
export function isSquareAttackedBy(
  position: Position,
  square: Square,
  color: Color,
): boolean {
  for (let rank = 1; rank <= RANKS; rank += 1) {
    for (let file = 1; file <= FILES; file += 1) {
      const piece = position.board[rank - 1][file - 1];
      if (!piece || piece.color !== color) continue;
      if (attacksFrom(position, { file, rank }, square)) {
        return true;
      }
    }
  }
  return false;
}

/** Can the piece on `from` capture a piece on `target` (movement only)? */
function attacksFrom(position: Position, from: Square, target: Square): boolean {
  const piece = pieceAt(position, from);
  if (!piece) return false;
  if (from.file === target.file && from.rank === target.rank) return false;
  const { steps, slides } = movementOf(piece);
  for (const delta of steps) {
    const file = from.file + delta.df;
    const rank = from.rank + delta.dr;
    if (file === target.file && rank === target.rank && inBoard(file, rank)) {
      return true;
    }
  }
  for (const delta of slides) {
    let file = from.file + delta.df;
    let rank = from.rank + delta.dr;
    while (inBoard(file, rank)) {
      if (file === target.file && rank === target.rank) return true;
      if (pieceAt(position, { file, rank })) break;
      file += delta.df;
      rank += delta.dr;
    }
  }
  return false;
}

export function isInCheck(position: Position, color: Color): boolean {
  const king = findKing(position, color);
  if (!king) return false;
  return isSquareAttackedBy(position, king, other(color));
}

export interface UndoInfo {
  move: Move;
  captured: Piece | null;
  /** Hand piece removed from the mover's hand (drops only). */
  droppedFromHand: PieceType | null;
  previousTurn: Color;
}

/** Apply a move and return undo information. The move must be legal. */
export function applyMove(position: Position, move: Move): UndoInfo {
  const turn = position.turn;
  const previousTurn = turn;
  if (move.kind === "drop") {
    position.board[move.to.rank - 1][move.to.file - 1] = {
      type: move.pieceType,
      color: turn,
      promoted: false,
    };
    handOf(position, turn)[move.pieceType] -= 1;
    position.turn = other(turn);
    return { move, captured: null, droppedFromHand: move.pieceType, previousTurn };
  }

  const piece = pieceAt(position, move.from);
  if (!piece) throw new Error("no piece on source square");
  const captured = pieceAt(position, move.to);
  const movedPiece: Piece = { ...piece, promoted: move.promote ? true : piece.promoted };
  position.board[move.to.rank - 1][move.to.file - 1] = movedPiece;
  position.board[move.from.rank - 1][move.from.file - 1] = null;
  if (captured) {
    // Kings are never captured in legal play; guard the hand type anyway.
    if (captured.type !== "K") {
      handOf(position, turn)[captured.type] += 1;
    }
  }
  position.turn = other(turn);
  return { move, captured, droppedFromHand: null, previousTurn };
}

export function undoMove(position: Position, undo: UndoInfo): void {
  position.turn = undo.previousTurn;
  const move = undo.move;
  if (move.kind === "drop") {
    position.board[move.to.rank - 1][move.to.file - 1] = null;
    handOf(position, undo.previousTurn)[move.pieceType] += 1;
    return;
  }
  const movedPiece = pieceAt(position, move.to);
  if (!movedPiece) throw new Error("undo: no piece on destination square");
  // A promoting move reverts to the unpromoted form; otherwise the piece
  // keeps its promotion state from before the move.
  const restored: Piece = { ...movedPiece, promoted: move.promote ? false : movedPiece.promoted };
  position.board[move.from.rank - 1][move.from.file - 1] = restored;
  position.board[move.to.rank - 1][move.to.file - 1] = null;
  if (undo.captured) {
    position.board[move.to.rank - 1][move.to.file - 1] = { ...undo.captured };
    if (undo.captured.type !== "K") {
      handOf(position, undo.previousTurn)[undo.captured.type] -= 1;
    }
  }
}

/**
 * Repetition key: board, hands, and side to move. The move counter is not
 * part of repetition in shogi.
 */
export function repetitionKey(position: Position): string {
  const boardPart = position.board
    .map((row) =>
      row
        .map((piece) => {
          if (!piece) return ".";
          const letter = piece.type;
          const promotedMark = piece.promoted ? "+" : "";
          return piece.color === "sente" ? promotedMark + letter : promotedMark + letter.toLowerCase();
        })
        .join(""),
    )
    .join("/");
  const handPart =
    serializeHand(position.hands.sente) + "-" + serializeHand(position.hands.gote);
  return `${boardPart} ${position.turn[0]} ${handPart}`;
}

function serializeHand(hand: Hand): string {
  const order: Array<Exclude<PieceType, "K">> = ["R", "B", "G", "S", "N", "L", "P"];
  let result = "";
  for (const type of order) {
    if (hand[type] > 0) {
      result += hand[type] === 1 ? type : `${hand[type]}${type}`;
    }
  }
  return result || "-";
}

/** Is the square inside the mover's promotion zone after a move to `to`? */
export function entersOrInPromotionZone(color: Color, from: Square, to: Square): boolean {
  const zone = promotionZoneRank(color);
  return from.rank === zone || to.rank === zone;
}

/** Would the piece have no legal moves left on this square (dead piece)? */
export function isDeadSquare(type: PieceType, color: Color, square: Square): boolean {
  const step = forwardStep(color);
  const ahead = square.rank + step;
  switch (type) {
    case "P":
    case "L":
      return !inBoard(square.file, ahead);
    case "N": {
      // A knight only ever moves two ranks forward; dead when both landing
      // squares are off the board.
      const two = square.rank + 2 * step;
      return !inBoard(square.file - 1, two) && !inBoard(square.file + 1, two);
    }
    default:
      return false;
  }
}
