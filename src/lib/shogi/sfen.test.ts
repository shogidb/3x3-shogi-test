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
import { stateFromQuery, stateToQuery } from "./url";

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

/** Play a random legal playout and return the final position + ply count. */
function randomPosition(seed: number, plies: number): {
  position: Position;
  moveCount: number;
} {
  const game = new Game();
  const random = mulberry32(seed);
  for (let ply = 0; ply < plies; ply += 1) {
    if (game.outcome.result !== "in-progress") break;
    const moves = generateMoves(game.position);
    if (moves.length === 0) break;
    const move: Move = moves[Math.floor(random() * moves.length)];
    game.play(move);
  }
  return { position: clonePosition(game.position), moveCount: game.moveCount };
}

describe("sfen", () => {
  it("serializes the default initial position", () => {
    expect(serializeSfen(initialPosition(), 1)).toBe("2k/3/K2 b SPsp 1");
  });

  it("parses the default initial position back", () => {
    const parsed = parseSfen("2k/3/K2 b SPsp 1");
    expect(parsed.position).toEqual(initialPosition());
    expect(parsed.moveCount).toBe(1);
  });

  it("accepts SFEN without the trailing ply count and assumes 1", () => {
    const parsed = parseSfen("2k/3/K2 b SPsp");
    expect(parsed.position).toEqual(initialPosition());
    expect(parsed.moveCount).toBe(1);
    expect(parseSfen("2k/3/K2 b -").moveCount).toBe(1);
  });

  it("rejects ply 0", () => {
    expect(() => parseSfen("2k/3/K2 b SPsp 0")).toThrow("invalid SFEN move count");
  });

  it("roundtrips parse(serialize(x)) as identity over random playouts", () => {
    const property = fc.property(
      fc.integer({ min: 1, max: 100000 }),
      fc.integer({ min: 1, max: 12 }),
      (seed, plies) => {
        const { position, moveCount } = randomPosition(seed, plies);
        const sfen = serializeSfen(position, moveCount);
        const parsed = parseSfen(sfen);
        expect(parsed.position).toEqual(position);
        expect(parsed.moveCount).toBe(moveCount);
        expect(serializeSfen(parsed.position, parsed.moveCount)).toBe(sfen);
      },
    );
    fc.assert(property, { numRuns: 200 });
  });
});

describe("url query", () => {
  it("encodes the state as a single sfen parameter", () => {
    const query = stateToQuery(initialPosition(), 1);
    expect(query).toBe("sfen=2k%2F3%2FK2+b+SPsp+1");
    const restored = stateFromQuery(query);
    expect(restored).not.toBeNull();
    expect(restored!.position).toEqual(initialPosition());
    expect(restored!.moveCount).toBe(1);
  });

  it("roundtrips through the query string over random playouts", () => {
    const property = fc.property(
      fc.integer({ min: 1, max: 100000 }),
      fc.integer({ min: 1, max: 12 }),
      (seed, plies) => {
        const { position, moveCount } = randomPosition(seed, plies);
        const query = stateToQuery(position, moveCount);
        const restored = stateFromQuery(query);
        expect(restored).not.toBeNull();
        expect(restored!.position).toEqual(position);
        expect(stateToQuery(restored!.position, restored!.moveCount)).toBe(query);
      },
    );
    fc.assert(property, { numRuns: 200 });
  });

  it("returns null for a query without state", () => {
    expect(stateFromQuery("")).toBeNull();
    expect(stateFromQuery("other=1")).toBeNull();
  });
});
