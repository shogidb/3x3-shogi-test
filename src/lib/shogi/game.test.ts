/**
 * Outcome fixtures: checkmate, stalemate, sennichite (fourfold
 * repetition), and perpetual-check loss.
 */

import { describe, expect, it } from "vitest";
import type { Move, Position } from "./types";
import { Game } from "./game";
import { generateMoves, isCheckmate, isStalemate } from "./moves";
import { initialPosition, emptyBoard, emptyHand } from "./position";

function positionFrom(rows: string, turn: "sente" | "gote"): Position {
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
  return { board, hands: { sente: emptyHand(), gote: emptyHand() }, turn };
}

/**
 * Find the legal move matching a compact spec. Board moves are described
 * as "3b>3a" (optionally "+"), drops as "S*2b"; a leading piece letter in
 * the spec is documentation and ignored.
 */
function findMove(game: Game, spec: string): Move {
  const [, path = spec] = spec.split(" ");
  const target = spec.includes(">") ? path : spec;
  const move = game
    .legalMoves()
    .find((candidate) => describeMove(candidate) === target);
  if (!move) throw new Error(`legal move not found: ${spec}`);
  return move;
}

function describeMove(move: Move): string {
  const n = (square: { file: number; rank: number }) =>
    `${square.file}${String.fromCharCode(96 + square.rank)}`;
  return move.kind === "drop"
    ? `${move.pieceType}*${n(move.to)}`
    : `${move.promote ? "+" : ""}${n(move.from)}>${n(move.to)}`;
}

describe("outcomes", () => {
  it("detects checkmate", () => {
    // Gote to move: the silver checks 1a; gold covers 1b/2b; silver covers
    // 2a; no hand, no blocks.
    const mate = positionFrom("k../.S./.GK", "gote");
    expect(isCheckmate(mate)).toBe(true);
    // Without the gold the king escapes to 2b: check, not mate.
    const notMate = positionFrom("k../.S./..K", "gote");
    expect(isCheckmate(notMate)).toBe(false);
  });

  it("detects stalemate as a loss for the side to move", () => {
    // Gote king 1a; silver 1c covers 1b/2b; knight 3c covers 2a; sente
    // king 3a covers 2a/2b. Not in check, no legal move, empty hand.
    const stalemate = positionFrom("k.K/.../S.N", "gote");
    expect(isStalemate(stalemate)).toBe(true);
    expect(isCheckmate(stalemate)).toBe(false);
  });

  it("declares sennichite after a fourfold repetition", () => {
    const game = new Game(positionFrom("k../..G/..K", "sente"));
    const loop = ["G 3b>3a", "K 1a>1b", "G 3a>3b", "K 1b>1a"];
    for (let cycle = 0; cycle < 2; cycle += 1) {
      for (const spec of loop) {
        game.play(findMove(game, spec));
      }
    }
    // Two cycles: the initial position has occurred three times.
    expect(game.outcome.result).toBe("in-progress");
    for (const spec of loop) {
      game.play(findMove(game, spec));
    }
    expect(game.outcome).toEqual({ result: "sennichite" });
  });

  it("declares a loss for continuous check through a fourfold repetition", () => {
    const game = new Game(positionFrom("k../..R/..K", "sente"));
    const loop = ["R 3b>3a", "K 1a>1b", "R 3a>3b", "K 1b>1a"];
    for (let i = 0; i < 3; i += 1) {
      for (const spec of loop) {
        game.play(findMove(game, spec));
      }
    }
    // Three cycles: the fourth occurrence triggers the rule, and sente
    // checked after every one of its moves.
    expect(game.outcome).toEqual({ result: "perpetual-check", winner: "gote" });
  });

  it("a fourfold repetition without continuous check is a draw, not a loss", () => {
    const game = new Game(initialPosition());
    // A quiet king shuffle returns to the start position three times; the
    // fourth occurrence is sennichite because no side checked throughout.
    for (let i = 0; i < 3; i += 1) {
      game.play(findMove(game, "K 3c>3b"));
      game.play(findMove(game, "K 1a>1b"));
      game.play(findMove(game, "K 3b>3c"));
      game.play(findMove(game, "K 1b>1a"));
    }
    expect(game.outcome).toEqual({ result: "sennichite" });
  });

  it("undoes moves and clears the outcome", () => {
    const game = new Game();
    game.play(findMove(game, "S*2b"));
    game.undo();
    expect(game.outcome.result).toBe("in-progress");
    expect(game.moveCount).toBe(1);
    expect(game.position).toEqual(new Game().position);
  });

  it("replays undone moves with forward() and clears redo on a new move", () => {
    const game = new Game();
    expect(game.canForward()).toBe(false);
    game.play(findMove(game, "S*2b"));
    game.play(findMove(game, "K 1a>1b"));
    const expected = game.position;
    const expectedKifu = game.moveRecords();
    expect(game.undo()).toBe(true);
    expect(game.undo()).toBe(true);
    expect(game.canForward()).toBe(true);
    expect(game.forward()).toBe(true);
    expect(game.forward()).toBe(true);
    expect(game.canForward()).toBe(false);
    expect(game.position).toEqual(expected);
    expect(game.moveRecords()).toEqual(expectedKifu);

    game.undo();
    game.play(findMove(game, "K 1a>1b"));
    expect(game.canForward()).toBe(false);
  });
});
