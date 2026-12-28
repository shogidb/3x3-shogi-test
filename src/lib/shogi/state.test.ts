/**
 * State transition fixtures: move/capture/drop/promotion effects and
 * exact undo restoration.
 */

import { describe, expect, it } from "vitest";
import type { Move, Position } from "./types";
import { applyMove, clonePosition, emptyBoard, emptyHand, undoMove } from "./position";
import { generateMoves } from "./moves";

function positionFrom(
  rows: string,
  turn: "sente" | "gote",
  senteHand = "",
  goteHand = "",
): Position {
  const board = emptyBoard();
  rows.split("/").forEach((row, rowIndex) => {
    [...row].forEach((char, columnIndex) => {
      if (char === ".") return;
      board[rowIndex][columnIndex] = {
        type: char.toUpperCase() as "P",
        color: char === char.toUpperCase() ? "sente" : "gote",
        promoted: false,
      };
    });
  });
  const hand = (spec: string) => {
    const result = emptyHand();
    for (const char of spec) {
      if (/[1-9]/.test(char)) continue;
      result[char.toUpperCase() as "P"] += 1;
    }
    return result;
  };
  return { board, hands: { sente: hand(senteHand), gote: hand(goteHand) }, turn };
}

function sq(notation: string): { file: number; rank: number } {
  return { file: Number(notation[0]), rank: notation.charCodeAt(1) - 96 };
}

function boardMove(from: string, to: string, promote = false): Move {
  return { kind: "move", from: sq(from), to: sq(to), promote, forcedPromotion: false };
}

function drop(pieceType: "R" | "B" | "G" | "S" | "N" | "L" | "P", to: string): Move {
  return { kind: "drop", pieceType, to: sq(to) };
}

describe("state transitions", () => {
  it("moves a piece and undoes exactly", () => {
    const before = positionFrom("k../.../K.G", "sente");
    const work = clonePosition(before);
    const undo = applyMove(work, boardMove("3c", "2b"));
    expect(work.turn).toBe("gote");
    undoMove(work, undo);
    expect(work).toEqual(before);
  });

  it("captures into the hand as the base type and undoes exactly", () => {
    // Sente rook 2b captures a gote silver on 2a.
    const before = positionFrom(".s./.R./.Kk", "sente");
    const work = clonePosition(before);
    expect(work.hands.sente.S).toBe(0);
    const undo = applyMove(work, boardMove("2b", "2a"));
    expect(pieceAt2(work, "2a")).toEqual({ type: "R", color: "sente", promoted: false });
    expect(work.hands.sente.S).toBe(1);
    expect(pieceAt2(work, "2b")).toBeNull();
    undoMove(work, undo);
    expect(work).toEqual(before);

    // A promoted captured piece collapses to its base type in the hand.
    const promotedBefore = clonePosition(before);
    promotedBefore.board[0][1] = { type: "S", color: "gote", promoted: true };
    const promotedWork = clonePosition(promotedBefore);
    const promotedUndo = applyMove(promotedWork, boardMove("2b", "2a"));
    void promotedUndo;
    expect(promotedWork.hands.sente.S).toBe(1);
    undoMove(promotedWork, promotedUndo);
    expect(promotedWork).toEqual(promotedBefore);
  });

  it("drops from the hand and undoes exactly", () => {
    const before = positionFrom("k../.../K..", "sente", "S");
    const work = clonePosition(before);
    const undo = applyMove(work, drop("S", "2b"));
    expect(pieceAt2(work, "2b")).toEqual({ type: "S", color: "sente", promoted: false });
    expect(work.hands.sente.S).toBe(0);
    undoMove(work, undo);
    expect(work).toEqual(before);
  });

  it("promotes on request and reverts on undo", () => {
    // Sente silver on 1a moves within/leaves the zone; promotion is the
    // mover's choice, so force the promoting variant directly.
    const before = positionFrom("S../.../K.k", "sente");
    const work = clonePosition(before);
    const undo = applyMove(work, boardMove("1a", "2b", true));
    expect(pieceAt2(work, "2b")).toEqual({ type: "S", color: "sente", promoted: true });
    undoMove(work, undo);
    expect(work).toEqual(before);
  });

  it("generates both promotion choices for a silver entering the zone", () => {
    const position = positionFrom(".../.Sk/K..", "sente");
    const moves = generateMoves(position).filter(
      (move) => move.kind === "move" && move.from.file === 2 && move.from.rank === 2,
    );
    expect(moves.some((move) => move.kind === "move" && move.to.rank === 1 && !move.promote)).toBe(true);
    expect(moves.some((move) => move.kind === "move" && move.to.rank === 1 && move.promote)).toBe(true);
  });
});

function pieceAt2(position: Position, notation: string) {
  const square = sq(notation);
  return position.board[square.rank - 1][square.file - 1];
}
