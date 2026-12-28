/**
 * Legal-filter fixtures: check evasions, nifu, uchifuzume, dead drops,
 * forced promotion, and promotion choice.
 *
 * Board strings: three rows of exactly three characters, top to bottom
 * (rank a to c); each row reads file 1 to 3 left to right. "." is empty,
 * uppercase is sente, lowercase is gote. Hand specs use SFEN-like counts.
 */

import { describe, expect, it } from "vitest";
import type { Move, PieceType, Position } from "./types";
import { generateMoves } from "./moves";
import { emptyBoard, emptyHand } from "./position";

function positionFrom(
  rows: string,
  turn: "b" | "w",
  senteHand = "",
  goteHand = "",
): Position {
  const pieceRows = rows.split("/");
  if (pieceRows.length !== 3 || pieceRows.some((row) => row.length !== 3)) {
    throw new Error(`bad board string: ${rows}`);
  }
  const board = emptyBoard();
  pieceRows.forEach((row, rowIndex) => {
    [...row].forEach((char, columnIndex) => {
      if (char === ".") return;
      const color = char === char.toUpperCase() ? "sente" : "gote";
      board[rowIndex][columnIndex] = {
        type: char.toUpperCase() as PieceType,
        color,
        promoted: false,
      };
    });
  });
  const hand = (spec: string) => {
    const result = emptyHand();
    let count = 1;
    for (const char of spec) {
      if (/[1-9]/.test(char)) {
        count = Number(char);
        continue;
      }
      result[char.toUpperCase() as Exclude<PieceType, "K">] += count;
      count = 1;
    }
    return result;
  };
  return {
    board,
    hands: { sente: hand(senteHand), gote: hand(goteHand) },
    turn: turn === "b" ? "sente" : "gote",
  };
}

/** Square notation helper: "2b" = file 2, rank b. */
function sq(notation: string): { file: number; rank: number } {
  return { file: Number(notation[0]), rank: notation.charCodeAt(1) - 96 };
}

function from(notation: string): string {
  return notation.slice(0, 2);
}

function keys(moves: Move[]): Set<string> {
  return new Set(
    moves.map((move) =>
      move.kind === "drop"
        ? `${move.pieceType}*${notationOf(move.to)}`
        : `${from(notationOf(move.from))}>${notationOf(move.to)}${move.promote ? "+" : ""}`,
    ),
  );
}

function notationOf(square: { file: number; rank: number }): string {
  return `${square.file}${String.fromCharCode(96 + square.rank)}`;
}

describe("legal filters", () => {
  it("generates only evasions when in check", () => {
    // Gote rook 2a checks the sente king 2c along the file. Sente has a
    // king 2c and a gold 1b.
    const position = positionFrom(".rk/G../.K.", "b");
    const moves = keys(generateMoves(position));
    // K 2c->2b stays checked; K 2c->3b faces the gote king; the gold can
    // capture the rook or block at 2b; other gold moves ignore the check.
    expect(moves).toEqual(new Set(["2c>3c", "2c>1c", "1b>2a", "1b>2b"]));
  });

  it("forbids nifu (a second pawn on a file with an own pawn)", () => {
    // Sente pawn on 2c, another pawn in hand; gote king 1a, sente king 3c.
    const position = positionFrom("k../.../.PK", "b", "P");
    const moves = keys(generateMoves(position));
    expect(moves.has("P*2a")).toBe(false);
    expect(moves.has("P*2b")).toBe(false);
    expect(moves.has("P*1b")).toBe(true);
    expect(moves.has("P*3b")).toBe(true);
    expect(moves.has("P*1c")).toBe(true);
  });

  it("forbids uchifuzume (a pawn drop that checkmates)", () => {
    // Gote king 1a; sente silver 2c defends 1b; sente gold 3b covers
    // 2a/2b/3a; sente king 3c. Dropping a pawn at 1b checks and leaves the
    // king no escape: forbidden. Gote is not in check before the drop.
    const position = positionFrom("k../..G/.SK", "b", "P");
    const moves = keys(generateMoves(position));
    expect(moves.has("P*1b")).toBe(false);
    expect(moves.has("P*1c")).toBe(true);
    expect(moves.has("P*2b")).toBe(true);
  });

  it("allows a checking pawn drop that is not mate", () => {
    // After P*1b the king simply captures the undefended pawn.
    const position = positionFrom("k../.../..K", "b", "P");
    const moves = keys(generateMoves(position));
    expect(moves.has("P*1b")).toBe(true);
  });

  it("forbids dead drops: pawn and lance on the far rank, knight on the two far ranks", () => {
    const position = positionFrom("k../.../K..", "b", "P2L2N2");
    const moves = keys(generateMoves(position));
    for (const square of ["1a", "2a", "3a"]) {
      expect(moves.has(`P*${square}`)).toBe(false);
      expect(moves.has(`L*${square}`)).toBe(false);
      expect(moves.has(`N*${square}`)).toBe(false);
      expect(moves.has(`N*${square[0]}b`)).toBe(false);
    }
    expect(moves.has("P*1b")).toBe(true);
    expect(moves.has("L*1b")).toBe(true);
    expect(moves.has("N*3c")).toBe(true);

    // Gote mirror: the far ranks for gote are c and b.
    const gote = positionFrom("K../.../k..", "w", "", "P2L2N2");
    const goteMoves = keys(generateMoves(gote));
    for (const square of ["1c", "2c", "3c"]) {
      expect(goteMoves.has(`P*${square}`)).toBe(false);
      expect(goteMoves.has(`L*${square}`)).toBe(false);
      expect(goteMoves.has(`N*${square}`)).toBe(false);
      expect(goteMoves.has(`N*${square[0]}b`)).toBe(false);
    }
    expect(goteMoves.has("N*2a")).toBe(true);
  });

  it("forces promotion for pawn, lance, and knight entering the far rank", () => {
    const pawn = positionFrom("k../.P./..K", "b");
    const pawnMoves = keys(generateMoves(pawn));
    expect(pawnMoves.has("2b>2a+")).toBe(true);
    expect(pawnMoves.has("2b>2a")).toBe(false);

    const lance = positionFrom("k../..L/..K", "b");
    const lanceMoves = keys(generateMoves(lance));
    expect(lanceMoves.has("3b>3a+")).toBe(true);
    expect(lanceMoves.has("3b>3a")).toBe(false);

    // The knight only reaches rank a, where its unpromoted form would be
    // dead, so every knight move promotes.
    const knight = positionFrom("k../.../.NK", "b");
    const knightMoves = keys(generateMoves(knight));
    expect(knightMoves.has("2c>1a+")).toBe(true);
    expect(knightMoves.has("2c>1a")).toBe(false);
    expect(knightMoves.has("2c>3a+")).toBe(true);
    expect(knightMoves.has("2c>3a")).toBe(false);
  });

  it("offers both promotion choices in the zone and none for gold", () => {
    // Sente silver 2b -> 2a enters the zone: both choices exist. Gote
    // king sits at 3b, out of every silver line; sente king 1c.
    const silver = positionFrom(".../.Sk/K..", "b");
    const silverMoves = keys(generateMoves(silver));
    expect(silverMoves.has("2b>2a")).toBe(true);
    expect(silverMoves.has("2b>2a+")).toBe(true);
    expect(silverMoves.has("2b>1a")).toBe(true);
    expect(silverMoves.has("2b>1a+")).toBe(true);

    // A gold in the zone moves within it with a single move, never "+"
    // (gold and king never promote).
    const gold = positionFrom("K.k/.../..g", "w");
    const goldMoves = keys(generateMoves(gold));
    expect(goldMoves.has("3c>3b")).toBe(true);
    expect(goldMoves.has("3c>3b+")).toBe(false);
  });
});
