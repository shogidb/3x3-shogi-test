/**
 * SFEN and URL-query roundtrip tests: exact strings plus property tests
 * over positions reached by random legal playouts.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { type Move, type Position } from "./types";
import { Game } from "./game";
import { generateMoves } from "./moves";
import { initialPosition, clonePosition } from "./position";
import { parseSfen, serializeSfen } from "./sfen";


/** Deterministic PRNG for seeded playouts. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Play a random legal playout and return the final position. */
function randomPosition(seed: number, plies: number): Position {
  const game = new Game();
  const random = mulberry32(seed);
  for (let ply = 0; ply < plies; ply += 1) {
    if (game.outcome.result !== "in-progress") break;
    const moves = generateMoves(game.position);
    if (moves.length === 0) break;
    const move: Move = moves[Math.floor(random() * moves.length)];
    game.play(move);
  }
  return clonePosition(game.position);
}

describe("sfen", () => {
  it("serializes the default initial position without a trailing ply", () => {
    expect(serializeSfen(initialPosition())).toBe("2k/3/K2 b SPsp");
  });

  it("parses the canonical default initial position back", () => {
    const parsed = parseSfen("2k/3/K2 b SPsp");
    expect(parsed.position).toEqual(initialPosition());
    expect(parseSfen("2k/3/K2 b -").position.board).toEqual(initialPosition().board);
  });

  it("accepts a trailing ply count on input but canonical form omits it", () => {
    expect(parseSfen("2k/3/K2 b SPsp 1").position).toEqual(initialPosition());
    expect(parseSfen("2k/3/K2 b SPsp 17").position).toEqual(initialPosition());
    expect(serializeSfen(parseSfen("2k/3/K2 b SPsp 17").position)).toBe(
      "2k/3/K2 b SPsp",
    );
  });

  it("rejects ply 0", () => {
    expect(() => parseSfen("2k/3/K2 b SPsp 0")).toThrow("invalid SFEN move count");
  });

  it("roundtrips parse(serialize(x)) as identity over random playouts", () => {
    const property = fc.property(
      fc.integer({ min: 1, max: 100000 }),
      fc.integer({ min: 1, max: 12 }),
      (seed, plies) => {
        const position = randomPosition(seed, plies);
        const sfen = serializeSfen(position);
        expect(parseSfen(sfen).position).toEqual(position);
        expect(serializeSfen(parseSfen(sfen).position)).toBe(sfen);
      },
    );
    fc.assert(property, { numRuns: 200 });
  });
});


