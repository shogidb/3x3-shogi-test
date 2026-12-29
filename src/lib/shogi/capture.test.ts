/**
 * Regression fixtures for capturing promoted pieces and move uniqueness.
 *
 * Reported case (gote to move): gote's dragon on 2c must be able to capture
 * sente's tokin on 1c. A duplicate orthogonal step/slide move used to make
 * the GUI see two identical "promotion choices" and ignore the tap.
 */

import { describe, expect, it } from "vitest";
import { Game, usiMove } from "./game";
import { generateMoves } from "./moves";
import { parseSfen } from "./sfen";
import type { Move } from "./types";

const REPORTED_SFEN = "1+PK/2+P/k+r1 b rg 1";
const REPORTED_KIFU = [
  "2a2b",
  "003aR",
  "2b3a",
  "002bG",
  "001cR",
  "2b1c",
  "1b1c",
];

function replay(sfen: string, kifu: string[]): Game {
  const parsed = parseSfen(sfen);
  const game = new Game(parsed.position, parsed.moveCount);
  for (const usi of kifu) {
    const move = game
      .legalMoves()
      .find((candidate) => usiMove(candidate) === usi);
    if (!move) throw new Error(`legal move not found: ${usi}`);
    game.play(move);
  }
  return game;
}

describe("promoted piece captures", () => {
  it("lets gote's dragon on 2c capture sente's tokin on 1c exactly once", () => {
    const game = replay(REPORTED_SFEN, REPORTED_KIFU);
    expect(game.position.turn).toBe("gote");
    expect(game.position.board[2][1]).toEqual({
      type: "R",
      color: "gote",
      promoted: true,
    });
    expect(game.position.board[2][0]).toEqual({
      type: "P",
      color: "sente",
      promoted: true,
    });
    const captures = game.legalMoves().filter(
      (move: Move) => move.kind === "move" && usiMove(move) === "2c1c",
    );
    expect(captures).toHaveLength(1);
    game.play(captures[0]);
    expect(game.position.board[2][0]).toEqual({
      type: "R",
      color: "gote",
      promoted: true,
    });
    // The captured tokin collapses to a pawn in the capturing side's hand.
    expect(game.position.hands.gote.P).toBe(1);
    expect(game.undo()).toBe(true);
    expect(game.position.board[2][0]).toEqual({
      type: "P",
      color: "sente",
      promoted: true,
    });
  });

  it("never generates duplicate legal moves", () => {
    const game = replay(REPORTED_SFEN, REPORTED_KIFU);
    const moves = game.legalMoves().map(usiMove);
    expect(new Set(moves).size).toBe(moves.length);
  });
});
