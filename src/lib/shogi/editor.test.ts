/**
 * Position editor count fixtures: both sides share the honshogi total of
 * each piece type across the board and both hands.
 */

import { describe, expect, it } from "vitest";
import type { Board, Hands, PieceType } from "./types";
import { emptyBoard, emptyHand } from "./position";
import { HONSHOGI_TOTALS } from "./pieces";
import { canAddToHand, canPlaceOnBoard, editorUsed, pieceLimit } from "./editor";

function hands(black: Partial<Hands["black"]> = {}, white: Partial<Hands["white"]> = {}): Hands {
  return {
    black: { ...emptyHand(), ...black },
    white: { ...emptyHand(), ...white },
  };
}

function place(board: Board, file: number, rank: number, type: PieceType, color: "black" | "white") {
  board[rank - 1][file - 1] = { type, color, promoted: false };
}

describe("position editor counts", () => {
  it("uses honshogi totals across both sides", () => {
    expect(HONSHOGI_TOTALS).toEqual({ K: 2, R: 2, B: 2, G: 4, S: 4, N: 4, L: 4, P: 18 });
    for (const type of Object.keys(HONSHOGI_TOTALS) as PieceType[]) {
      expect(pieceLimit(type)).toBe(HONSHOGI_TOTALS[type]);
    }
  });

  it("allows one side two rooks when the other uses none", () => {
    const board = emptyBoard();
    const h = hands();
    place(board, 1, 3, "R", "black");
    expect(canPlaceOnBoard(board, h, "black", "R", { file: 2, rank: 3 })).toBeNull();
    place(board, 2, 3, "R", "black");
    expect(canPlaceOnBoard(board, h, "black", "R", { file: 3, rank: 3 })).toContain("At most 2 R");
    expect(canPlaceOnBoard(board, h, "white", "R", { file: 1, rank: 1 })).toContain("At most 2 R");
  });

  it("limits gold to four in the whole position, including hands", () => {
    const board = emptyBoard();
    const h = hands({ G: 1 }, { G: 1 });
    place(board, 1, 3, "G", "black");
    place(board, 3, 1, "G", "white");
    expect(editorUsed(board, h, "G")).toBe(4);
    expect(canAddToHand(board, h, "G")).toContain("At most 4 G");
    expect(canPlaceOnBoard(board, h, "black", "G", { file: 2, rank: 2 })).toContain("At most 4 G");
    // Removing one from a hand frees the slot.
    h.black.G = 0;
    expect(canAddToHand(board, h, "G")).toBeNull();
    expect(canPlaceOnBoard(board, h, "black", "G", { file: 2, rank: 2 })).toBeNull();
  });

  it("allows placing pieces into either side's hand within the total", () => {
    const board = emptyBoard();
    const h = hands();
    place(board, 1, 3, "P", "black");
    expect(canAddToHand(board, h, "P")).toBeNull();
    h.white.P = 17;
    expect(editorUsed(board, h, "P")).toBe(18);
    expect(canAddToHand(board, h, "P")).toContain("At most 18 P");
    expect(canPlaceOnBoard(board, h, "white", "P", { file: 1, rank: 1 })).toContain("At most 18 P");
  });

  it("keeps kings to one per side on the board only", () => {
    const board = emptyBoard();
    const h = hands();
    place(board, 3, 3, "K", "black");
    place(board, 1, 1, "K", "white");
    expect(canPlaceOnBoard(board, h, "black", "K", { file: 2, rank: 2 })).toContain("at most one king");
    expect(canAddToHand(board, h, "K")).toContain("cannot be placed in hand");
  });

  it("allows replacing an enemy piece of the same type without exceeding the total", () => {
    const board = emptyBoard();
    const h = hands();
    place(board, 2, 2, "R", "white");
    place(board, 1, 3, "R", "black");
    expect(editorUsed(board, h, "R")).toBe(2);
    expect(canPlaceOnBoard(board, h, "black", "R", { file: 2, rank: 2 })).toBeNull();
  });
});
