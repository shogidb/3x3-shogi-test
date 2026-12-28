/**
 * Movement fixtures: for every honshogi piece type (and promoted form),
 * the exact destination set from each of the nine squares on an otherwise
 * empty board. Tables are hand-written from the movement rules and are
 * independent of the implementation. White fixtures mirror black by rank.
 */

import { describe, expect, it } from "vitest";
import type { Color, PieceType, Piece, Square } from "./types";
import { generateMoves } from "./moves";
import { emptyBoard, emptyHand } from "./position";

/** Square notation: file (1-3) + rank (a-c, a = rank 1 top). */
function sq(notation: string): Square {
  const file = Number(notation[0]);
  const rank = notation.charCodeAt(1) - 96;
  return { file, rank };
}

function notationOf(square: Square): string {
  return `${square.file}${String.fromCharCode(96 + square.rank)}`;
}

/** Mirror a square between black and white (rank a <-> c). */
function mirror(notation: string): string {
  const rank = notation[1];
  const flipped = rank === "a" ? "c" : rank === "c" ? "a" : "b";
  return notation[0] + flipped;
}

function targets(notation: string): string[] {
  return notation.split(",").filter((s) => s.length > 0).sort();
}

interface MovementFixture {
  readonly [square: string]: string; // comma-separated targets, "" for none
}

const GOLD_FIXTURE: MovementFixture = {
  "1a": "1b,2a",
  "1b": "1a,1c,2a,2b",
  "1c": "1b,2b,2c",
  "2a": "1a,2b,3a",
  "2b": "1a,1b,2a,2c,3a,3b",
  "2c": "1b,1c,2b,3b,3c",
  "3a": "2a,3b",
  "3b": "2a,2b,3a,3c",
  "3c": "2b,2c,3b",
};

const BISHOP_FIXTURE: MovementFixture = {
  "1a": "2b,3c",
  "1b": "2a,2c",
  "1c": "2b,3a",
  "2a": "1b,3b",
  "2b": "1a,1c,3a,3c",
  "2c": "1b,3b",
  "3a": "1c,2b",
  "3b": "2a,2c",
  "3c": "1a,2b",
};

const ROOK_FIXTURE: MovementFixture = {
  "1a": "1b,1c,2a,3a",
  "1b": "1a,1c,2b,3b",
  "1c": "1a,1b,2c,3c",
  "2a": "1a,2b,2c,3a",
  "2b": "1b,2a,2c,3b",
  "2c": "1c,2a,2b,3c",
  "3a": "1a,2a,3b,3c",
  "3b": "1b,2b,3a,3c",
  "3c": "1c,2c,3a,3b",
};

const HORSE_FIXTURE: MovementFixture = {
  "1a": "1b,2a,2b,3c",
  "1b": "1a,1c,2a,2b,2c",
  "1c": "1b,2b,2c,3a",
  "2a": "1a,1b,2b,3a,3b",
  "2b": "1a,1b,1c,2a,2c,3a,3b,3c",
  "2c": "1b,1c,2b,3b,3c",
  "3a": "1c,2a,2b,3b",
  "3b": "2a,2b,2c,3a,3c",
  "3c": "1a,2b,2c,3b",
};

const DRAGON_FIXTURE: MovementFixture = {
  "1a": "1b,1c,2a,2b,3a",
  "1b": "1a,1c,2a,2b,2c,3b",
  "1c": "1a,1b,2b,2c,3c",
  "2a": "1a,1b,2b,2c,3a,3b",
  "2b": "1a,1b,1c,2a,2c,3a,3b,3c",
  "2c": "1b,1c,2a,2b,3b,3c",
  "3a": "1a,2a,2b,3b,3c",
  "3b": "1b,2a,2b,2c,3a,3c",
  "3c": "1c,2b,2c,3a,3b",
};

const BASIC_FIXTURES: Record<PieceType, MovementFixture> = {
  P: {
    "1a": "", "1b": "1a", "1c": "1b",
    "2a": "", "2b": "2a", "2c": "2b",
    "3a": "", "3b": "3a", "3c": "3b",
  },
  L: {
    "1a": "", "1b": "1a", "1c": "1a,1b",
    "2a": "", "2b": "2a", "2c": "2a,2b",
    "3a": "", "3b": "3a", "3c": "3a,3b",
  },
  N: {
    "1a": "", "1b": "", "1c": "2a",
    "2a": "", "2b": "", "2c": "1a,3a",
    "3a": "", "3b": "", "3c": "2a",
  },
  S: {
    "1a": "2b", "1b": "1a,2a,2c", "1c": "1b,2b",
    "2a": "1b,3b", "2b": "1a,1c,2a,3a,3c", "2c": "1b,2b,3b",
    "3a": "2b", "3b": "2a,2c,3a", "3c": "2b,3b",
  },
  G: GOLD_FIXTURE,
  R: ROOK_FIXTURE,
  B: BISHOP_FIXTURE,
  K: {
    "1a": "1b,2a,2b",
    "1b": "1a,1c,2a,2b,2c",
    "1c": "1b,2b,2c",
    "2a": "1a,1b,2b,3a,3b",
    "2b": "1a,1b,1c,2a,2c,3a,3b,3c",
    "2c": "1b,1c,2b,3b,3c",
    "3a": "2a,2b,3b",
    "3b": "2a,2b,2c,3a,3c",
    "3c": "2b,2c,3b",
  },
};

const PROMOTED_FIXTURES: Partial<Record<PieceType, MovementFixture>> = {
  S: GOLD_FIXTURE,
  N: GOLD_FIXTURE,
  L: GOLD_FIXTURE,
  P: GOLD_FIXTURE,
  B: HORSE_FIXTURE,
  R: DRAGON_FIXTURE,
};

function boardWith(piece: Piece, square: Square) {
  const board = emptyBoard();
  board[square.rank - 1][square.file - 1] = piece;
  return board;
}

function destinationSet(board: ReturnType<typeof emptyBoard>, color: Color): Set<string> {
  const position = { board, hands: { black: emptyHand(), white: emptyHand() }, turn: color };
  return new Set(generateMoves(position).map((move) => notationOf(move.to)));
}

const ALL_SQUARES = ["1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "3c"] as const;
const TYPES: PieceType[] = ["P", "L", "N", "S", "G", "R", "B", "K"];

describe("movement fixtures", () => {
  describe("unpromoted pieces", () => {
    for (const type of TYPES) {
      for (const color of ["black", "white"] as Color[]) {
        it(`${color} ${type}`, () => {
          const fixture = BASIC_FIXTURES[type];
          for (const from of ALL_SQUARES) {
            const square = color === "black" ? sq(from) : sq(mirror(from));
            const expected =
              color === "black"
                ? new Set(targets(fixture[from]))
                : new Set(targets(fixture[from]).map(mirror));
            const board = boardWith({ type, color, promoted: false }, square);
            expect(destinationSet(board, color), `${color} ${type} from ${from}`).toEqual(expected);
          }
        });
      }
    }
  });

  describe("promoted pieces", () => {
    for (const type of ["S", "N", "L", "P", "B", "R"] as PieceType[]) {
      for (const color of ["black", "white"] as Color[]) {
        it(`${color} +${type}`, () => {
          const fixture = PROMOTED_FIXTURES[type]!;
          for (const from of ALL_SQUARES) {
            const square = color === "black" ? sq(from) : sq(mirror(from));
            const expected =
              color === "black"
                ? new Set(targets(fixture[from]))
                : new Set(targets(fixture[from]).map(mirror));
            const board = boardWith({ type, color, promoted: true }, square);
            expect(destinationSet(board, color), `${color} +${type} from ${from}`).toEqual(expected);
          }
        });
      }
    }
  });

  it("a sliding piece is blocked by an own piece and stops on a capture", () => {
    // Black rook at 2b, own silver at 2a: the 2a square and beyond are cut.
    const board = emptyBoard();
    board[1][1] = { type: "R", color: "black", promoted: false };
    board[0][1] = { type: "S", color: "black", promoted: false };
    expect(destinationSet(board, "black")).toEqual(new Set(targets("1b,2c,3b")));

    // Enemy gold at 2a instead: the rook captures there and stops.
    const board2 = emptyBoard();
    board2[1][1] = { type: "R", color: "black", promoted: false };
    board2[0][1] = { type: "G", color: "white", promoted: false };
    expect(destinationSet(board2, "black")).toEqual(
      new Set(targets("1b,2a,2c,3b")),
    );
  });
});
